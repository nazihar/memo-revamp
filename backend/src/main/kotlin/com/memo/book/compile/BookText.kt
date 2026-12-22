package com.memo.book.compile

import org.apache.pdfbox.Loader
import org.apache.pdfbox.contentstream.operator.Operator
import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSBase
import org.apache.pdfbox.cos.COSDictionary
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSStream
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.text.PDFTextStripper
import tools.jackson.databind.json.JsonMapper
import java.io.BufferedReader
import java.io.Closeable
import java.io.OutputStream
import java.io.StringWriter
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.IdentityHashMap
import java.util.UUID

/**
 * A book's text for search (E03), one JSON line per page: `{"page":1,"text":"…"}`, UTF-8, pages from 1. One pass over the
 * saved book in file-backed memory; a page's text is cut at [MAX_PAGE_CHARS] characters. The book's [Deadline] is checked
 * after every page; [write]'s progress gets the pages written every 100 pages (the compile job counts them, design §3.2).
 *
 * A book page's text is its own content's, then the stamp's on a line of its own: [PageStamper] appends the stamp as the
 * page's last content stream, so the two are read apart. A paper's pages are the same content in every book of a run
 * (only the stamp differs), so a run reads each paper's text once ([paper]) and every book takes it from there
 * ([PaperTexts]) at the pages its entries give, reading only its generated pages and the stamps itself. The output is
 * the same either way (`BookTextReuseTest`).
 */
object BookText {
    const val MAX_PAGE_CHARS = 200_000

    private const val PROGRESS_STEP = 100

    /** The most one page's text may take to read (PR #409 security review M5). */
    val PAGE_TIME: Duration = Duration.ofSeconds(10)

    /** How often a page's read looks at its time: every this many operators. */
    private const val CHECK_EVERY = 1_024L

    private val JSON: JsonMapper = JsonMapper.builder().build()

    /** Writes the lines to [out], taking papers' pages from [papers] where it has them; returns the pages written. */
    fun write(
        book: Path,
        out: OutputStream,
        deadline: Deadline,
        progress: (Int) -> Unit = {},
        papers: PaperTexts = PaperTexts.NONE,
    ): Int =
        Loader.loadPDF(book.toFile(), Scratch.beside(book)).use { doc ->
            val stripper = BookStripper(out, deadline, progress, papers)
            stripper.writeText(doc, StringWriter())
            out.flush()
            stripper.written
        }

    /**
     * Writes a sanitised paper's text to [out], one JSON string a page in page order, read as [write] reads a book page's
     * own content: what [PaperTexts] gives back. Returns the pages written.
     */
    fun paper(
        paper: Path,
        out: OutputStream,
        deadline: Deadline,
    ): Int =
        Loader.loadPDF(paper.toFile(), Scratch.beside(paper)).use { doc ->
            val stripper = PaperStripper(doc, out, deadline)
            stripper.writeText(doc, StringWriter())
            stripper.finish()
            out.flush()
            doc.numberOfPages
        }

    /**
     * The text a [PDFTextStripper] writes for one page, trimmed and cut. The [deadline], and the page's own [PAGE_TIME],
     * are checked every [CHECK_EVERY] operators while the page is read, so one page whose content never ends stops the
     * read (PR #409 security review M5), not only the page after it.
     */
    private abstract class OnePageStripper(
        private val deadline: Deadline,
    ) : PDFTextStripper() {
        private val buffer = StringWriter()
        private var page: Deadline? = null
        private var operators = 0L

        protected fun strip(page: PDPage): String {
            buffer.buffer.setLength(0)
            val writer = output
            output = buffer
            this.page = Deadline(PAGE_TIME)
            try {
                super.processPage(page)
            } finally {
                output = writer
                this.page = null
            }
            return buffer.toString().trim().take(MAX_PAGE_CHARS)
        }

        override fun processOperator(
            operator: Operator,
            operands: List<COSBase>,
        ) {
            if (++operators % CHECK_EVERY == 0L) {
                deadline.check()
                page?.check()
            }
            super.processOperator(operator, operands)
        }
    }

    private class BookStripper(
        private val out: OutputStream,
        private val deadline: Deadline,
        private val progress: (Int) -> Unit,
        private val papers: PaperTexts,
    ) : OnePageStripper(deadline) {
        var written = 0
            private set

        override fun processPage(page: PDPage) {
            val number = written + 1
            val streams = streams(page)
            val content = papers.at(number) ?: if (streams.size > 1) withContents(page, streams.dropLast(1)) { strip(page) } else ""
            val stamp = if (streams.isEmpty()) "" else withContents(page, stampOf(streams)) { strip(page) }
            val text = listOf(content, stamp).filter { it.isNotEmpty() }.joinToString(lineSeparator).take(MAX_PAGE_CHARS)
            out.write(JSON.writeValueAsBytes(linkedMapOf("page" to number, "text" to text)))
            out.write('\n'.code)
            written = number
            deadline.check()
            if (written % PROGRESS_STEP == 0) progress(written)
        }

        /** The stamp's stream, after the save stream [PageStamper] put first, which the stamp's restore closes. */
        private fun stampOf(streams: List<COSStream>): List<COSStream> =
            if (streams.size > 1) listOf(streams.first(), streams.last()) else streams
    }

    /** One JSON string a page of a paper; a page without content (which the stripper skips) is an empty string. */
    private class PaperStripper(
        doc: PDDocument,
        private val out: OutputStream,
        private val deadline: Deadline,
    ) : OnePageStripper(deadline) {
        private val index = IdentityHashMap<COSDictionary, Int>().apply { doc.pages.forEachIndexed { i, p -> put(p.cosObject, i) } }
        private val total = doc.numberOfPages
        private var next = 0

        override fun processPage(page: PDPage) {
            blanksUntil(checkNotNull(index[page.cosObject]) { "a page outside the paper" })
            line(strip(page))
            deadline.check()
        }

        fun finish() = blanksUntil(total)

        private fun blanksUntil(page: Int) {
            while (next < page) line("")
        }

        private fun line(text: String) {
            out.write(JSON.writeValueAsBytes(text))
            out.write('\n'.code)
            next++
        }
    }

    /** The page's content streams, in order. */
    private fun streams(page: PDPage): List<COSStream> =
        when (val contents = page.cosObject.getDictionaryObject(COSName.CONTENTS)) {
            is COSStream -> listOf(contents)
            is COSArray -> (0 until contents.size()).mapNotNull { contents.getObject(it) as? COSStream }
            else -> emptyList()
        }

    /** Runs [block] with [page] drawing only [streams], then puts its contents back (the book is read, never saved). */
    private fun <T> withContents(
        page: PDPage,
        streams: List<COSStream>,
        block: () -> T,
    ): T {
        val dictionary = page.cosObject
        val original: COSBase? = dictionary.getItem(COSName.CONTENTS)
        dictionary.setItem(COSName.CONTENTS, COSArray(streams))
        try {
            return block()
        } finally {
            dictionary.setItem(COSName.CONTENTS, original)
        }
    }
}

/**
 * The papers' texts a run has read once ([BookText.paper], a file per paper version), placed at their pages in one book
 * by its entries: [at] answers the text of a book page that is a paper's page, or null to read the page itself. Pages
 * are asked in order, so each paper's file is read once, front to back.
 */
class PaperTexts(
    entries: List<BookEntry>,
    private val files: Map<UUID, Path>,
) : Closeable {
    private val papers =
        entries
            .filter { it.kind == BookEntryKind.PAPER && it.fileVersionId in files }
            .sortedBy { it.firstPage }
    private var current = -1
    private var reader: BufferedReader? = null

    fun at(page: Int): String? {
        val position = papers.indexOfFirst { page >= it.firstPage && page < it.firstPage + it.pages }
        if (position < 0) return null
        if (position != current) open(position)
        val line = checkNotNull(reader?.readLine()) { "a paper's text is shorter than the paper" }
        return JSON.readValue(line, String::class.java)
    }

    private fun open(position: Int) {
        reader?.close()
        reader = Files.newBufferedReader(checkNotNull(files[papers[position].fileVersionId]))
        current = position
    }

    override fun close() {
        reader?.close()
        reader = null
    }

    companion object {
        /** No paper's text read beforehand: every page is read from the book. */
        val NONE = PaperTexts(emptyList(), emptyMap())

        private val JSON: JsonMapper = JsonMapper.builder().build()
    }
}
