package com.memo.memo.internal.rendition

import com.memo.testsupport.anyString
import io.kotest.property.Arb
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream

class PageRendererProperties {
    private val renderer = PdfBoxPageRenderer()

    @Test
    fun `any text renders without error, and the words the font has come back`() =
        runBlocking<Unit> {
            checkAll(40, Arb.anyString(0..600)) { text -> rendersAndComesBack(text) }
        }

    /** The stripper gives a ligature back as its letters (the nightly's 1,000 tries met one between two words). */
    @Test
    fun `the words beside a ligature come back`() {
        rendersAndComesBack("0ﬂD")
    }

    /** A line break in the header (a memo subject) is drawn as a space; the font has no glyph for U+000A (CI, 2026-11-18). */
    @Test
    fun `a line break in the header renders`() {
        rendersAndComesBack("Annual\nbudget review")
    }

    private fun rendersAndComesBack(text: String) {
        val out = ByteArrayOutputStream()
        val result = renderer.render(PageDocument(text.take(80), "Final record v1", listOf(Block.Paragraph(text))), out)
        assertThat(result.pages).isPositive()
        Loader.loadPDF(out.toByteArray()).use { doc ->
            val extracted = plain(PDFTextStripper().getText(doc))
            // A character outside ASCII may be missing from the font, or come back as other letters (the stripper gives
            // "ﬂ" back as "fl"), so each ASCII run between such characters must come back whole, in order.
            var from = 0
            for (run in text.split(Regex("""[^\x00-\x7F]+""")).map(::plain).filter { it.isNotEmpty() }) {
                val at = extracted.indexOf(run, from)
                assertThat(at).describedAs("%s comes back after position %d of %s", run, from, extracted).isNotNegative()
                from = at + run.length
            }
        }
    }

    /** The letters and digits of [text]: the layout adds and drops spaces and punctuation. */
    private fun plain(text: String): String = text.filter { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' }
}
