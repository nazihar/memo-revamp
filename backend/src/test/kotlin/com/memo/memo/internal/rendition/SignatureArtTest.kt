package com.memo.memo.internal.rendition

import com.memo.memo.RecordPdfPart
import com.memo.memo.RecordSignature
import com.memo.testsupport.FakeRenditionServices
import com.memo.testsupport.SignaturePngs
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.within
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.time.Instant

/** Where signatures go and how they are drawn (ADR-0084): places follow their text, blocks stay on the page, still PDF/A. */
class SignatureArtTest {
    private val renderer = PdfBoxPageRenderer()
    private val validator = VeraPdfValidator(Duration.ofSeconds(60))
    private val dir: Path = Files.createTempDirectory("signature-test")

    @AfterEach
    fun removeFiles() {
        dir.toFile().deleteRecursively()
    }

    private fun pdf(vararg lines: String): ByteArray =
        ByteArrayOutputStream()
            .also { renderer.render(PageDocument("Header", "Footer", lines.map { Block.Paragraph(it) }), it) }
            .toByteArray()

    private fun text(vararg lines: String): DocumentText = Loader.loadPDF(pdf(*lines)).use(DocumentText::of)

    /** A page with marks as a template leaves them, 2 points high, at a height from the bottom. */
    private fun marks(vararg at: Pair<Float, String>): DocumentText =
        PDDocument().use { doc ->
            val page = PDPage().also(doc::addPage)
            PDPageContentStream(doc, page).use { c ->
                at.forEach { (y, name) ->
                    c.beginText()
                    c.setFont(PDType1Font(Standard14Fonts.FontName.HELVETICA), 2f)
                    c.newLineAtOffset(60f, y)
                    c.showText(RecordPdfPart.mark(name))
                    c.endText()
                }
            }
            DocumentText.of(doc)
        }

    private fun signature(
        name: String = "Farida Rahman",
        picture: ByteArray? = SignaturePngs.drawn(),
        note: String? = null,
        actingFor: String? = null,
    ) = RecordSignature(picture, name, "Chief Risk Officer", actingFor, Instant.parse("2026-12-23T04:42:00Z"), note)

    @Test
    fun `a place follows its line of text when text is added above it`() {
        val before = text("The branch asks for a term loan.", "Recommended by the credit department.", "Closing line")
        val line = before.lines.first { it.text.startsWith("Recommended") }
        val anchor = checkNotNull(before.anchor(Spot(line.page, line.x + 200f, line.top + 4f)))
        assertThat(anchor.text).startsWith("Recommended")

        val after =
            text("A new first paragraph.", "And another.", "The branch asks for a term loan.", "Recommended by the credit department.")
        val moved = after.lines.first { it.text.startsWith("Recommended") }
        val spot = checkNotNull(after.locate(anchor, 0))
        assertThat(moved.top).isGreaterThan(line.top)
        assertThat(spot.y).isCloseTo(moved.top + 4f, within(0.5f))
        assertThat(spot.x).isCloseTo(moved.x + 200f, within(0.5f))
        // Reworded, it is still found; gone, it is not guessed.
        assertThat(text("Intro", "Recommended by the new credit department.").locate(anchor, 0)).isNotNull()
        assertThat(text("Nothing of the sort is here at all").locate(anchor, 0)).isNull()
    }

    @Test
    fun `a template's mark is found where it is, by its whole name`() {
        val marked = marks(700f to "12", 600f to "1")
        val one = checkNotNull(marked.mark("1"))
        val twelve = checkNotNull(marked.mark("12"))
        assertThat(one.y).isGreaterThan(twelve.y)
        assertThat(marked.mark("2")).isNull()
        assertThat(marked.mark("chair")).isNull()
        assertThat(one.x).isCloseTo(60f, within(0.5f))
        assertThat(text("Typed", RecordPdfPart.mark("chair")).mark("chair")).describedAs("typed in the document's own letters").isNull()
    }

    @Test
    fun `a block near an edge is moved inside the page`() {
        val size = PageSize(595f, 842f)
        val spot = SignatureArt.inside(Spot(0, 590f, 840f), size)
        assertThat(spot.x + SignatureArt.WIDTH).isLessThanOrEqualTo(size.width)
        assertThat(spot.y + SignatureArt.HEIGHT).isLessThanOrEqualTo(size.height)
        assertThat(SignatureArt.inside(Spot(0, -5f, -5f), size).let { it.x to it.y }).isEqualTo(0f to 0f)
    }

    @Test
    fun `pictures, printed names, notes and a crowded page stay valid PDF-A`() {
        val file = dir.resolve("doc.pdf").also { Files.write(it, FakeRenditionServices.pdfa(pdf("The document"), "doc")) }
        val placed =
            listOf(
                PlacedSignature(Spot(0, 60f, 200f), signature()),
                PlacedSignature(Spot(0, 300f, 200f), signature("Omar Siddique", picture = null, actingFor = "the Head of Credit")),
                PlacedSignature(Spot(0, 60f, 400f), signature("Nasrin Akter", picture = null, note = RecordSigning.EARLIER)),
            )
        val page = RecordSigning.signaturesPage("H", "F", "Signatures for CR/2026/0142", (1..23).map { signature("Approver Number$it") })
        val fallback = PageDocument("H", "F", listOf(Block.Paragraph("Not shown")))
        val out = dir.resolve("record.pdf")
        val metadata = RecordMetadata("Record", "CR/2026/0142", "Test", "memo", "memo", Instant.parse("2026-12-23T04:42:00Z"))
        val made =
            RecordAssembler(renderer, validator).assemble(
                listOf(RecordPart.Pdf("Document", "D-", file, fallback, placed), RecordPart.Generated("Signatures", "S-", page)),
                metadata,
                out,
            )
        assertThat(made.parts[0].mode).isEqualTo(PartMode.NORMALISED)
        assertThat(made.parts[1].pages).describedAs("two to a row, over the page").isGreaterThan(1)
        assertThat(validator.validate(out).compliant).isTrue()
        Loader.loadPDF(out.toFile()).use { doc ->
            val first = pageText(doc, 1)
            assertThat(first).contains("The document", "Farida Rahman", "Chief Risk Officer")
            assertThat(first).contains("Acting for the Head of Credit", "Approved an earlier version")
            assertThat(first).contains("23 Dec 2026")
            val rest = (2..doc.numberOfPages).joinToString("\n") { pageText(doc, it) }
            assertThat((1..23).filter { "Approver Number$it" !in rest }).isEmpty()
        }
    }

    private fun pageText(
        doc: PDDocument,
        page: Int,
    ) = PDFTextStripper()
        .apply {
            startPage = page
            endPage = page
        }.getText(doc)
}
