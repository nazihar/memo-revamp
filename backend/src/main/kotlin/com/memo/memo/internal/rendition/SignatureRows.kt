package com.memo.memo.internal.rendition

import com.memo.memo.RecordSignature
import com.memo.memo.ReportAnswer
import com.memo.memo.internal.rendition.PdfBoxPageRenderer.Companion.MARGIN

/** The rows of signatures and of members' answers on generated pages (ADR-0084). */
internal class SignatureRows(
    private val fonts: PageFonts,
    private val breaker: LineBreaker,
    private val width: Float,
) {
    val height = ANSWER_HEIGHT

    val header: Row =
        Row(HEADER_HEIGHT) { canvas, top ->
            COLUMNS.zip(HEADINGS).forEach { (at, heading) -> text(canvas, heading, at, top, MAX_SHARE, bold = true) }
            canvas.line(MARGIN, top - HEADER_HEIGHT, MARGIN + width, top - HEADER_HEIGHT)
        }

    fun of(answer: ReportAnswer): Row =
        Row(ANSWER_HEIGHT) { canvas, top ->
            text(canvas, answer.name, MEMBER, top, ANSWER - MEMBER, bold = true)
            answer.role?.let { text(canvas, it, MEMBER, top - LINE, ANSWER - MEMBER) }
            text(canvas, answer.answer, ANSWER, top, DATE - ANSWER)
            text(canvas, RecordPages.time(answer.at), DATE, top, SIGNATURE - DATE)
            val x = MARGIN + width * SIGNATURE
            val picture = answer.picture
            if (picture != null) {
                canvas.picture(picture, x, top - ANSWER_HEIGHT + PAD, width * (1 - SIGNATURE) - PAD, ANSWER_HEIGHT - 2 * PAD)
            } else {
                text(canvas, answer.printed, SIGNATURE, top, 1 - SIGNATURE, italic = true)
            }
            canvas.line(MARGIN, top - ANSWER_HEIGHT, MARGIN + width, top - ANSWER_HEIGHT)
        }

    /** [value] on at most two lines from the column at [column], within its [share] of the width. */
    @Suppress("LongParameterList")
    private fun text(
        canvas: Canvas,
        value: String,
        column: Float,
        top: Float,
        share: Float,
        bold: Boolean = false,
        italic: Boolean = false,
    ) {
        val lines = breaker.lines(listOf(Run(value, bold, italic)), SIZE, width * share - PAD).take(MAX_LINES)
        lines.forEachIndexed { i, line ->
            var x = MARGIN + width * column
            line.forEach { piece ->
                canvas.text(x, top - PAD - SIZE - i * LINE, piece.font, SIZE, piece.text, ink = italic)
                x += breaker.measure(piece, SIZE)
            }
        }
    }

    companion object {
        private const val HEADER_HEIGHT = 20f
        private const val ANSWER_HEIGHT = 44f
        private const val PAD = 5f
        private const val SIZE = 8.5f
        private const val LINE = 11.5f
        private const val MAX_LINES = 2
        private const val MAX_SHARE = 0.25f
        private const val GRID_GAP = 18f
        private const val GRID_COLUMN = 240f
        private const val IN_ROW = 2

        /** Where each column starts, as a share of the width. */
        private const val MEMBER = 0f
        private const val ANSWER = 0.32f
        private const val DATE = 0.5f
        private const val SIGNATURE = 0.74f
        private val COLUMNS = listOf(MEMBER, ANSWER, DATE, SIGNATURE)
        private val HEADINGS = listOf("Member", "Answer", "Date", "Signature")

        /** [signatures] two to a row. */
        fun signatures(
            fonts: PageFonts,
            signatures: List<RecordSignature>,
        ): List<Row> =
            signatures.chunked(IN_ROW).map { pair ->
                Row(SignatureArt.HEIGHT + GRID_GAP) { canvas, top ->
                    pair.forEachIndexed { i, s -> SignatureArt.draw(canvas, fonts, MARGIN + i * GRID_COLUMN, top - GRID_GAP, s) }
                }
            }
    }
}
