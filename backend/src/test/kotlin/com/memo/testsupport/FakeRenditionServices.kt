package com.memo.testsupport

import com.memo.files.FileType
import com.memo.files.RenditionConverter
import com.memo.files.RenditionInput
import com.memo.files.RenditionOutcome
import com.memo.files.TextExtractor
import com.memo.memo.RecordPdfPart
import com.memo.memo.internal.rendition.Block
import com.memo.memo.internal.rendition.DocumentText
import com.memo.memo.internal.rendition.PageDocument
import com.memo.memo.internal.rendition.PageFonts
import com.memo.memo.internal.rendition.PdfBoxPageRenderer
import com.memo.memo.internal.rendition.PdfaMetadata
import com.memo.memo.internal.rendition.RecordMetadata
import com.memo.templating.internal.PoiDocxCopies
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.springframework.context.annotation.Primary
import org.springframework.stereotype.Component
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/**
 * Stand-ins for the document server's conversion and the text extractor (ADR-0045), scripted by the file name so that
 * whichever scheduler thread runs a rendition gets the same answer: `final-…` fails for good, `retry-once-…` fails once
 * then works, `always-retry-…` keeps failing; anything else becomes a one-page PDF and a line of text. In every test
 * context, because the scheduler of any context may run a rendition task scheduled by another (they share the database).
 * While a test sets [documentServer], the files it names are converted by that converter instead (the real ONLYOFFICE
 * client against a [CachingDocumentServer]).
 */
@Component
@Primary
class FakeRenditionServices :
    RenditionConverter,
    TextExtractor {
    private val calls = ConcurrentHashMap<String, AtomicInteger>()

    override val pdfTypes = setOf(FileType.DOCX, FileType.XLSX, FileType.TEXT)
    override val textTypes = setOf(FileType.DOCX, FileType.XLSX, FileType.TEXT, FileType.PDF)

    override fun toPdf(
        input: RenditionInput,
        key: String,
        out: OutputStream,
    ): RenditionOutcome =
        routed(input)?.toPdf(input, key, out)
            ?: scripted(input, "pdf") { out.write(if (input.name.startsWith(MINUTES_COPY)) textPdf(input) else PDF) }

    /** The converter a test routes [input] to ([documentServer]), if any. */
    private fun routed(input: RenditionInput): RenditionConverter? =
        documentServer?.takeIf { route -> route.names.any { input.name.startsWith(it) } }?.converter

    /**
     * A reader's copy of the minutes (E06 T6) as a PDF whose text layer holds every paragraph of the document, as the document
     * server's conversion would: the leak suites look for canaries in it.
     */
    private fun textPdf(input: RenditionInput): ByteArray = input.open().use { textPdf(it.readAllBytes(), input.name) }

    /** The final record's conversion (ADR-0053): a one-page PDF/A-2u naming the file, scripted like [toPdf]. */
    override fun toPdfA(
        input: RenditionInput,
        key: String,
        out: OutputStream,
    ): RenditionOutcome =
        routed(input)?.toPdfA(input, key, out) ?: scripted(input, "pdfa") {
            // The minutes' record and approved copies (E06 T7): the document's text in the PDF/A, for the leak suites.
            out.write(if (input.name.startsWith(MINUTES_RECORD)) pdfa(textPdf(input), input.name) else pdfa(input.name))
        }

    override fun text(
        input: RenditionInput,
        maxChars: Long,
        out: OutputStream,
    ): RenditionOutcome = scripted(input, "text") { out.write(textOf(input.name).toByteArray()) }

    /** One line, or for `large-…` about 1 MB of numbered lines that name the file in every 500th (performance budget). */
    private fun textOf(name: String): String =
        if (name.startsWith("large-")) {
            (1..LARGE_LINES).joinToString("\n") { i ->
                if (i % 500 == 0) "Line $i of $name" else "Line $i: the branch budget, the timeline and the risks."
            }
        } else {
            "Text of $name"
        }

    fun calls(
        name: String,
        kind: String,
    ): Int = calls["$name/$kind"]?.get() ?: 0

    private fun scripted(
        input: RenditionInput,
        kind: String,
        write: () -> Unit,
    ): RenditionOutcome {
        val call = calls.computeIfAbsent("${input.name}/$kind") { AtomicInteger() }.incrementAndGet()
        // Read the whole input, as a real service would: proves the original decrypts.
        input.open().use { it.readAllBytes() }
        return when {
            input.name.startsWith("final-") -> RenditionOutcome.Final("SIZE")
            input.name.startsWith(MINUTES_RECORD) && minutesRecordDown -> RenditionOutcome.Retry("UNREACHABLE")
            input.name.startsWith("always-retry-") -> RenditionOutcome.Retry("UNREACHABLE")
            input.name.startsWith("retry-once-") && call == 1 -> RenditionOutcome.Retry("UNREACHABLE")
            else -> RenditionOutcome.Written().also { write() }
        }
    }

    /** Where the conversions of files whose names start with one of [names] go while a test sets [documentServer]. */
    class Route(
        val names: Set<String>,
        val converter: RenditionConverter,
    )

    companion object {
        private const val LARGE_LINES = 18_000

        /** The name the minutes' copy job gives its document (`MinutesCopies`). */
        const val MINUTES_COPY = "minutes-copy"

        /** The name the minutes' record job gives its document (`MinutesRecordMaker`): the record and approved copies. */
        const val MINUTES_RECORD = "minutes-record"

        /** While true, the record's document cannot be converted now (a test of the record job's retries). */
        @Volatile var minutesRecordDown: Boolean = false

        @Volatile var documentServer: Route? = null

        /** What this fake writes for a .docx, as [CachingDocumentServer] converts it: [textPdf], as PDF/A for `pdfa`. */
        fun converted(
            docx: ByteArray,
            outputType: String,
            name: String,
        ): ByteArray = textPdf(docx, name).let { if (outputType == "pdfa") pdfa(it, name) else it }

        /** A PDF whose text layer holds every paragraph of [docx]. */
        fun textPdf(
            docx: ByteArray,
            name: String,
        ): ByteArray {
            val text = PoiDocxCopies().text(docx.inputStream())
            val blocks = text.lines().filter { it.isNotBlank() }.map { Block.Paragraph(it) }
            val pdf =
                ByteArrayOutputStream()
                    .also {
                        PdfBoxPageRenderer().render(
                            PageDocument(name, "Converted", blocks),
                            it,
                        )
                    }.toByteArray()
            return if (RecordPdfPart.MARK_START in text) marked(pdf) else pdf
        }

        /** [pdf] with each signature mark in a template's 2-point letters as well: the text above is all one size. */
        private fun marked(pdf: ByteArray): ByteArray =
            Loader.loadPDF(pdf).use { doc ->
                val font = PageFonts(doc, regularOnly = true).regular
                DocumentText.of(doc).lines.filter { RecordPdfPart.MARK_START in it.text }.forEach { line ->
                    val page = doc.getPage(line.page)
                    PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true, true).use { c ->
                        c.beginText()
                        c.setFont(font, 2f)
                        c.newLineAtOffset(line.x, page.cropBox.height - line.top - 14f)
                        c.showText(line.text)
                        c.endText()
                    }
                }
                ByteArrayOutputStream().also { doc.save(it) }.toByteArray()
            }

        /** "Converted <name>" on one page, with the PDF/A metadata, so the record's text check and veraPDF see a real part. */
        fun pdfa(name: String): ByteArray {
            val raw = ByteArrayOutputStream()
            PdfBoxPageRenderer().render(PageDocument(name, "Converted", listOf(Block.Paragraph("Converted $name"))), raw)
            return pdfa(raw.toByteArray(), name)
        }

        /** [pdf] with the PDF/A metadata. */
        fun pdfa(
            pdf: ByteArray,
            name: String,
        ): ByteArray =
            Loader.loadPDF(pdf).use { doc ->
                PdfaMetadata.apply(
                    doc,
                    RecordMetadata(name, name, "Converted $name", "test", "test", Instant.parse("2026-01-01T00:00:00Z")),
                )
                ByteArrayOutputStream().also { doc.save(it) }.toByteArray()
            }

        val PDF: ByteArray =
            PDDocument().use { document ->
                document.addPage(PDPage())
                ByteArrayOutputStream().also { document.save(it) }.toByteArray()
            }
    }
}
