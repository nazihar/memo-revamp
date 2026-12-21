package com.memo.signature.testpki

import org.assertj.core.api.Assertions.assertThat
import org.bouncycastle.asn1.ASN1Integer
import org.bouncycastle.asn1.ASN1ObjectIdentifier
import org.bouncycastle.asn1.ASN1OctetString
import org.bouncycastle.asn1.ASN1Primitive
import org.bouncycastle.asn1.ASN1Sequence
import org.bouncycastle.asn1.ASN1TaggedObject
import org.bouncycastle.asn1.DERUTF8String
import org.bouncycastle.asn1.x509.CertificatePolicies
import org.junit.jupiter.api.Test
import java.security.PrivateKey
import java.security.cert.CertPathValidator
import java.security.cert.CertificateFactory
import java.security.cert.PKIXParameters
import java.security.cert.TrustAnchor
import java.security.cert.X509Certificate
import java.security.interfaces.RSAKey
import java.time.Instant
import java.time.ZoneOffset
import java.util.Date

/**
 * The test PKI (ADR-0077, test plan T1): the template mirrors a duplicated AD CS "User Signature Only" certificate, every
 * name says NOT FOR PRODUCTION, the chain validates with the JDK's PKIX, and the CA keys are not part of the result.
 */
class TestPkiTest {
    private val now = Instant.parse("2026-12-20T09:00:00Z")
    private val pki by lazy {
        TestPki.generate(
            listOf(TestPki.Signer("Farhana Rahman", "chair@demo.example", "farhana.rahman@demo.example")),
            notBefore = now,
        )
    }
    private val signer by lazy { pki.signers.single() }

    @Test
    fun `the root and issuing CA are named NOT FOR PRODUCTION, with their key sizes, lifetimes and path length`() {
        assertThat(pki.root.subjectX500Principal.name).contains("CN=memo Test Root CA — NOT FOR PRODUCTION")
        assertThat(pki.root.subjectX500Principal).isEqualTo(pki.root.issuerX500Principal)
        assertThat(pki.issuing.subjectX500Principal.name).contains("CN=memo Test Issuing CA — NOT FOR PRODUCTION")
        assertThat(pki.issuing.issuerX500Principal).isEqualTo(pki.root.subjectX500Principal)
        assertThat((pki.root.publicKey as RSAKey).modulus.bitLength()).isEqualTo(4096)
        assertThat((pki.issuing.publicKey as RSAKey).modulus.bitLength()).isEqualTo(3072)
        assertThat(pki.root.notAfter.toInstant()).isEqualTo(years(20))
        assertThat(pki.issuing.notAfter.toInstant()).isEqualTo(years(10))
        assertThat(pki.root.basicConstraints).isEqualTo(Int.MAX_VALUE)
        assertThat(pki.issuing.basicConstraints).isEqualTo(0)
        assertThat(pki.root.criticalExtensionOIDs).contains("2.5.29.19", "2.5.29.15")
        // keyCertSign and cRLSign only.
        assertThat(
            pki.issuing.keyUsage
                .withIndex()
                .filter { it.value }
                .map { it.index },
        ).containsExactly(5, 6)
    }

    @Test
    fun `a signer certificate mirrors the AD CS document-signing template`() {
        val certificate = signer.certificate
        assertThat(certificate.subjectX500Principal.name).contains("CN=Farhana Rahman").contains("NOT FOR PRODUCTION")
        assertThat((certificate.publicKey as RSAKey).modulus.bitLength()).isEqualTo(3072)
        assertThat(certificate.notBefore.toInstant()).isEqualTo(now)
        assertThat(certificate.notAfter.toInstant()).isEqualTo(years(2))
        assertThat(certificate.basicConstraints).isEqualTo(-1)
        // digitalSignature (0) and nonRepudiation (1), critical.
        assertThat(
            certificate.keyUsage
                .withIndex()
                .filter { it.value }
                .map { it.index },
        ).containsExactly(0, 1)
        assertThat(certificate.criticalExtensionOIDs).containsExactly("2.5.29.15")
        assertThat(certificate.extendedKeyUsage).containsExactly(
            TestPki.MS_DOCUMENT_SIGNING,
            TestPki.ADOBE_AUTHENTIC_DOCUMENTS,
            TestPki.DOCUMENT_SIGNING,
        )
        val names = certificate.subjectAlternativeNames.map { it[0] as Int to it[1] }
        assertThat(names).contains(1 to "chair@demo.example")
        val upn = names.single { it.first == 0 }.second as ByteArray
        assertThat(otherName(upn)).isEqualTo(TestPki.MS_UPN to "farhana.rahman@demo.example")
        val policies = CertificatePolicies.getInstance(extension(certificate, "2.5.29.32"))
        assertThat(policies.policyInformation.map { it.policyIdentifier.id }).containsExactly(TestPki.TEST_POLICY)
        val template = ASN1Sequence.getInstance(extension(certificate, TestPki.MS_TEMPLATE_INFORMATION))
        assertThat(ASN1ObjectIdentifier.getInstance(template.getObjectAt(0)).id).isEqualTo(TestPki.TEST_TEMPLATE)
        assertThat(ASN1Integer.getInstance(template.getObjectAt(1)).value.toInt()).isEqualTo(100)
        // No AIA or CRL distribution point unless a test asks for them.
        assertThat(certificate.getExtensionValue("1.3.6.1.5.5.7.1.1")).isNull()
        assertThat(certificate.getExtensionValue("2.5.29.31")).isNull()
    }

    @Test
    fun `the signer's chain validates to the root with PKIX, and the key matches the certificate`() {
        val factory = CertificateFactory.getInstance("X.509")
        val path = factory.generateCertPath(signer.chain.dropLast(1))
        val parameters =
            PKIXParameters(setOf(TrustAnchor(pki.root, null))).apply {
                isRevocationEnabled = false
                date = Date.from(now.plusSeconds(60))
            }
        CertPathValidator.getInstance("PKIX").validate(path, parameters)
        assertThat(signer.chain).containsExactly(signer.certificate, pki.issuing, pki.root)
        assertThat((signer.privateKey as RSAKey).modulus).isEqualTo((signer.certificate.publicKey as RSAKey).modulus)
    }

    @Test
    fun `the CA keys are not reachable from the result, only the signers' own keys`() {
        val keys = privateKeysIn(pki, mutableSetOf())
        assertThat(keys).containsExactly(signer.privateKey)
        val fresh = TestPki.generate(listOf(TestPki.Signer("A", "a@demo.example")), notBefore = now)
        assertThat(fresh.root.serialNumber).isNotEqualTo(pki.root.serialNumber)
        assertThat(fresh.root.publicKey).isNotEqualTo(pki.root.publicKey)
    }

    @Test
    fun `a revocation base puts an AIA and a CRL distribution point under it`() {
        val issued =
            TestPki.generate(listOf(TestPki.Signer("B", "b@demo.example")), now, java.net.URI("http://127.0.0.1:9/pki/"))
        val certificate = issued.signers.single().certificate
        assertThat(String(certificate.getExtensionValue("1.3.6.1.5.5.7.1.1"), Charsets.ISO_8859_1))
            .contains("http://127.0.0.1:9/pki/issuing.crt")
            .contains("http://127.0.0.1:9/pki/ocsp")
        assertThat(String(certificate.getExtensionValue("2.5.29.31"), Charsets.ISO_8859_1)).contains("http://127.0.0.1:9/pki/issuing.crl")
    }

    /** Every private key reachable through the result's fields (a walk over the object graph, certificates excluded). */
    private fun privateKeysIn(
        value: Any?,
        seen: MutableSet<Int>,
    ): List<PrivateKey> {
        val leaf = value == null || value is X509Certificate || value is String
        if (leaf || !seen.add(System.identityHashCode(value))) return emptyList()
        return when (value) {
            is PrivateKey -> {
                listOf(value)
            }

            is Iterable<*> -> {
                value.flatMap { privateKeysIn(it, seen) }
            }

            else -> {
                if (value.javaClass.name.startsWith("com.memo")) {
                    value.javaClass.declaredFields.flatMap { field ->
                        field.isAccessible = true
                        privateKeysIn(field.get(value), seen)
                    }
                } else {
                    emptyList()
                }
            }
        }
    }

    private fun years(n: Long) = now.atOffset(ZoneOffset.UTC).plusYears(n).toInstant()

    private fun extension(
        certificate: X509Certificate,
        oid: String,
    ): ASN1Primitive = ASN1Primitive.fromByteArray(ASN1OctetString.getInstance(certificate.getExtensionValue(oid)).octets)

    private fun otherName(encoded: ByteArray): Pair<String, String> {
        // The JDK gives the GeneralName's DER, an implicitly tagged [0] OtherName.
        val primitive = ASN1Primitive.fromByteArray(encoded)
        val sequence =
            if (primitive is ASN1TaggedObject) ASN1Sequence.getInstance(primitive, false) else ASN1Sequence.getInstance(primitive)
        val type = ASN1ObjectIdentifier.getInstance(sequence.getObjectAt(0)).id
        val value = DERUTF8String.getInstance(ASN1TaggedObject.getInstance(sequence.getObjectAt(1)).explicitBaseObject).string
        return type to value
    }
}
