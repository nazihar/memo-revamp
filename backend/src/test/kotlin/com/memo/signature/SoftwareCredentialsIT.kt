package com.memo.signature

import com.memo.signature.internal.CredentialImportException
import com.memo.signature.internal.CredentialState
import com.memo.signature.internal.ImportRefusal
import com.memo.signature.internal.NewCredential
import com.memo.signature.internal.NoCredentials
import com.memo.signature.internal.SigningKeyException
import com.memo.signature.testpki.TestPki
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.query
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.bouncycastle.asn1.x509.KeyUsage
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * The `software` provider (test plan E06 T2 `SoftwareCredentialsIT`; ADR-0077, ADR-0028 amendment): a key wrapped by the
 * KEK opens only under its own tenant and credential, also when its ciphertext is copied to another tenant's row; the
 * import refuses a wrong SAN email, a certificate without nonRepudiation, one not valid now, a foreign chain, a key that
 * is not the certificate's and an unknown user; a user keeps one ACTIVE credential, the earlier one retired; all audited.
 */
class SoftwareCredentialsIT : SigningFixture() {
    private fun refusal(block: () -> Unit): ImportRefusal? = (runCatching(block).exceptionOrNull() as? CredentialImportException)?.refusal

    @Test
    fun `a credential signs with RSASSA-PSS under its own key, and the key opens only for its tenant and credential`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        trust(tenant)
        val stored = credential(tenant, alice)
        assertThat(stored.anchorKind).isEqualTo(AnchorKind.TEST)
        assertThat(stored.chain).containsExactlyElementsOf(PKI.signers[0].chain)

        val data = "the head's signed attributes".toByteArray()
        val signed =
            transactions.inTenant(tenant.id) {
                val credential = checkNotNull(software.credentialFor(alice.id.value))
                assertThat(credential.id).isEqualTo(stored.id)
                assertThat(credential.test).isTrue()
                assertThat(credential.algorithm).isEqualTo(SigningAlgorithm.RSASSA_PSS_SHA256)
                credential.sign(data)
            }
        val verified =
            SigningAlgorithm.RSASSA_PSS_SHA256.newSignature().run {
                initVerify(PKI.signers[0].certificate.publicKey)
                update(data)
                verify(signed)
            }
        assertThat(verified).isTrue()
        assertThat(software.provider).isEqualTo(SigningProvider.TEST)
        assertThat(software.enabled).isTrue()
        assertThat(NoCredentials.enabled).isFalse()
        assertThat(transactions.readInTenant(tenant.id) { NoCredentials.credentialFor(alice.id.value) }).isNull()

        // The stored ciphertext holds no plaintext key: it is not the PKCS#8 bytes, nor contains their key material.
        val wrapped = checkNotNull(transactions.readInTenant(tenant.id) { credentials.wrappedKey(stored.id) })
        val pkcs8 = PKI.signers[0].privateKey.encoded
        assertThat(hex(wrapped.ciphertext)).doesNotContain(hex(pkcs8.copyOfRange(pkcs8.size - 64, pkcs8.size)))

        // The wrapped key opens under its own tenant and credential only.
        val other = aTenant()
        val opened = keys.withKey(tenant.id, stored.id, wrapped, "RSA") { it.encoded.contentEquals(pkcs8) }
        assertThat(opened).isTrue()
        assertThatThrownBy {
            keys.withKey(
                other.id,
                stored.id,
                wrapped,
                "RSA",
            ) { it.algorithm }
        }.isInstanceOf(SigningKeyException::class.java)
        assertThatThrownBy {
            keys.withKey(
                tenant.id,
                ids.next(),
                wrapped,
                "RSA",
            ) { it.algorithm }
        }.isInstanceOf(SigningKeyException::class.java)
    }

    @Test
    fun `a wrapped key copied to another tenant's row, under the same credential id, does not decrypt`() {
        val a = aTenant()
        val aliceA = aUser(a, ALICE)
        trust(a)
        val stored = credential(a, aliceA)
        val wrapped = checkNotNull(transactions.readInTenant(a.id) { credentials.wrappedKey(stored.id) })

        val b = aTenant()
        val aliceB = aUser(b, ALICE)
        val bAnchors = trust(b)
        // The same row in B (the same credential id and chain), with A's ciphertext: only the tenant differs.
        transactions.inTenant(b.id) {
            credentials.insert(NewCredential(stored.copy(userId = aliceB.id.value, anchorId = bAnchors[1].id), wrapped, Instant.now()))
        }
        assertThatThrownBy {
            transactions.inTenant(b.id) { checkNotNull(software.credentialFor(aliceB.id.value)).sign("data".toByteArray()) }
        }.isInstanceOf(SigningKeyException::class.java)
        // A's credential still signs.
        assertThat(transactions.inTenant(a.id) { checkNotNull(software.credentialFor(aliceA.id.value)).sign("data".toByteArray()) })
            .isNotEmpty()
    }

    @Test
    fun `the import refuses a wrong email, no nonRepudiation, an expired certificate, a foreign chain, another key and an unknown user`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        val bob = aUser(tenant, BOB)
        trust(tenant)
        val leafCa = LeafCa()
        transactions.inTenant(tenant.id) { anchors.add(leafCa.certificate, AnchorKind.TEST) }

        fun importing(
            user: java.util.UUID,
            signer: TestPki.IssuedSigner,
            key: java.security.PrivateKey = signer.privateKey,
        ) = refusal { transactions.inTenant(tenant.id) { import.import(user, signer.chain, key) } }

        // Alice's certificate for Bob.
        assertThat(importing(bob.id.value, PKI.signers[0])).isEqualTo(ImportRefusal.EMAIL_MISMATCH)
        // Without nonRepudiation (digitalSignature only), from a CA the tenant trusts.
        assertThat(importing(alice.id.value, leafCa.issue(ALICE, KeyUsage.digitalSignature))).isEqualTo(ImportRefusal.NO_NON_REPUDIATION)
        // The same CA's certificate with nonRepudiation is taken (the CA itself is not the reason).
        assertThat(importing(alice.id.value, leafCa.issue(ALICE))).isNull()
        // Expired: issued three years ago (the signer certificates live two).
        val old = TestPki.generate(listOf(TestPki.Signer("Alice Signer", ALICE)), Instant.now().minus(3 * 365L, ChronoUnit.DAYS))
        transactions.inTenant(tenant.id) {
            anchors.add(old.root, AnchorKind.TEST)
            anchors.add(old.issuing, AnchorKind.TEST)
        }
        assertThat(importing(alice.id.value, old.signers[0])).isEqualTo(ImportRefusal.NOT_VALID_NOW)
        // Another test PKI's chain, whose anchors the tenant does not have.
        val foreign = TestPki.generate(listOf(TestPki.Signer("Alice Signer", ALICE)), Instant.now())
        assertThat(importing(alice.id.value, foreign.signers[0])).isEqualTo(ImportRefusal.UNTRUSTED_CHAIN)
        // Alice's certificate with Bob's key.
        assertThat(importing(alice.id.value, PKI.signers[0], PKI.signers[1].privateKey)).isEqualTo(ImportRefusal.KEY_MISMATCH)
        // Nobody of that id in the tenant.
        assertThat(importing(ids.next(), PKI.signers[0])).isEqualTo(ImportRefusal.UNKNOWN_USER)
        // A retired anchor takes no new credential.
        transactions.inTenant(tenant.id) { anchors.active().forEach { anchors.retire(it) } }
        assertThat(importing(alice.id.value, PKI.signers[0])).isEqualTo(ImportRefusal.UNTRUSTED_CHAIN)
    }

    @Test
    fun `a user keeps one ACTIVE credential, as a new import retires the earlier one, both audited`() {
        val tenant = aTenant()
        val alice = aUser(tenant, ALICE)
        trust(tenant)
        val first = credential(tenant, alice)
        val second = credential(tenant, alice)

        transactions.readInTenant(tenant.id) {
            assertThat(credentials.find(first.id)?.state).isEqualTo(CredentialState.RETIRED)
            assertThat(credentials.active(alice.id.value)?.id).isEqualTo(second.id)
            assertThat(software.credentialFor(alice.id.value)?.id).isEqualTo(second.id)
        }
        val active =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.long("select count(*) from signature_credential where user_id = ? and state = 'ACTIVE'", alice.id.value)
            }
        assertThat(active).isEqualTo(1)
        // A second ACTIVE row is refused by the database too.
        assertThatThrownBy {
            transactions.inTenant(tenant.id) {
                val row = checkNotNull(credentials.find(first.id))
                val wrapped = checkNotNull(credentials.wrappedKey(first.id))
                credentials.insert(NewCredential(row.copy(id = ids.next(), state = CredentialState.ACTIVE), wrapped, Instant.now()))
            }
        }.hasMessageContaining("signature_credential_active_uk")

        val imported = Audit.assertAudited(tenant.id, "signature.credential.imported", second.id.toString())
        assertThat(imported.canonical).contains(second.sha256).contains(alice.id.value.toString()).doesNotContain(ALICE)
        Audit.assertAudited(tenant.id, "signature.credential.imported", first.id.toString())
        Audit.assertAudited(tenant.id, "signature.credential.retired", first.id.toString())
        Audit.assertAudited(tenant.id, "signature.anchor.added", trust(tenant)[0].id.toString())
        Audit.assertChainValid(tenant.id)

        // The audit never carries key material: no column of the wrapped key appears in any entry.
        val wrapped = checkNotNull(transactions.readInTenant(tenant.id) { credentials.wrappedKey(second.id) })
        val canonicals = AppRoleJdbc.inTransaction(tenant.id) { c -> c.query("select canonical from audit_event") { it.getString(1) } }
        assertThat(canonicals.joinToString()).doesNotContain(hex(wrapped.ciphertext).take(32))
    }
}
