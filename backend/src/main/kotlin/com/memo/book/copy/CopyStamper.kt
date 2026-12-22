package com.memo.book.copy

import com.memo.book.compile.Deadline
import com.memo.book.compile.Scratch
import com.memo.book.compile.drawablePart
import com.memo.book.compile.markName
import com.memo.book.compile.printable
import org.apache.pdfbox.Loader
import org.apache.pdfbox.cos.COSArray
import org.apache.pdfbox.cos.COSName
import org.apache.pdfbox.cos.COSStream
import org.apache.pdfbox.cos.COSString
import org.apache.pdfbox.pdfwriter.compress.CompressParameters
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDDocumentInformation
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.PDResources
import org.apache.pdfbox.pdmodel.common.PDStream
import org.apache.pdfbox.pdmodel.font.PDFont
import org.apache.pdfbox.pdmodel.font.PDType0Font
import org.apache.pdfbox.pdmodel.graphics.state.PDExtendedGraphicsState
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceStream
import org.apache.pdfbox.util.Matrix
import java.io.InputStream
import java.io.OutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Duration
import java.util.UUID
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sin

/** A stamped copy: its pages and its size on disk. */
data class StampedCopy(
    val pages: Int,
    val bytes: Long,
)

/**
 * Turns a book into one person's copy (E02 design §3.4, ADR-0078, research §2 option A′), in file-backed memory. Each
 * page's content streams become one Flate stream: the book's content unchanged inside `q … Q`, then the marks drawn as
 * text in Noto Sans (one subset per copy), upright as the page is shown. The marks are the header line at the head of
 * every page, the owner's name across the page at 15 % opacity, a change tag under the header on each changed line's
 * first page and the cover's "Changed since your previous version" line. No page, annotation, optional-content layer or
 * artifact tag is added, so a copy's pages, boxes, links, outline and text are its book's. The trailer `/ID` is the
 * SHA-256 of the copy's id (its UTF-8 string form); the document information keeps the book's label as the title and
 * nothing else. Saved with object streams. Throws `BookLimitExceeded` (`TIME_LIMIT`) after [limit] (on [ticker], nanoseconds).
 */
class CopyStamper(
    private val limit: Duration = DEFAULT_TIME,
    private val ticker: () -> Long = System::nanoTime,
) {
    fun stamp(
        book: Path,
        out: Path,
        copyId: UUID,
        marks: CopyMarks,
        changes: CopyChanges = CopyChanges.NONE,
    ): StampedCopy =
        Loader.loadPDF(book.toFile(), Scratch.beside(out)).use { doc ->
            val deadline = Deadline(limit, ticker)
            val pen = MarkPen(doc, marks, changes)
            doc.pages.forEachIndexed { index, page ->
                merge(doc, page, deadline) { cs -> pen.draw(cs, page, index + 1) }
                deadline.check()
            }
            doc.documentInformation = PDDocumentInformation().apply { title = marks.label }
            val id = COSString(MessageDigest.getInstance("SHA-256").digest(copyId.toString().toByteArray(Charsets.UTF_8)))
            doc.document.trailer.setItem(COSName.ID, COSArray(listOf(id, id)))
            doc.save(out.toFile(), CompressParameters.DEFAULT_COMPRESSION)
            StampedCopy(doc.numberOfPages, Files.size(out))
        }

    /** Replaces [page]'s content with one stream: `q`, its streams as they are, `Q`, then what [marks] draws. */
    private fun merge(
        doc: PDDocument,
        page: PDPage,
        deadline: Deadline,
        marks: (PDPageContentStream) -> Unit,
    ) {
        val pageDeadline = Deadline(PAGE_TIME, ticker)
        val resources = page.resources ?: PDResources().also { page.resources = it }
        val merged = PDStream(doc)
        val out = merged.createOutputStream(COSName.FLATE_DECODE)
        out.write(OPEN)
        page.contentStreams.forEach { stream ->
            stream.createInputStream().use { copy(it, out, deadline, pageDeadline) }
            out.write(NEWLINE)
        }
        out.write(CLOSE)
        // The stream writes the marks' operators to [out] (and closes it), naming the font and state in the page's resources.
        val holder = PDAppearanceStream(COSStream()).apply { this.resources = resources }
        PDPageContentStream(doc, holder, out).use(marks)
        page.setContents(merged)
    }

    /** Copies one content stream, looking at the copy's and the page's time at every chunk (a stream that never ends). */
    private fun copy(
        input: InputStream,
        out: OutputStream,
        deadline: Deadline,
        page: Deadline,
    ) {
        val chunk = ByteArray(CHUNK)
        while (true) {
            val read = input.read(chunk)
            if (read < 0) return
            out.write(chunk, 0, read)
            deadline.check()
            page.check()
        }
    }

    companion object {
        /** A copy's time limit (design §3.2, `TIME_LIMIT`). */
        val DEFAULT_TIME: Duration = Duration.ofMinutes(5)

        private val OPEN = "q\n".toByteArray(Charsets.US_ASCII)
        private val CLOSE = "Q\n".toByteArray(Charsets.US_ASCII)
        private const val NEWLINE = '\n'.code

        /** The most one page's content may take to copy (PR #409 security review M5). */
        val PAGE_TIME: Duration = Duration.ofSeconds(10)

        private const val CHUNK = 64 * 1024
    }
}

/**
 * The header a copy prints on every page (E02 §3.2; E10 C11 and the close review's N6): the name as [markName] prints it,
 * the meeting's label as far as [font] draws it, the revision, the date and the code; an empty name or label is left
 * out with its separator, and nothing prints as "?".
 */
internal fun markHeader(
    font: PDFont,
    marks: CopyMarks,
): String = printable(font, marks.copy(name = markName(font, marks.name, marks.signInName), label = drawablePart(font, marks.label)).header)

/**
 * Draws one copy's marks on a page, in a frame upright as the page is shown: x to the right and y up from the visible
 * area's lower left, whatever the page's rotation.
 */
private class MarkPen(
    doc: PDDocument,
    marks: CopyMarks,
    private val changes: CopyChanges,
) {
    private val regular = font(doc, REGULAR)
    private val bold by lazy { font(doc, BOLD) }
    private val name = markName(regular, marks.name, marks.signInName)
    private val header = markHeader(regular, marks)
    private val faint = PDExtendedGraphicsState().apply { nonStrokingAlphaConstant = NAME_ALPHA }

    fun draw(
        cs: PDPageContentStream,
        page: PDPage,
        number: Int,
    ) {
        val frame = Frame.of(page)
        cs.transform(frame.matrix)
        var top = frame.height - MARGIN_TOP
        top = lines(cs, frame, header, Ink(regular, HEADER_SIZE, GREY), top)
        changes.tags[number]?.let { top = lines(cs, frame, it.words, Ink(bold, TAG_SIZE, ACCENT), top - GAP) }
        if (number == 1) changes.coverLine?.let { lines(cs, frame, printable(bold, it), Ink(bold, TAG_SIZE, ACCENT), top - GAP) }
        if (name.isNotEmpty()) diagonal(cs, frame)
    }

    /**
     * [text] centred in lines under [top], made smaller to fit the width (down to [MIN_SIZE]), then wrapped; returns the
     * bottom of the last line.
     */
    private fun lines(
        cs: PDPageContentStream,
        frame: Frame,
        text: String,
        ink: Ink,
        top: Float,
    ): Float {
        val room = frame.width - 2 * MARGIN_SIDE
        val size = (ink.size * room / width(ink.font, text, 1f)).coerceIn(MIN_SIZE, ink.size)
        var y = top
        cs.setNonStrokingColor(ink.colour[0], ink.colour[1], ink.colour[2])
        wrap(ink.font, text, size, room).forEach { line ->
            y -= size
            cs.beginText()
            cs.setFont(ink.font, size)
            cs.newLineAtOffset((frame.width - width(ink.font, line, size)) / 2, y)
            cs.showText(line)
            cs.endText()
            y -= size * (LEADING - 1)
        }
        return y
    }

    /** The owner's name across the page, from lower left to upper right, at 15 % opacity. */
    private fun diagonal(
        cs: PDPageContentStream,
        frame: Frame,
    ) {
        val angle = atan2(frame.height, frame.width)
        val size = (NAME_SPAN * hypot(frame.width, frame.height) / width(regular, name, 1f)).coerceIn(NAME_MIN, NAME_MAX)
        val x = -width(regular, name, size) / 2
        val y = -size * CAP_SHARE
        val c = cos(angle)
        val s = sin(angle)
        cs.saveGraphicsState()
        cs.setGraphicsStateParameters(faint)
        cs.setNonStrokingColor(0f, 0f, 0f)
        cs.beginText()
        cs.setFont(regular, size)
        cs.setTextMatrix(Matrix(c, s, -s, c, frame.width / 2 + x * c - y * s, frame.height / 2 + x * s + y * c))
        cs.showText(name)
        cs.endText()
        cs.restoreGraphicsState()
    }

    /** Greedy word wrap of [text] at [size] within [room]; a word wider than the room stays on a line of its own. */
    private fun wrap(
        font: PDType0Font,
        text: String,
        size: Float,
        room: Float,
    ): List<String> {
        val lines = mutableListOf<String>()
        var line = ""
        text.split(' ').forEach { word ->
            val longer = if (line.isEmpty()) word else "$line $word"
            if (line.isNotEmpty() && width(font, longer, size) > room) {
                lines += line
                line = word
            } else {
                line = longer
            }
        }
        return lines + line
    }

    private fun width(
        font: PDType0Font,
        text: String,
        size: Float,
    ): Float = font.getStringWidth(text) / EM * size

    private fun font(
        doc: PDDocument,
        resource: String,
    ): PDType0Font =
        MarkPen::class.java.getResourceAsStream(resource).use { stream ->
            PDType0Font.load(doc, checkNotNull(stream) { "font $resource missing" }, true)
        }

    private companion object {
        const val REGULAR = "/fonts/noto-sans/NotoSans-Regular.ttf"
        const val BOLD = "/fonts/noto-sans/NotoSans-Bold.ttf"
        const val EM = 1000f
        const val HEADER_SIZE = 7f
        const val TAG_SIZE = 8f
        const val MIN_SIZE = 5f
        const val LEADING = 1.25f
        const val MARGIN_TOP = 6f
        const val MARGIN_SIDE = 24f
        const val GAP = 3f
        const val NAME_SPAN = 0.6f
        const val NAME_MIN = 12f
        const val NAME_MAX = 96f
        const val NAME_ALPHA = 0.15f
        const val CAP_SHARE = 0.35f
        val GREY = floatArrayOf(0.25f, 0.25f, 0.25f)
        val ACCENT = floatArrayOf(0.66f, 0.16f, 0f)
    }
}

/** A page's visible area as shown: its [width] and [height], and the [matrix] from that frame to user space. */
private class Frame(
    val width: Float,
    val height: Float,
    val matrix: Matrix,
) {
    companion object {
        private const val FULL_TURN = 360
        private const val QUARTER = 90
        private const val HALF = 180
        private const val THREE_QUARTERS = 270

        fun of(page: PDPage): Frame {
            val box = page.cropBox
            return when (Math.floorMod(page.rotation, FULL_TURN)) {
                QUARTER -> Frame(box.height, box.width, Matrix(0f, 1f, -1f, 0f, box.upperRightX, box.lowerLeftY))
                HALF -> Frame(box.width, box.height, Matrix(-1f, 0f, 0f, -1f, box.upperRightX, box.upperRightY))
                THREE_QUARTERS -> Frame(box.height, box.width, Matrix(0f, -1f, 1f, 0f, box.lowerLeftX, box.upperRightY))
                else -> Frame(box.width, box.height, Matrix(1f, 0f, 0f, 1f, box.lowerLeftX, box.lowerLeftY))
            }
        }
    }
}

/** How a line of marks is drawn: its font, size and colour (RGB). */
private class Ink(
    val font: PDType0Font,
    val size: Float,
    val colour: FloatArray,
)
