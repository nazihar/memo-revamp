package com.memo.book.compile

import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDFont
import org.apache.pdfbox.pdmodel.font.PDType0Font
import org.apache.pdfbox.util.Matrix

/**
 * Stamps "{label} · Page n of N" at the foot of every page of a book (design §3.2), centred on the visible area (the crop
 * box) and upright as the page is shown (its rotation), over a white box so a paper's own footer cannot blur it. The
 * existing content keeps its graphics state (it is wrapped in save and restore). The font is Noto Sans, embedded once
 * as a subset; characters it lacks become "?".
 */
internal class PageStamper(
    book: PDDocument,
    label: String,
) {
    private val font: PDType0Font =
        PageStamper::class.java.getResourceAsStream(FONT).use { stream ->
            PDType0Font.load(book, checkNotNull(stream) { "font $FONT missing" }, true)
        }
    private val label = printable(font, label)
    private val document = book

    fun stamp(
        page: PDPage,
        number: Int,
        pages: Int,
    ) {
        val text = BookWords.page(label, number, pages)
        val width = font.getStringWidth(text) / EM * SIZE
        PDPageContentStream(document, page, PDPageContentStream.AppendMode.APPEND, true, true).use { cs ->
            cs.transform(foot(page))
            cs.setNonStrokingColor(1f, 1f, 1f)
            cs.addRect(-width / 2 - PAD, BASELINE - PAD, width + 2 * PAD, SIZE + 2 * PAD)
            cs.fill()
            cs.setNonStrokingColor(GREY, GREY, GREY)
            cs.beginText()
            cs.setFont(font, SIZE)
            cs.newLineAtOffset(-width / 2, BASELINE)
            cs.showText(text)
            cs.endText()
        }
    }

    /** User space to a frame whose origin is the middle of the page's visible bottom edge, x running left to right. */
    private fun foot(page: PDPage): Matrix {
        val box = page.cropBox
        val left = box.lowerLeftX
        val bottom = box.lowerLeftY
        val right = box.upperRightX
        val top = box.upperRightY
        return when (Math.floorMod(page.rotation, FULL_TURN)) {
            QUARTER -> Matrix(0f, 1f, -1f, 0f, right, (bottom + top) / 2)
            HALF -> Matrix(-1f, 0f, 0f, -1f, (left + right) / 2, top)
            THREE_QUARTERS -> Matrix(0f, -1f, 1f, 0f, left, (bottom + top) / 2)
            else -> Matrix(1f, 0f, 0f, 1f, (left + right) / 2, bottom)
        }
    }

    private companion object {
        const val FONT = "/fonts/noto-sans/NotoSans-Regular.ttf"
        const val SIZE = 8f
        const val EM = 1000f
        const val BASELINE = 12f
        const val PAD = 3f
        const val GREY = 0.25f
        const val FULL_TURN = 360
        const val QUARTER = 90
        const val HALF = 180
        const val THREE_QUARTERS = 270
    }
}

/** [text] without control characters, each character [font] cannot draw as "?" (E01 design §3.2, E02 §3.2). */
internal fun printable(
    font: PDFont,
    text: String,
): String =
    text
        .filterNot { Character.isISOControl(it) }
        .codePoints()
        .toArray()
        .joinToString("") { cp ->
            val char = String(Character.toChars(cp))
            if (runCatching { font.encode(char) }.isSuccess) char else "?"
        }

/** Whether [font] can draw every character of [text]. */
internal fun drawable(
    font: PDFont,
    text: String,
): Boolean = text.codePoints().allMatch { cp -> runCatching { font.encode(String(Character.toChars(cp))) }.isSuccess }

/** What [font] can draw of [text], without control characters, trimmed: the rest is left out, never drawn as "?". */
internal fun drawablePart(
    font: PDFont,
    text: String,
): String =
    text
        .filterNot { Character.isISOControl(it) }
        .codePoints()
        .toArray()
        .map { String(Character.toChars(it)) }
        .filter { drawable(font, it) }
        .joinToString("")
        .trim()

/**
 * The name a copy's mark prints (E10 C11, the owner's answer to Q1 (a), 2026-12-22): the person's [name] when [font] draws
 * all of it (a name in Latin script); else their [signInName] (the sign-in email's local part); never a "?". What the
 * font cannot draw of the sign-in name too is left out, and an empty result leaves the name off the page: the copy's code
 * still identifies the copy. A name in Arabic or Bengali script is drawn as itself once the fonts come (Q1 (b), later).
 */
internal fun markName(
    font: PDFont,
    name: String,
    signInName: String?,
): String {
    val clean = name.filterNot { Character.isISOControl(it) }.trim()
    // An empty name (or one of controls only) falls back too (the close review's N5).
    if (clean.isNotEmpty() && drawable(font, clean)) return clean
    return drawablePart(font, signInName.orEmpty())
}
