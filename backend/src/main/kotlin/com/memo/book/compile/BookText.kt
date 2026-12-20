package com.memo.book.compile

import org.apache.pdfbox.Loader
import org.apache.pdfbox.io.IOUtils
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.text.PDFTextStripper
import tools.jackson.databind.json.JsonMapper
import java.io.OutputStream
import java.io.StringWriter
import java.nio.file.Path

/**
 * A book's text for search (E03), one JSON line per page: `{"page":1,"text":"…"}`, UTF-8, pages from 1. One pass over the
 * saved book in file-backed memory; a page's text is cut at [MAX_PAGE_CHARS] characters. The book's [Deadline] is checked
 * after every page.
 */
object BookText {
    const val MAX_PAGE_CHARS = 200_000

    private val JSON: JsonMapper = JsonMapper.builder().build()

    /** Writes the lines to [out]; returns the pages written. */
    fun write(
        book: Path,
        out: OutputStream,
        deadline: Deadline,
    ): Int =
        Loader.loadPDF(book.toFile(), IOUtils.createTempFileOnlyStreamCache()).use { doc ->
            val stripper = PageStripper(out, deadline)
            stripper.writeText(doc, stripper.buffer)
            out.flush()
            stripper.written
        }

    private class PageStripper(
        private val out: OutputStream,
        private val deadline: Deadline,
    ) : PDFTextStripper() {
        val buffer = StringWriter()
        var written = 0
            private set

        override fun startPage(page: PDPage) {
            buffer.buffer.setLength(0)
            super.startPage(page)
        }

        override fun endPage(page: PDPage) {
            super.endPage(page)
            written++
            val text = buffer.toString().trim().take(MAX_PAGE_CHARS)
            out.write(JSON.writeValueAsBytes(linkedMapOf("page" to written, "text" to text)))
            out.write('\n'.code)
            buffer.buffer.setLength(0)
            deadline.check()
        }
    }
}
