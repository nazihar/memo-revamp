package com.memo.signature.testpki

import org.bouncycastle.asn1.ASN1EncodableVector
import org.bouncycastle.asn1.ASN1Integer
import org.bouncycastle.asn1.ASN1ObjectIdentifier
import org.bouncycastle.asn1.DERSequence
import org.bouncycastle.asn1.DERTaggedObject
import org.bouncycastle.asn1.DERUTF8String
import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.asn1.x500.X500NameBuilder
import org.bouncycastle.asn1.x500.style.BCStyle
import org.bouncycastle.asn1.x509.AccessDescription
import org.bouncycastle.asn1.x509.AuthorityInformationAccess
import org.bouncycastle.asn1.x509.BasicConstraints
import org.bouncycastle.asn1.x509.CRLDistPoint
import org.bouncycastle.asn1.x509.CertificatePolicies
import org.bouncycastle.asn1.x509.DistributionPoint
import org.bouncycastle.asn1.x509.DistributionPointName
import org.bouncycastle.asn1.x509.ExtendedKeyUsage
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.GeneralName
import org.bouncycastle.asn1.x509.GeneralNames
import org.bouncycastle.asn1.x509.KeyPurposeId
import org.bouncycastle.asn1.x509.KeyUsage
import org.bouncycastle.asn1.x509.PolicyInformation
import org.bouncycastle.cert.X509v3CertificateBuilder
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter
import org.bouncycastle.cert.jcajce.JcaX509ExtensionUtils
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder
import java.math.BigInteger
import java.net.URI
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.time.Instant
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.Date

/**
 * The test PKI of ADR-0077 (Phase 5 Q3): one generator, run by the demo seeder on dev and by tests in-process, so no key
 * is ever committed and no CA runs in the app. One [generate] makes a root ("memo Test Root CA — NOT FOR PRODUCTION",
 * RSA 4096, 20 years), an issuing CA (RSA 3072, 10 years, path length 0) and one certificate per signer that mirrors a
 * duplicated AD CS "User Signature Only" template (research §5): RSA 3072, 2 years, key usage nonRepudiation and
 * digitalSignature (critical), the EKUs Microsoft Document Signing, Adobe Authentic Documents and RFC 9336 documentSigning,
 * a SAN with the email and a UPN, a test certificate policy under 2.999 and AD CS's template-information extension.
 *
 * The two CA keys live only inside [generate] and are dropped when it returns: the result holds the signers' keys only,
 * so nothing can issue another certificate under this root. A new signer later needs a new run (a new root).
 */
object TestPki {
    /** "NOT FOR PRODUCTION", in every name this PKI writes. */
    const val ORGANISATION = "memo test PKI — NOT FOR PRODUCTION"
    const val ROOT_NAME = "memo Test Root CA — NOT FOR PRODUCTION"
    const val ISSUING_NAME = "memo Test Issuing CA — NOT FOR PRODUCTION"

    /** The test certificate policy (2.999 is the ASN.1 example arc: never a real policy). */
    const val TEST_POLICY = "2.999.7077.1"

    /** The AD CS certificate template the signer certificates claim (a test OID; AD CS gives each template its own). */
    const val TEST_TEMPLATE = "2.999.7077.2"
    const val MS_DOCUMENT_SIGNING = "1.3.6.1.4.1.311.10.3.12"
    const val ADOBE_AUTHENTIC_DOCUMENTS = "1.2.840.113583.1.1.5"
    const val DOCUMENT_SIGNING = "1.3.6.1.5.5.7.3.36"
    const val MS_UPN = "1.3.6.1.4.1.311.20.2.3"
    const val MS_TEMPLATE_INFORMATION = "1.3.6.1.4.1.311.21.7"

    const val ROOT_KEY_BITS = 4096
    const val KEY_BITS = 3072
    const val ROOT_YEARS = 20L
    const val ISSUING_YEARS = 10L
    const val SIGNER_YEARS = 2L
    private const val SERIAL_BITS = 127
    private const val TEMPLATE_MAJOR_VERSION = 100L
    private const val TEMPLATE_MINOR_VERSION = 3L
    private const val CERTIFICATE_SIGNATURE = "SHA256withRSA"

    /** One person to issue a certificate for. [upn] is their Windows logon name (the email when there is none). */
    data class Signer(
        val name: String,
        val email: String,
        val upn: String = email,
    )

    /** A signer's certificate and key, with the chain up to the root. */
    class IssuedSigner(
        val signer: Signer,
        val certificate: X509Certificate,
        val privateKey: PrivateKey,
        val chain: List<X509Certificate>,
    )

    /** One run's root, issuing CA and signers. The CA keys are not part of it. */
    class Issued(
        val root: X509Certificate,
        val issuing: X509Certificate,
        val signers: List<IssuedSigner>,
    )

    /**
     * Makes a new root, issuing CA and one certificate per signer, all valid from [notBefore] (from the caller's clock).
     * [revocationBase], for a test only, puts an AIA and a CRL distribution point under that URL into the signer
     * certificates (as a real CA would), to prove validation never fetches them; the demo seeder never sets it.
     */
    fun generate(
        signers: List<Signer>,
        notBefore: Instant,
        revocationBase: URI? = null,
    ): Issued {
        val from = notBefore.truncatedTo(ChronoUnit.SECONDS)
        val rootKeys = keyPair(ROOT_KEY_BITS)
        val rootName = caName(ROOT_NAME)
        val root =
            issue(
                Template(rootName, rootKeys, rootKeys.private, from, years(from, ROOT_YEARS), null),
                caExtensions(pathLength = null),
            )
        val issuingKeys = keyPair(KEY_BITS)
        val issuingName = caName(ISSUING_NAME)
        val issuing =
            issue(
                Template(issuingName, issuingKeys, rootKeys.private, from, years(from, ISSUING_YEARS), root),
                caExtensions(pathLength = 0),
            )
        val issued =
            signers.map { signer ->
                val keys = keyPair(KEY_BITS)
                val certificate =
                    issue(
                        Template(signerName(signer), keys, issuingKeys.private, from, years(from, SIGNER_YEARS), issuing),
                        signerExtensions(signer, revocationBase),
                    )
                IssuedSigner(signer, certificate, keys.private, listOf(certificate, issuing, root))
            }
        return Issued(root, issuing, issued)
    }

    /** A certificate to issue. A self-signed one (the root) has no [issuerCertificate]. */
    private class Template(
        val subject: X500Name,
        val keys: KeyPair,
        val issuerKey: PrivateKey,
        val from: Instant,
        val until: Instant,
        val issuerCertificate: X509Certificate?,
    ) {
        val issuer: X500Name = issuerCertificate?.let { X500Name.getInstance(it.subjectX500Principal.encoded) } ?: subject
    }

    private fun issue(
        template: Template,
        extensions: (X509v3CertificateBuilder) -> Unit,
    ): X509Certificate {
        val utils = JcaX509ExtensionUtils()
        val builder =
            JcaX509v3CertificateBuilder(
                template.issuer,
                BigInteger(SERIAL_BITS, random).add(BigInteger.ONE),
                Date.from(template.from),
                Date.from(template.until),
                template.subject,
                template.keys.public,
            )
        builder.addExtension(Extension.subjectKeyIdentifier, false, utils.createSubjectKeyIdentifier(template.keys.public))
        val authorityKey = template.issuerCertificate?.publicKey ?: template.keys.public
        builder.addExtension(Extension.authorityKeyIdentifier, false, utils.createAuthorityKeyIdentifier(authorityKey))
        extensions(builder)
        val signer = JcaContentSignerBuilder(CERTIFICATE_SIGNATURE).build(template.issuerKey)
        return JcaX509CertificateConverter().getCertificate(builder.build(signer))
    }

    private fun caExtensions(pathLength: Int?): (X509v3CertificateBuilder) -> Unit =
        { builder ->
            val constraints = if (pathLength == null) BasicConstraints(true) else BasicConstraints(pathLength)
            builder.addExtension(Extension.basicConstraints, true, constraints)
            builder.addExtension(Extension.keyUsage, true, KeyUsage(KeyUsage.keyCertSign or KeyUsage.cRLSign))
        }

    private fun signerExtensions(
        signer: Signer,
        revocationBase: URI?,
    ): (X509v3CertificateBuilder) -> Unit =
        { builder ->
            builder.addExtension(Extension.keyUsage, true, KeyUsage(KeyUsage.nonRepudiation or KeyUsage.digitalSignature))
            val purposes =
                listOf(MS_DOCUMENT_SIGNING, ADOBE_AUTHENTIC_DOCUMENTS, DOCUMENT_SIGNING)
                    .map { KeyPurposeId.getInstance(ASN1ObjectIdentifier(it)) }
            builder.addExtension(Extension.extendedKeyUsage, false, ExtendedKeyUsage(purposes.toTypedArray()))
            val upn = DERSequence(arrayOf(ASN1ObjectIdentifier(MS_UPN), DERTaggedObject(true, 0, DERUTF8String(signer.upn))))
            val names = GeneralNames(arrayOf(GeneralName(GeneralName.rfc822Name, signer.email), GeneralName(GeneralName.otherName, upn)))
            builder.addExtension(Extension.subjectAlternativeName, false, names)
            val policies = CertificatePolicies(PolicyInformation(ASN1ObjectIdentifier(TEST_POLICY)))
            builder.addExtension(Extension.certificatePolicies, false, policies)
            builder.addExtension(ASN1ObjectIdentifier(MS_TEMPLATE_INFORMATION), false, templateInformation())
            revocationBase?.let { addRevocationPointers(builder, it) }
        }

    /** AD CS's CertificateTemplate: the template's OID, then its major and minor version. */
    private fun templateInformation(): DERSequence {
        val fields = ASN1EncodableVector()
        fields.add(ASN1ObjectIdentifier(TEST_TEMPLATE))
        fields.add(ASN1Integer(TEMPLATE_MAJOR_VERSION))
        fields.add(ASN1Integer(TEMPLATE_MINOR_VERSION))
        return DERSequence(fields)
    }

    private fun addRevocationPointers(
        builder: X509v3CertificateBuilder,
        base: URI,
    ) {
        val issuerUrl = GeneralName(GeneralName.uniformResourceIdentifier, base.resolve("issuing.crt").toString())
        val ocspUrl = GeneralName(GeneralName.uniformResourceIdentifier, base.resolve("ocsp").toString())
        val access =
            AuthorityInformationAccess(
                arrayOf(
                    AccessDescription(AccessDescription.id_ad_caIssuers, issuerUrl),
                    AccessDescription(AccessDescription.id_ad_ocsp, ocspUrl),
                ),
            )
        builder.addExtension(Extension.authorityInfoAccess, false, access)
        val crlUrl = GeneralName(GeneralName.uniformResourceIdentifier, base.resolve("issuing.crl").toString())
        val point = DistributionPoint(DistributionPointName(GeneralNames(crlUrl)), null, null)
        builder.addExtension(Extension.cRLDistributionPoints, false, CRLDistPoint(arrayOf(point)))
    }

    private fun caName(commonName: String): X500Name =
        X500NameBuilder(BCStyle.INSTANCE).addRDN(BCStyle.CN, commonName).addRDN(BCStyle.O, ORGANISATION).build()

    private fun signerName(signer: Signer): X500Name =
        X500NameBuilder(BCStyle.INSTANCE)
            .addRDN(BCStyle.CN, signer.name)
            .addRDN(BCStyle.EmailAddress, signer.email)
            .addRDN(BCStyle.O, ORGANISATION)
            .build()

    private fun years(
        from: Instant,
        years: Long,
    ): Instant = from.atOffset(ZoneOffset.UTC).plusYears(years).toInstant()

    private fun keyPair(bits: Int): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(bits, random) }.generateKeyPair()

    private val random = SecureRandom()
}
