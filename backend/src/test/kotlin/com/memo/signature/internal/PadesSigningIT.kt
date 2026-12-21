package com.memo.signature.internal

import com.memo.memo.internal.rendition.VeraPdfValidator
import com.memo.signature.AnchorKind
import com.memo.signature.SignatureStatus
import com.memo.signature.testpki.TestPki
import eu.europa.esig.dss.enumerations.SignatureLevel
import eu.europa.esig.dss.model.FileDocument
import eu.europa.esig.dss.model.x509.CertificateToken
import eu.europa.esig.dss.pades.PAdESSignatureParameters
import eu.europa.esig.dss.pades.signature.PAdESService
import eu.europa.esig.dss.spi.x509.CommonTrustedCertificateSource
import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.pdmodel.graphics.color.PDColor
import org.apache.pdfbox.pdmodel.graphics.color.PDDeviceRGB
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationSquare
import org.assertj.core.api.Assertions.assertThat
import org.bouncycastle.asn1.ASN1InputStream
import org.bouncycastle.asn1.cms.ContentInfo
import org.bouncycastle.cert.jcajce.JcaCertStore
import org.bouncycastle.cms.CMSSignedData
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.HexFormat

/**
 * The signing core (ADR-0077, test plan T1, the phase's special test): a 40-page PDF/A-2u record signed at PAdES B-B with
 * test-PKI certificates validates as VALID_TEST in DSS, stays PDF/A-2u and keeps the record's bytes as its prefix; a
 * second signer adds a revision and both validate; tampering reads CHANGED or UNTRUSTED; and B-B extends to B-T, B-LT and
 * B-LTA without signing again.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PadesSigningIT {
    private val now: Instant = Instant.now()
    private val dir: Path = Files.createTempDirectory("pades-it-")
    private val veraPdf = VeraPdfValidator(Duration.ofSeconds(120))
    private val signer = PadesSigner()
    private val validator = PadesValidator(Clock.systemUTC())
    private val pki =
        TestPki.generate(
            listOf(
                TestPki.Signer("Farhana Rahman", "chair@demo.example"),
                TestPki.Signer("Tanvir Ahmed", "secretary@demo.example"),
            ),
            notBefore = now.minus(Duration.ofDays(1)),
        )
    private val chair = KeyCredential(pki.signers[0])
    private val secretary = KeyCredential(pki.signers[1])
    private val anchors = listOf(ValidationAnchor(pki.root, AnchorKind.TEST), ValidationAnchor(pki.issuing, AnchorKind.TEST))
    private val record: Path by lazy { recordPdf(veraPdf, dir.resolve("record.pdf"), 40) }
    private val signedOnce: Path by lazy {
        dir.resolve("revision-1.pdf").also { signer.sign(record, it, chair, details("Chair", "Farhana Rahman")) }
    }
    private val signedTwice: Path by lazy {
        dir.resolve("revision-2.pdf").also {
            assertThat(signer.sign(signedOnce, it, secretary, details("Secretary", "Tanvir Ahmed"))).isEqualTo("Signature2")
        }
    }

    @AfterAll
    fun cleanUp() {
        veraPdf.destroy()
        dir.toFile().deleteRecursively()
    }

    @Test
    fun `a signed 40-page record is VALID_TEST, still PDF-A-2u, and begins with the record's bytes`() {
        val started = System.nanoTime()
        val out = dir.resolve("timed.pdf")
        val field = signer.sign(record, out, chair, details("Chair", "Farhana Rahman"))
        val signing = Duration.ofNanos(System.nanoTime() - started)
        val validationStarted = System.nanoTime()
        val validation = validator.validate(out, anchors, listOf("Signature1"))
        val validating = Duration.ofNanos(System.nanoTime() - validationStarted)
        val size = "${Files.size(record)} bytes"
        println("PadesSigningIT: 40 pages, $size; signed in ${signing.toMillis()} ms, validated in ${validating.toMillis()} ms")

        assertThat(field).isEqualTo("Signature1")
        val outcome = validation.outcome("Signature1")!!
        assertThat(outcome.status).isEqualTo(SignatureStatus.VALID_TEST)
        assertThat(outcome.indication).isEqualTo("TOTAL_PASSED")
        assertThat(outcome.level).isEqualTo(SignatureLevel.PAdES_BASELINE_B.name)
        assertThat(outcome.claimedAt).isEqualTo(now.truncatedTo(java.time.temporal.ChronoUnit.SECONDS))
        assertThat(outcome.certificateSha256).isEqualTo(sha256(chair.chain.first().encoded))
        assertThat(validation.signatures).hasSize(1)
        assertThat(validation.documentTimestamps).isZero()
        assertThat(validation.reportSha256).hasSize(64)
        assertThat(isPrefix(record, out)).isTrue()

        val pdfa = veraPdf.validate(out)
        assertThat(pdfa.failedRules).isEmpty()
        assertThat(pdfa.compliant).isTrue()

        Loader.loadPDF(out.toFile()).use { document ->
            val signature = document.signatureDictionaries.single()
            assertThat(signature.reason).isEqualTo("Signed as Chair")
            assertThat(signature.name).isEqualTo("Farhana Rahman")
            assertThat(signature.subFilter).isEqualTo("ETSI.CAdES.detached")
            val contents = signature.getContents(Files.readAllBytes(out))
            val cms = CMSSignedData(ContentInfo.getInstance(ASN1InputStream(contents).use { it.readObject() }))
            assertThat(
                cms.signerInfos.signers
                    .single()
                    .encryptionAlgOID,
            ).isEqualTo(RSASSA_PSS)
            // An approval signature: invisible, and no certification (DocMDP) that would lock the record.
            val field = document.signatureFields.single()
            assertThat(field.partialName).isEqualTo("Signature1")
            assertThat(
                field.widgets
                    .single()
                    .rectangle.width,
            ).isZero()
            assertThat(document.documentCatalog.cosObject.getCOSDictionary(COSName.PERMS)).isNull()
        }
    }

    @Test
    fun `a second signer adds a revision, and both signatures validate`() {
        val validation = validator.validate(signedTwice, anchors, listOf("Signature1", "Signature2"))

        assertThat(validation.signatures.map { it.fieldName to it.status }).containsExactlyInAnyOrder(
            "Signature1" to SignatureStatus.VALID_TEST,
            "Signature2" to SignatureStatus.VALID_TEST,
        )
        assertThat(isPrefix(record, signedOnce)).isTrue()
        assertThat(isPrefix(signedOnce, signedTwice)).isTrue()
        assertThat(veraPdf.validate(signedTwice).compliant).isTrue()
    }

    @Test
    fun `a byte flipped inside the signed range reads CHANGED`() {
        val bytes = Files.readAllBytes(signedOnce)
        // Inside the header's binary comment, in the first signed range: the file still parses.
        bytes[HEADER_COMMENT_BYTE] = (bytes[HEADER_COMMENT_BYTE].toInt() xor 1).toByte()
        val tampered = write("flipped.pdf", bytes)

        assertThat(statusOf(tampered)).isEqualTo(SignatureStatus.CHANGED)
    }

    @Test
    fun `an appended revision that changes page 3's content reads CHANGED`() {
        val tampered = dir.resolve("page-3.pdf")
        appendRevision(signedOnce, tampered) { document ->
            val page = document.getPage(2)
            PDPageContentStream(document, page, PDPageContentStream.AppendMode.OVERWRITE, false).use { content ->
                content.beginText()
                content.setFont(PDType1Font(Standard14Fonts.FontName.HELVETICA), 12f)
                content.newLineAtOffset(72f, 700f)
                content.showText("The committee rejected the paper.")
                content.endText()
            }
            listOf(page.cosObject)
        }

        assertThat(statusOf(tampered)).isEqualTo(SignatureStatus.CHANGED)
    }

    @Test
    fun `an appended revision that covers the text with an annotation (a shadow attack) reads CHANGED`() {
        val tampered = dir.resolve("shadow.pdf")
        appendRevision(signedOnce, tampered) { document ->
            val page = document.getPage(0)
            val cover =
                PDAnnotationSquare().apply {
                    rectangle = PDRectangle(50f, 500f, 500f, 300f)
                    interiorColor = PDColor(floatArrayOf(1f, 1f, 1f), PDDeviceRGB.INSTANCE)
                    color = PDColor(floatArrayOf(1f, 1f, 1f), PDDeviceRGB.INSTANCE)
                    isPrinted = true
                    constructAppearances(document)
                }
            page.annotations = page.annotations + cover
            listOf(page.cosObject, cover.cosObject)
        }

        assertThat(statusOf(tampered)).isEqualTo(SignatureStatus.CHANGED)
    }

    @Test
    fun `a file whose signature was removed reads CHANGED for the expected signature`() {
        val tampered = dir.resolve("unsigned.pdf")
        Loader.loadPDF(signedOnce.toFile()).use { document ->
            val form = document.documentCatalog.acroForm
            val field = form.fields.single()
            field.widgets.forEach { widget -> document.pages.forEach { page -> page.annotations = page.annotations - widget } }
            form.fields = emptyList()
            document.save(tampered.toFile())
        }

        val validation = validator.validate(tampered, anchors, listOf("Signature1"))
        assertThat(validation.outcome("Signature1")!!.status).isEqualTo(SignatureStatus.CHANGED)
        assertThat(validation.outcome("Signature1")!!.indication).isNull()
    }

    @Test
    fun `a signature whose certificate was swapped for another reads CHANGED`() {
        val bytes = Files.readAllBytes(signedOnce)
        val (start, end) = contentsRange(bytes)
        // The hex digits are padded with zeros after the CMS; reading one DER object leaves the padding out.
        val raw = HexFormat.of().parseHex(String(bytes, start, end - start, Charsets.US_ASCII))
        val cms = CMSSignedData(ContentInfo.getInstance(ASN1InputStream(raw).use { it.readObject() }))
        val swapped = CMSSignedData.replaceCertificatesAndCRLs(cms, JcaCertStore(secretary.chain), null, null)
        val hex = HexFormat.of().formatHex(swapped.encoded)
        assertThat(hex.length).isLessThanOrEqualTo(end - start)
        hex.padEnd(end - start, '0').toByteArray(Charsets.US_ASCII).copyInto(bytes, start)
        val tampered = write("swapped.pdf", bytes)

        assertThat(statusOf(tampered)).isEqualTo(SignatureStatus.CHANGED)
    }

    @Test
    fun `a widened byte range reads CHANGED`() {
        val bytes = Files.readAllBytes(signedOnce)
        val text = String(bytes, Charsets.ISO_8859_1)
        val match = Regex("""/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*]""").find(text)!!
        // The first range now runs two bytes into the signature's /Contents (same digit count, so the file keeps its offsets).
        val first = match.groups[2]!!
        val widened = (first.value.toLong() + 2).toString()
        assertThat(widened).hasSameSizeAs(first.value)
        widened.toByteArray(Charsets.ISO_8859_1).copyInto(bytes, first.range.first)
        val tampered = write("byte-range.pdf", bytes)

        assertThat(statusOf(tampered)).isEqualTo(SignatureStatus.CHANGED)
    }

    @Test
    fun `a chain that reaches none of the tenant's anchors reads UNTRUSTED`() {
        val other = TestPki.generate(listOf(TestPki.Signer("Other", "other@demo.example")), notBefore = now.minus(Duration.ofDays(1)))
        val foreign = listOf(ValidationAnchor(other.root, AnchorKind.TEST), ValidationAnchor(other.issuing, AnchorKind.TEST))

        val outcome = validator.validate(signedOnce, foreign, listOf("Signature1")).outcome("Signature1")!!
        assertThat(outcome.status).isEqualTo(SignatureStatus.UNTRUSTED)
        assertThat(outcome.subIndication).startsWith("NO_CERTIFICATE_CHAIN_FOUND")
    }

    @Test
    fun `once the signing certificate has expired, a B-B signature reads CANNOT_CHECK`() {
        val later = PadesValidator(Clock.fixed(now.atOffset(ZoneOffset.UTC).plusYears(3).toInstant(), ZoneOffset.UTC))

        val outcome = later.validate(signedOnce, anchors, listOf("Signature1")).outcome("Signature1")!!
        assertThat(outcome.status).isEqualTo(SignatureStatus.CANNOT_CHECK)
        assertThat(outcome.indication).isEqualTo("INDETERMINATE")
    }

    @Test
    fun `B-B extends to B-T with the in-test TSA without signing again, and both signatures stay valid`() {
        val ca = RevocableCa(now.minus(Duration.ofDays(1)))
        val extended = dir.resolve("b-t.pdf")
        extend(signedTwice, extended, SignatureLevel.PAdES_BASELINE_T, ca)
        val withTsa = anchors + ValidationAnchor(ca.certificate, AnchorKind.TEST)

        val validation = validator.validate(extended, withTsa, listOf("Signature1", "Signature2"))
        assertThat(validation.signatures.map { it.status }).containsOnly(SignatureStatus.VALID_TEST)
        assertThat(validation.signatures.map { it.level }).containsOnly(SignatureLevel.PAdES_BASELINE_T.name)
        assertThat(validation.documentTimestamps).isEqualTo(1)
        // Nothing was signed again: the two signed revisions are the extended file's prefix, and it holds two signatures.
        assertThat(isPrefix(signedTwice, extended)).isTrue()
        assertThat(validation.signatures).hasSize(2)
        assertThat(veraPdf.validate(extended).compliant).isTrue()
    }

    @Test
    fun `B-B extends on to B-LT and B-LTA once revocation data exists, each step a new revision`() {
        // The test PKI keeps no CA key, so no CRL: this proof uses a CA that keeps its key. Times run in order, in the past:
        // signed, timestamped (T), revocation data issued (LT), archive timestamp (LTA), then validated now.
        val ca = RevocableCa(now.minus(Duration.ofDays(1)))
        val credential = KeyCredential(ca.signer("Nusrat Jahan"))
        val signedAt = now.minus(Duration.ofMinutes(10))
        val bb = dir.resolve("ca-b-b.pdf")
        signer.sign(record, bb, credential, SignatureDetails("Nusrat Jahan", "Signed as Chair", signedAt))
        val trusted = listOf(ValidationAnchor(ca.certificate, AnchorKind.TEST))
        val steps =
            listOf(
                SignatureLevel.PAdES_BASELINE_T to now.minus(Duration.ofMinutes(8)),
                SignatureLevel.PAdES_BASELINE_LT to now.minus(Duration.ofMinutes(6)),
                SignatureLevel.PAdES_BASELINE_LTA to now.minus(Duration.ofMinutes(4)),
            )
        var previous = bb
        for ((level, at) in steps) {
            val next = dir.resolve("ca-$level.pdf")
            extend(previous, next, level, ca, at)
            assertThat(isPrefix(previous, next)).isTrue()
            val outcome = validator.validate(next, trusted, listOf("Signature1")).signatures.single()
            assertThat(outcome.status).isEqualTo(SignatureStatus.VALID_TEST)
            assertThat(outcome.level).isEqualTo(level.name)
            previous = next
        }
    }

    /**
     * DSS's own extension (research §3): a new revision with a document timestamp and, from LT on, a /DSS dictionary of
     * certificates and revocation data. [at] is the in-test TSA's time and the CRL's issue time.
     */
    private fun extend(
        source: Path,
        out: Path,
        level: SignatureLevel,
        ca: RevocableCa,
        at: Instant = Instant.now(),
    ) {
        val trusted = CommonTrustedCertificateSource()
        listOf(pki.root, pki.issuing, ca.certificate).forEach { trusted.addCertificate(CertificateToken(it)) }
        val verifier = Dss.offlineVerifier(trusted).apply { crlSource = ca.crlSource(at) }
        val service = PAdESService(verifier)
        service.setPdfObjFactory(Dss.fileBackedPdf())
        service.setTspSource(ca.tsa(at))
        val parameters = PAdESSignatureParameters().apply { signatureLevel = level }
        val extended = service.extendDocument(FileDocument(source.toFile()), parameters)
        extended.openStream().use { Files.copy(it, out) }
    }

    private fun statusOf(file: Path): SignatureStatus =
        validator.validate(file, anchors, listOf("Signature1")).outcome("Signature1")!!.status

    private fun details(
        role: String,
        name: String,
    ) = SignatureDetails(name, "Signed as $role", now)

    /** An incremental update over [source] that [change] makes; it returns the dictionaries to write. */
    private fun appendRevision(
        source: Path,
        out: Path,
        change: (org.apache.pdfbox.pdmodel.PDDocument) -> List<org.apache.pdfbox.cos.COSDictionary>,
    ) {
        Loader.loadPDF(source.toFile()).use { document ->
            val changed = change(document).toMutableSet()
            changed.add(document.documentCatalog.cosObject)
            changed.add(document.documentCatalog.pages.cosObject)
            // PDFBox writes the source's bytes, then the update.
            Files.newOutputStream(out).use { document.saveIncremental(it, changed) }
        }
        assertThat(isPrefix(source, out)).isTrue()
    }

    /** Where the first signature's /Contents hex digits are (between its two byte ranges). */
    private fun contentsRange(bytes: ByteArray): Pair<Int, Int> {
        val text = String(bytes, Charsets.ISO_8859_1)
        val match = Regex("""/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*]""").find(text)!!
        val firstEnd = match.groupValues[2].toInt()
        val secondStart = match.groupValues[3].toInt()
        // The hex string's '<' and '>' sit at the ends of the gap.
        return (firstEnd + 1) to (secondStart - 1)
    }

    private fun write(
        name: String,
        bytes: ByteArray,
    ): Path = dir.resolve(name).also { Files.write(it, bytes) }

    private fun sha256(bytes: ByteArray) =
        HexFormat.of().formatHex(
            java.security.MessageDigest
                .getInstance("SHA-256")
                .digest(bytes),
        )

    private companion object {
        const val HEADER_COMMENT_BYTE = 11
        const val RSASSA_PSS = "1.2.840.113549.1.1.10"
    }
}
