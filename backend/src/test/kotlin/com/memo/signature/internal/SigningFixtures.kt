package com.memo.signature.internal

import com.memo.memo.internal.rendition.Block
import com.memo.memo.internal.rendition.PageDocument
import com.memo.memo.internal.rendition.PdfBoxPageRenderer
import com.memo.memo.internal.rendition.PdfaValidator
import com.memo.memo.internal.rendition.RecordAssembler
import com.memo.memo.internal.rendition.RecordMetadata
import com.memo.memo.internal.rendition.RecordPart
import com.memo.signature.SignerCredential
import com.memo.signature.SigningAlgorithm
import com.memo.signature.testpki.TestPki
import eu.europa.esig.dss.enumerations.DigestAlgorithm
import eu.europa.esig.dss.model.InMemoryDocument
import eu.europa.esig.dss.spi.x509.revocation.crl.ExternalResourcesCRLSource
import eu.europa.esig.dss.spi.x509.tsp.KeyEntityTSPSource
import org.bouncycastle.asn1.x500.X500Name
import org.bouncycastle.asn1.x509.BasicConstraints
import org.bouncycastle.asn1.x509.ExtendedKeyUsage
import org.bouncycastle.asn1.x509.Extension
import org.bouncycastle.asn1.x509.KeyPurposeId
import org.bouncycastle.asn1.x509.KeyUsage
import org.bouncycastle.cert.X509v2CRLBuilder
import org.bouncycastle.cert.jcajce.JcaX509CRLConverter
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter
import org.bouncycastle.cert.jcajce.JcaX509ExtensionUtils
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder
import java.io.BufferedInputStream
import java.math.BigInteger
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.cert.X509CRL
import java.security.cert.X509Certificate
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.Date
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

/** A credential over a key in memory, as the `software` provider will hold one (T2), for the signing-core tests. */
class KeyCredential(
    private val issued: TestPki.IssuedSigner,
    override val chain: List<X509Certificate> = issued.chain,
) : SignerCredential {
    override val id: UUID = UUID.randomUUID()
    override val test = true
    override val algorithm = SigningAlgorithm.forKey(issued.certificate.publicKey)

    override fun sign(toBeSigned: ByteArray): ByteArray =
        algorithm.newSignature().run {
            initSign(issued.privateKey)
            update(toBeSigned)
            sign()
        }
}

/** A PDF/A-2u record made by the memo module's record machinery (ADR-0053), [pages] pages of generated text. */
fun recordPdf(
    validator: PdfaValidator,
    out: Path,
    pages: Int,
): Path {
    val blocks =
        (1..pages).flatMap { page ->
            listOfNotNull(
                Block.Heading("Item $page"),
                Block.Paragraph("The committee noted the paper for item $page and resolved as recorded in the register."),
                Block.PageBreak.takeIf { page < pages },
            )
        }
    val document = PageDocument("MCC meeting 12", "Minutes record v1", blocks)
    val metadata =
        RecordMetadata(
            "Minutes record v1, MCC meeting 12",
            "MCC/2026/12",
            "Source SHA-256 3f9a1c07",
            "memo",
            "memo test",
            Instant.parse("2026-12-18T10:00:00Z"),
        )
    RecordAssembler(PdfBoxPageRenderer(), validator).assemble(listOf(RecordPart.Generated("Minutes", "", document)), metadata, out)
    return out
}

/** Whether [prefix]'s bytes begin [file] (an incremental update keeps every earlier revision as is). */
fun isPrefix(
    prefix: Path,
    file: Path,
): Boolean {
    if (Files.size(prefix) > Files.size(file)) return false
    BufferedInputStream(Files.newInputStream(prefix)).use { a ->
        BufferedInputStream(Files.newInputStream(file)).use { b ->
            var next = a.read()
            while (next >= 0 && next == b.read()) next = a.read()
            return next < 0
        }
    }
}

/**
 * A small CA that keeps its key, for the extension proof only: it issues a timestamping certificate (for the in-test
 * TSA), a signer certificate and a CRL. The test PKI throws its CA keys away, so B-LT's revocation data needs this one.
 */
class RevocableCa(
    notBefore: Instant,
) {
    private val serial = AtomicLong(1)
    private val from = notBefore.truncatedTo(ChronoUnit.SECONDS)
    private val until = from.plus(365, ChronoUnit.DAYS)
    private val keys = keyPair()
    private val name = X500Name("CN=memo Test Revocable CA — NOT FOR PRODUCTION,O=${TestPki.ORGANISATION}")
    val certificate: X509Certificate =
        build(name, keys, BasicConstraints(true), KeyUsage(KeyUsage.keyCertSign or KeyUsage.cRLSign), null)

    /** A TSA certificate (critical timeStamping EKU) and its key. */
    fun timestamping(): Pair<X509Certificate, KeyPair> {
        val tsaKeys = keyPair()
        val eku = ExtendedKeyUsage(KeyPurposeId.id_kp_timeStamping)
        return build(X500Name("CN=memo Test TSA — NOT FOR PRODUCTION"), tsaKeys, null, KeyUsage(KeyUsage.digitalSignature), eku) to tsaKeys
    }

    /** A document-signing certificate, as an [TestPki.IssuedSigner] so the signing core can use it. */
    fun signer(name: String): TestPki.IssuedSigner {
        val signerKeys = keyPair()
        val usage = KeyUsage(KeyUsage.nonRepudiation or KeyUsage.digitalSignature)
        val certificate = build(X500Name("CN=$name,O=${TestPki.ORGANISATION}"), signerKeys, null, usage, null)
        val chain = listOf(certificate, this.certificate)
        return TestPki.IssuedSigner(TestPki.Signer(name, "signer@demo.example"), certificate, signerKeys.private, chain)
    }

    /** An empty CRL (nothing revoked), valid for a week from [at]. */
    fun crl(at: Instant): X509CRL {
        val builder = X509v2CRLBuilder(name, Date.from(at)).setNextUpdate(Date.from(at.plus(7, ChronoUnit.DAYS)))
        builder.addExtension(Extension.authorityKeyIdentifier, false, JcaX509ExtensionUtils().createAuthorityKeyIdentifier(keys.public))
        return JcaX509CRLConverter().getCRL(builder.build(JcaContentSignerBuilder("SHA256withRSA").build(keys.private)))
    }

    fun crlSource(at: Instant) = ExternalResourcesCRLSource(InMemoryDocument(crl(at).encoded))

    /** The in-test TSA: Bouncy Castle's `TimeStampTokenGenerator` behind DSS's `TSPSource`, with a key of this CA. */
    fun tsa(at: Instant): KeyEntityTSPSource {
        val (tsaCertificate, tsaKeys) = timestamping()
        return KeyEntityTSPSource(tsaKeys.private, tsaCertificate, listOf(tsaCertificate, certificate)).apply {
            setTsaPolicy("2.999.7077.3")
            setDigestAlgorithm(DigestAlgorithm.SHA256)
            setAcceptedDigestAlgorithms(listOf(DigestAlgorithm.SHA256, DigestAlgorithm.SHA384, DigestAlgorithm.SHA512))
            setProductionTime(Date.from(at))
        }
    }

    private fun build(
        subject: X500Name,
        subjectKeys: KeyPair,
        constraints: BasicConstraints?,
        usage: KeyUsage,
        eku: ExtendedKeyUsage?,
    ): X509Certificate {
        val utils = JcaX509ExtensionUtils()
        val builder =
            JcaX509v3CertificateBuilder(
                name,
                BigInteger.valueOf(serial.getAndIncrement()),
                Date.from(from),
                Date.from(until),
                subject,
                subjectKeys.public,
            )
        builder.addExtension(Extension.subjectKeyIdentifier, false, utils.createSubjectKeyIdentifier(subjectKeys.public))
        builder.addExtension(Extension.authorityKeyIdentifier, false, utils.createAuthorityKeyIdentifier(keys.public))
        constraints?.let { builder.addExtension(Extension.basicConstraints, true, it) }
        builder.addExtension(Extension.keyUsage, true, usage)
        eku?.let { builder.addExtension(Extension.extendedKeyUsage, true, it) }
        return JcaX509CertificateConverter().getCertificate(builder.build(JcaContentSignerBuilder("SHA256withRSA").build(keys.private)))
    }

    private fun keyPair(): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(TestPki.KEY_BITS) }.generateKeyPair()
}
