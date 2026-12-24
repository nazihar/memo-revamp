package com.memo.memo.internal.rendition

import com.memo.memo.RecordPdfPart
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.text.PDFTextStripper
import org.apache.pdfbox.text.TextPosition
import kotlin.math.abs

/** A point on a page, in points from the page's top left corner as it is read. */
data class Spot(
    /** 0 first. */
    val page: Int,
    val x: Float,
    val y: Float,
)

/** A page's size in points, as it is read. */
data class PageSize(
    val width: Float,
    val height: Float,
)

/**
 * One line of text as it is drawn: where it starts, the top of its letters, and where a template left a place's mark in it
 * (the character it starts at, and its left edge).
 */
data class TextLine(
    val page: Int,
    val text: String,
    val x: Float,
    val top: Float,
    val marks: Map<Int, Float> = emptyMap(),
)

/** A place tied to a line of text (ADR-0084): which line, which of those that read the same, and how far from its start. */
data class TextAnchor(
    val text: String,
    /** 0 for the first line with this text. */
    val number: Int,
    val dx: Float,
    val dy: Float,
)

/**
 * The text of a PDF with where it is drawn (ADR-0084), for finding where to put a signature: a hidden mark that a template
 * left (`[[sign:1]]`), or the line of text a place was put next to, which moves when the document is edited. Read from the
 * PDF the converter made, never from the .docx, whose pages exist only once it is laid out.
 */
class DocumentText(
    val pages: List<PageSize>,
    val lines: List<TextLine>,
) {
    /** Where a template left the mark [name]: only in the tiny letters it writes, so typing one in the document gives no place. */
    fun mark(name: String): Spot? {
        val token = RecordPdfPart.mark(name)
        return lines.firstNotNullOfOrNull { line ->
            line.marks.entries
                .firstOrNull { line.text.startsWith(token, it.key) }
                ?.let { Spot(line.page, it.value, line.top) }
        }
    }

    /** The line [spot] belongs to: the last one above it on its page, else the first one below; null on a page without text. */
    fun anchor(spot: Spot): TextAnchor? {
        val near = lines.filter { it.page == spot.page && usable(it) }
        val line = near.filter { it.top <= spot.y }.maxByOrNull { it.top } ?: near.minByOrNull { it.top } ?: return null
        val same = lines.filter { it.text == line.text }
        return TextAnchor(line.text.take(MAX_ANCHOR), same.indexOf(line), spot.x - line.x, spot.y - line.top)
    }

    /**
     * Where [anchor]'s place is in this text: next to the same line, or, when the line was reworded or wraps elsewhere, to
     * the most alike one near [page]. Null when nothing alike is left: the place is gone with its text.
     */
    fun locate(
        anchor: TextAnchor,
        page: Int,
    ): Spot? {
        val same = lines.filter { it.text.take(MAX_ANCHOR) == anchor.text }
        val line = same.getOrNull(anchor.number) ?: same.lastOrNull() ?: alike(anchor.text, page) ?: return null
        return Spot(line.page, line.x + anchor.dx, line.top + anchor.dy)
    }

    private fun alike(
        text: String,
        page: Int,
    ): TextLine? {
        val wanted = words(text)
        if (wanted.size < MIN_WORDS) return null
        return lines
            .filter { usable(it) && abs(it.page - page) <= 1 }
            .map { it to likeness(wanted, words(it.text)) }
            .filter { it.second >= ALIKE }
            .maxByOrNull { it.second }
            ?.first
    }

    private fun usable(line: TextLine) = line.text.isNotBlank() && RecordPdfPart.MARK_START !in line.text

    private fun words(text: String): Set<String> =
        text
            .lowercase()
            .split(' ')
            .filter { it.isNotBlank() }
            .toSet()

    private fun likeness(
        a: Set<String>,
        b: Set<String>,
    ): Float = if (b.isEmpty()) 0f else a.intersect(b).size.toFloat() / a.union(b).size

    companion object {
        const val MAX_ANCHOR = 200
        private const val ALIKE = 0.5f
        private const val MIN_WORDS = 3

        fun of(pdf: PDDocument): DocumentText {
            val pages =
                pdf.pages.map { page ->
                    val box = page.cropBox
                    if (page.rotation % HALF_TURN == 0) PageSize(box.width, box.height) else PageSize(box.height, box.width)
                }
            val lines = Lines().also { it.getText(pdf) }.lines
            return DocumentText(pages, lines)
        }

        private const val HALF_TURN = 180

        /** The largest letters of a mark, in points: a template writes them in 2. */
        private const val TINY = 3f
    }

    /** Collects the stripper's lines with their positions instead of its text. */
    private class Lines : PDFTextStripper() {
        val lines = mutableListOf<TextLine>()
        private val text = StringBuilder()

        /** Where each tiny character starts. */
        private val tiny = mutableMapOf<Int, Float>()
        private var x = 0f
        private var top = 0f

        init {
            sortByPosition = true
        }

        override fun writeString(
            string: String,
            positions: List<TextPosition>,
        ) {
            if (positions.isEmpty()) return
            if (text.isEmpty()) {
                x = positions.first().xDirAdj
                top = positions.minOf { it.yDirAdj - it.heightDir }
            }
            positions.forEach { position ->
                if (position.fontSizeInPt <= TINY) tiny[text.length] = position.xDirAdj
                text.append(position.unicode.orEmpty())
            }
        }

        override fun writeWordSeparator() {
            if (text.isEmpty()) return
            text.append(' ')
        }

        override fun writeLineSeparator() = flush()

        override fun writePageEnd() = flush()

        private fun flush() {
            val marks = tiny.filterKeys { text.startsWith(RecordPdfPart.MARK_START, it) }
            if (text.isNotBlank()) lines += TextLine(currentPageNo - 1, text.toString().trimEnd(), x, top, marks)
            text.setLength(0)
            tiny.clear()
        }
    }
}
