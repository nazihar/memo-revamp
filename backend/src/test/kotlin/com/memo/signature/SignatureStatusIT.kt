package com.memo.signature

import com.memo.signature.internal.Certificates
import com.memo.signature.internal.SigningStatus
import com.memo.testsupport.Audit
import com.memo.testsupport.SwitchableSignerCredentials
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.io.ByteArrayInputStream
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.time.Instant

/**
 * The status and anchor endpoints (test plan E06 T2 `SignatureStatusIT`; design §3): every signed-in user reads whether
 * signing is on, the level and the active anchors; off by default (`memo.signing.provider=none`), on with the `software`
 * provider; an anchor's certificate downloads as PEM, a retired one too, and another tenant's anchor and an unknown one are 404;
 * anonymous is 401. T6: `GET /me/signing-certificate` gives the signer their own active certificate, never the key, unaudited.
 */
class SignatureStatusIT : SigningFixture() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var json: JsonMapper

    @Autowired lateinit var credentialsBean: SignerCredentials

    @Autowired lateinit var switchable: SwitchableSignerCredentials

    @AfterEach
    fun signingBack() = switchable.reset()

    private fun session(tenant: TestTenant): Cookie {
        val password = aPassword()
        val user = accounts.anActiveUser(transactions, tenant, password)
        return mvc.signIn(tenant, user.email, password)
    }

    private fun get(
        tenant: TestTenant,
        uri: String,
        session: Cookie?,
    ): MvcTestResult =
        mvc
            .get()
            .uri(uri)
            .with(onHost(tenant.slug))
            .apply { session?.let { cookie(it) } }
            .exchange()

    private fun MvcTestResult.json(): JsonNode = json.readTree(response.contentAsString)

    @Test
    fun `the status is off by default and lists the active anchors, and anonymous is refused`() {
        val tenant = aTenant()
        val session = session(tenant)
        val empty = get(tenant, "/api/v1/signatures/status", session)
        assertThat(empty).hasStatusOk()
        assertThat(empty.response.getHeader("Cache-Control")).contains("no-store")
        val off = empty.json()
        assertThat(off["enabled"].asBoolean()).isFalse()
        assertThat(off["provider"].asString()).isEqualTo("NONE")
        assertThat(off["level"].asString()).isEqualTo("PADES_B_B")
        assertThat(off["anchors"].size()).isZero()
        assertThat(credentialsBean.provider).isEqualTo(SigningProvider.NONE)

        val (root, issuing) = trust(tenant)
        val listed = get(tenant, "/api/v1/signatures/status", session).json()["anchors"].toList()
        assertThat(listed.map { it["id"].asString() }).containsExactly(root.id.toString(), issuing.id.toString())
        assertThat(listed.map { it["root"].asBoolean() }).containsExactly(true, false)
        assertThat(listed.map { it["kind"].asString() }).containsOnly("TEST")
        assertThat(listed[0]["subject"].asString()).contains(com.memo.signature.testpki.TestPki.ROOT_NAME)
        assertThat(listed[0]["sha256"].asString()).isEqualTo(Certificates.sha256(PKI.root))
        assertThat(listed[0]["notAfter"].asString()).isNotBlank()

        // A retired anchor leaves the list, and its retirement is audited with its fingerprint.
        transactions.inTenant(tenant.id) { anchors.retire(issuing) }
        assertThat(get(tenant, "/api/v1/signatures/status", session).json()["anchors"].toList().map { it["id"].asString() })
            .containsExactly(root.id.toString())
        assertThat(Audit.assertAudited(tenant.id, "signature.anchor.retired", issuing.id.toString()).canonical)
            .contains(issuing.sha256)

        assertThat(get(tenant, "/api/v1/signatures/status", null)).hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `with the software provider the status says signing is on with test certificates`() {
        val tenant = aTenant()
        trust(tenant)
        val on = transactions.readInTenant(tenant.id) { SigningStatus(software, anchors).view() }
        assertThat(on.enabled).isTrue()
        assertThat(on.provider).isEqualTo(SigningProvider.TEST)
        assertThat(on.anchors).hasSize(2)
    }

    @Test
    fun `an anchor's certificate downloads as PEM, a retired one too, and another tenant's and an unknown one are 404`() {
        val tenant = aTenant()
        val session = session(tenant)
        val (root, issuing) = trust(tenant)

        val download = get(tenant, "/api/v1/signatures/anchors/${root.id}/certificate", session)
        assertThat(download).hasStatusOk()
        assertThat(download.response.contentType).startsWith("application/x-pem-file")
        assertThat(download.response.getHeader("Content-Disposition"))
            .startsWith("attachment")
            .contains("memo-root-${root.sha256.take(8)}.cer")
        assertThat(download.response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff")
        val body = download.response.contentAsString
        assertThat(body).startsWith("-----BEGIN CERTIFICATE-----\n").endsWith("-----END CERTIFICATE-----\n")
        val parsed =
            CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(body.toByteArray())) as X509Certificate
        assertThat(parsed).isEqualTo(PKI.root)

        transactions.inTenant(tenant.id) { anchors.retire(issuing) }
        val retired = get(tenant, "/api/v1/signatures/anchors/${issuing.id}/certificate", session)
        assertThat(retired).hasStatusOk()
        assertThat(retired.response.getHeader("Content-Disposition")).contains("memo-issuing-ca-")

        val other = aTenant()
        val otherSession = session(other)
        assertThat(get(other, "/api/v1/signatures/anchors/${root.id}/certificate", otherSession)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(get(tenant, "/api/v1/signatures/anchors/${ids.next()}/certificate", session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(get(tenant, "/api/v1/signatures/anchors/${root.id}/certificate", null)).hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `my signing certificate is my own active one, never the key, unaudited, and 404 when off or when I have none`() {
        val tenant = aTenant()
        trust(tenant)
        val password = aPassword()
        val alice = aUser(tenant, ALICE, "Alice Signer")
        transactions.inTenant(tenant.id) { accounts.setPassword(alice.id, password) }
        val aliceSession = mvc.signIn(tenant, ALICE, password)
        val bobSession = session(tenant)
        val stored = credential(tenant, alice)
        val mine = "/api/v1/me/signing-certificate"

        // Off (`none`): 404, although Alice holds a credential.
        assertThat(get(tenant, mine, aliceSession)).hasStatus(HttpStatus.NOT_FOUND)

        switchable.use(software)
        val audited = Audit.entries(tenant.id).size
        val answer = get(tenant, mine, aliceSession)
        assertThat(answer).hasStatusOk()
        assertThat(answer.response.getHeader("Cache-Control")).contains("no-store")
        val body = answer.json()
        val certificate = PKI.signers[0].chain.first()
        assertThat(body.propertyNames()).containsExactlyInAnyOrder("subject", "issuer", "serial", "notBefore", "notAfter", "test", "sha256")
        assertThat(body["subject"].asString()).isEqualTo(stored.subject).contains("Alice Signer")
        assertThat(body["issuer"].asString()).isEqualTo(stored.issuer).contains(com.memo.signature.testpki.TestPki.ISSUING_NAME)
        assertThat(body["serial"].asString()).isEqualTo(stored.serial)
        assertThat(Instant.parse(body["notBefore"].asString())).isEqualTo(certificate.notBefore.toInstant())
        assertThat(Instant.parse(body["notAfter"].asString())).isEqualTo(certificate.notAfter.toInstant())
        assertThat(body["test"].asBoolean()).isTrue()
        assertThat(body["sha256"].asString()).isEqualTo(Certificates.sha256(certificate)).isEqualTo(stored.sha256)
        assertThat(answer.response.contentAsString).doesNotContain("PRIVATE").doesNotContain("key")
        // The user's own data: reading it writes no audit entry.
        assertThat(Audit.entries(tenant.id)).hasSize(audited)

        // Someone with no certificate, another tenant's user, a retired credential and anonymous.
        assertThat(get(tenant, mine, bobSession)).hasStatus(HttpStatus.NOT_FOUND)
        val other = aTenant()
        assertThat(get(other, mine, session(other))).hasStatus(HttpStatus.NOT_FOUND)
        transactions.inTenant(tenant.id) { credentials.retire(checkNotNull(credentials.find(stored.id)), Instant.now()) }
        assertThat(get(tenant, mine, aliceSession)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(get(tenant, mine, null)).hasStatus(HttpStatus.UNAUTHORIZED)
    }
}
