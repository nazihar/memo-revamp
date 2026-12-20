package com.memo.signature

import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.jooq.tables.references.SIGNATURE
import com.memo.jooq.tables.references.SIGNATURE_CHECK
import com.memo.jooq.tables.references.SIGNATURE_REQUEST
import com.memo.signature.internal.Anchor
import com.memo.signature.internal.CredentialImport
import com.memo.signature.internal.CredentialRow
import com.memo.signature.internal.CredentialStore
import com.memo.signature.internal.SigningKeys
import com.memo.signature.internal.SoftwareCredentials
import com.memo.signature.internal.TrustAnchors
import com.memo.signature.testpki.TestPki
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aTestTenant
import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.asn1.x509.BasicConstraints
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.GeneralName
import org.bouncycastle.asn1.x509.GeneralNames
import org.bouncycastle.asn1.x509.KeyUsage
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder
import org.jooq.JSONB
import org.springframework.beans.factory.annotation.Autowired
import java.math.BigInteger
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.cert.X509Certificate
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.Date
import java.util.HexFormat
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

/**
 * The signature module's integration tests: fresh tenants with users named after the shared test PKI's signers, the
 * PKI's anchors and credentials through the module's own services, and request, slot and check rows written as T3 and
 * T4 will (their services come later; the tables, guards and isolation are T2's).
 */
abstract class SigningFixture : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var ids: IdGenerator

    @Autowired lateinit var anchors: TrustAnchors

    @Autowired lateinit var credentials: CredentialStore

    @Autowired lateinit var import: CredentialImport

    @Autowired lateinit var keys: SigningKeys

    /** The `software` provider over this context's beans, as `memo.signing.provider=software` would make it. */
    val software: SoftwareCredentials by lazy { SoftwareCredentials(credentials, keys, tenantDsl, transactions) }

    /** A tenant whose users sign in with a password alone. */
    fun aTenant(label: String = "sign"): TestTenant = registry.aTestTenant(transactions, settings, label, mfaRequired = false)

    /** A user of [tenant] with [email] (the test PKI's signers' emails are the same in every tenant). */
    fun aUser(
        tenant: TestTenant,
        email: String,
        name: String = "Test Signer",
    ): UserAccount = transactions.inTenant(tenant.id) { accounts.create(email, name) }

    /** [issued]'s root and issuing CA as [tenant]'s TEST anchors. */
    fun trust(
        tenant: TestTenant,
        issued: TestPki.Issued = PKI,
    ): List<Anchor> =
        transactions.inTenant(tenant.id) {
            listOf(anchors.add(issued.root, AnchorKind.TEST), anchors.add(issued.issuing, AnchorKind.TEST))
        }

    /** Imports [signer]'s certificate and key as [user]'s credential in [tenant]. */
    fun credential(
        tenant: TestTenant,
        user: UserAccount,
        signer: TestPki.IssuedSigner = PKI.signers[0],
    ): CredentialRow = transactions.inTenant(tenant.id) { import.import(user.id.value, signer.chain, signer.privateKey) }

    /** An OPEN request with [slots] WAITING slots (unnamed), on a random subject; its source is revision 0. */
    fun aRequest(
        tenant: TestTenant,
        slots: Int = 1,
    ): UUID =
        transactions.inTenant(tenant.id) {
            val r = SIGNATURE_REQUEST
            val id = ids.next()
            val source = ids.next()
            val now = OffsetDateTime.now(ZoneOffset.UTC)
            tenantDsl
                .current()
                .insertInto(r)
                .set(r.ID, id)
                .set(r.TENANT_ID, tenant.id.value)
                .set(r.SUBJECT_KIND, "MINUTES_RECORD")
                .set(r.SUBJECT_ID, ids.next())
                .set(r.FORUM_ID, ids.next())
                .set(r.SOURCE_FILE_ID, source)
                .set(r.SOURCE_VERSION_ID, source)
                .set(r.SOURCE_SHA256, SHA_A)
                .set(r.PAGES, 3)
                .set(r.HEAD_FILE_ID, source)
                .set(r.HEAD_VERSION_ID, source)
                .set(r.HEAD_SHA256, SHA_A)
                .set(r.HEAD_SIZE_BYTES, 1000L)
                .set(r.OPENED_AT, now)
                .execute()
            (1..slots).forEach { ordinal ->
                val s = SIGNATURE
                tenantDsl
                    .current()
                    .insertInto(s)
                    .set(s.ID, ids.next())
                    .set(s.TENANT_ID, tenant.id.value)
                    .set(s.REQUEST_ID, id)
                    .set(s.ORDINAL, ordinal)
                    .set(s.ROLE, if (ordinal == 1) "CHAIR" else "SECRETARY")
                    .set(s.CREATED_AT, now)
                    .execute()
            }
            id
        }

    /** [request]'s slot at [ordinal]. */
    fun slot(
        tenant: TestTenant,
        request: UUID,
        ordinal: Int = 1,
    ): UUID =
        transactions.readInTenant(tenant.id) {
            tenantDsl
                .current()
                .select(SIGNATURE.ID)
                .from(SIGNATURE)
                .where(SIGNATURE.REQUEST_ID.eq(request), SIGNATURE.ORDINAL.eq(ordinal))
                .fetchSingle()
                .value1()!!
        }

    /** Moves [request]'s slot [ordinal] to APPLYING for [signer] with [credential], then (when [signed]) to SIGNED at revision 1. */
    fun sign(
        tenant: TestTenant,
        request: UUID,
        signer: UUID,
        credential: CredentialRow,
        signed: Boolean = true,
        ordinal: Int = 1,
    ): UUID {
        val slot = slot(tenant, request, ordinal)
        transactions.inTenant(tenant.id) {
            val s = SIGNATURE
            val now = OffsetDateTime.now(ZoneOffset.UTC)
            tenantDsl
                .current()
                .update(s)
                .set(s.STATE, "APPLYING")
                .set(s.SIGNER_ID, signer)
                .set(s.CREDENTIAL_ID, credential.id)
                .set(s.CERTIFICATE_SHA256, credential.sha256)
                .set(s.AUTHORISED_AT, now)
                .set(s.EVIDENCE, JSONB.valueOf("""{"stepUpAgeSeconds":30}"""))
                .set(s.EVIDENCE_SHA256, SHA_B)
                .set(s.VERSION, 1L)
                .where(s.ID.eq(slot))
                .execute()
            if (signed) {
                val output = ids.next()
                tenantDsl
                    .current()
                    .update(s)
                    .set(s.STATE, "SIGNED")
                    .set(s.REVISION, 1)
                    .set(s.FIELD_NAME, "Signature1")
                    .set(s.FILE_ID, output)
                    .set(s.FILE_VERSION_ID, output)
                    .set(s.SHA256, SHA_C)
                    .set(s.SIZE_BYTES, 2000L)
                    .set(s.SIGNED_AT, now)
                    .set(s.VERSION, 2L)
                    .where(s.ID.eq(slot))
                    .execute()
                val r = SIGNATURE_REQUEST
                tenantDsl
                    .current()
                    .update(r)
                    .set(r.HEAD_REVISION, 1)
                    .set(r.HEAD_FILE_ID, output)
                    .set(r.HEAD_VERSION_ID, output)
                    .set(r.HEAD_SHA256, SHA_C)
                    .set(r.HEAD_SIZE_BYTES, 2000L)
                    .set(r.VERSION, r.VERSION.plus(1))
                    .where(r.ID.eq(request))
                    .execute()
            }
        }
        return slot
    }

    /** A check of [request]'s head, as the check job will write it. */
    fun aCheck(
        tenant: TestTenant,
        request: UUID,
    ): UUID =
        transactions.inTenant(tenant.id) {
            val c = SIGNATURE_CHECK
            val id = ids.next()
            tenantDsl
                .current()
                .insertInto(c)
                .set(c.ID, id)
                .set(c.TENANT_ID, tenant.id.value)
                .set(c.REQUEST_ID, request)
                .set(c.REVISION, 1)
                .set(c.HEAD_SHA256, SHA_C)
                .set(c.RESULTS, JSONB.valueOf("""[{"field":"Signature1","status":"VALID_TEST"}]"""))
                .set(c.REPORT_SHA256, SHA_B)
                .set(c.CHECKED_AT, OffsetDateTime.now(ZoneOffset.UTC))
                .execute()
            id
        }

    companion object {
        const val ALICE = "alice@sign.example"
        const val BOB = "bob@sign.example"
        val SHA_A: String = "a".repeat(64)
        val SHA_B: String = "b".repeat(64)
        val SHA_C: String = "c".repeat(64)

        /** One test PKI run for the module's tests (RSA key generation takes a second or two): Alice and Bob. */
        val PKI: TestPki.Issued by lazy {
            TestPki.generate(listOf(TestPki.Signer("Alice Signer", ALICE), TestPki.Signer("Bob Signer", BOB)), Instant.now())
        }
    }
}

/**
 * A small CA for certificates the test PKI never makes (no nonRepudiation, a foreign email): a self-signed root whose key
 * the test keeps. Test code only.
 */
class LeafCa(
    notBefore: Instant = Instant.now(),
) {
    private val serial = AtomicLong(1)
    private val from = notBefore.truncatedTo(ChronoUnit.SECONDS)
    private val until = from.plus(365, ChronoUnit.DAYS)
    private val keys = keyPair()
    private val name = X500Name("CN=memo Test Leaf CA — NOT FOR PRODUCTION")
    val certificate: X509Certificate =
        build(name, keys.public, BasicConstraints(true), KeyUsage(KeyUsage.keyCertSign or KeyUsage.cRLSign), null)

    /** A certificate for [email] with [usage] (nonRepudiation and digitalSignature by default), and its key. */
    fun issue(
        email: String,
        usage: Int = KeyUsage.nonRepudiation or KeyUsage.digitalSignature,
    ): TestPki.IssuedSigner {
        val leafKeys = keyPair()
        val certificate = build(X500Name("CN=$email"), leafKeys.public, null, KeyUsage(usage), email)
        return TestPki.IssuedSigner(TestPki.Signer(email, email), certificate, leafKeys.private, listOf(certificate, this.certificate))
    }

    private fun build(
        subject: X500Name,
        publicKey: java.security.PublicKey,
        constraints: BasicConstraints?,
        usage: KeyUsage,
        email: String?,
    ): X509Certificate {
        val builder =
            JcaX509v3CertificateBuilder(
                name,
                BigInteger.valueOf(serial.getAndIncrement()),
                Date.from(from),
                Date.from(until),
                subject,
                publicKey,
            )
        constraints?.let { builder.addExtension(Extension.basicConstraints, true, it) }
        builder.addExtension(Extension.keyUsage, true, usage)
        email?.let {
            builder.addExtension(Extension.subjectAlternativeName, false, GeneralNames(GeneralName(GeneralName.rfc822Name, it)))
        }
        return JcaX509CertificateConverter().getCertificate(builder.build(JcaContentSignerBuilder("SHA256withRSA").build(keys.private)))
    }

    private fun keyPair(): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(KEY_BITS) }.generateKeyPair()

    private companion object {
        const val KEY_BITS = 3072
    }
}

/** Lower-case hex, as the tables keep hashes. */
fun hex(bytes: ByteArray): String = HexFormat.of().formatHex(bytes)
