package com.memo.book.annotate

import com.memo.book.compile.Deadline
import com.memo.book.compile.Scratch
import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.graphics.color.PDColor
import org.apache.pdfbox.pdmodel.graphics.color.PDDeviceRGB
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotation
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationHighlight
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationInk
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationMarkup
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationPopup
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationText
import org.apache.pdfbox.pdmodel.interactive.annotation.PDBorderStyleDictionary
import java.nio.ByteBuffer
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Duration
import java.time.Instant
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone
import java.util.UUID

/** One of the owner's marks to write into their copy: its page there, and what it is (the fold's fields). */
data class ExportMark(
    val id: UUID,
    val page: Int,
    val type: AnnotationType,
    val colour: AnnotationColour,
    val fields: AnnotationFields,
    val updatedAt: Instant,
)

/** The written file: how many marks it carries, and its size. */
data class ExportedCopy(
    val annotations: Int,
    val bytes: Long,
)

/**
 * Writes a member's marks into their copy as standard PDF annotations (E04 design §4, ADR-0081), in file-backed memory:
 * a highlight as a Highlight with QuadPoints in Z order (upper left, upper right, lower left, lower right of each rectangle as
 * shown) and a Popup when it has a note; a note as a Text (sticky note) at its point with its Popup; ink as an Ink annotation
 * with its strokes and their width (one per width). Each is placed through the page's crop box and `/Rotate` ([PageBox]),
 * named by its id (`/NM`), dated by its last change (`/M`), and drawn by PDFBox's appearance handlers. The copy is saved
 * incrementally: its bytes and its watermark are left as they are, and the annotations follow
 * them. Notes shared with the owner are never written (the caller passes only their own). Throws `BookLimitExceeded`
 * (`TIME_LIMIT`) after [limit] (on [ticker], nanoseconds).
 */
class AnnotationExport(
    private val limit: Duration = DEFAULT_TIME,
    private val ticker: () -> Long = System::nanoTime,
) {
    fun export(
        copy: Path,
        marks: List<ExportMark>,
        out: Path,
    ): ExportedCopy =
        Loader.loadPDF(copy.toFile(), Scratch.beside(out)).use { doc ->
            val deadline = Deadline(limit, ticker)
            marks.groupBy { it.page }.toSortedMap().forEach { (number, onPage) ->
                require(number in 1..doc.numberOfPages) { "page $number is outside the copy" }
                val page = doc.getPage(number - 1)
                val box = box(page)
                val annotations = page.annotations.toMutableList()
                onPage.sortedBy { it.id.toString() }.forEach { mark ->
                    annotations += annotationsOf(doc, mark, box)
                    deadline.check()
                }
                page.annotations = annotations
            }
            // The trailer's new /ID follows the marks, not the clock: the same marks write the same bytes.
            doc.documentId = idOf(marks)
            Files.newOutputStream(out).buffered().use { doc.saveIncremental(it) }
            ExportedCopy(marks.size, Files.size(out))
        }

    /** [mark]'s annotations on a page of [box]: the mark's own, then its popup when it has one. */
    private fun annotationsOf(
        doc: PDDocument,
        mark: ExportMark,
        box: PageBox,
    ): List<PDAnnotation> =
        when (mark.type) {
            AnnotationType.HIGHLIGHT -> withPopup(highlight(doc, mark, box), mark, box)
            AnnotationType.NOTE -> withPopup(note(doc, mark, box), mark, box)
            AnnotationType.INK -> ink(doc, mark, box)
        }

    private fun highlight(
        doc: PDDocument,
        mark: ExportMark,
        box: PageBox,
    ): PDAnnotationHighlight {
        val corners =
            mark.fields.rects.orEmpty().flatMap { rect ->
                val (x, y, w) = rect
                val right = x + w
                val bottom = y + rect.last()
                listOf(x to y, right to y, x to bottom, right to bottom).map { (px, py) -> box.toUser(px.toDouble(), py.toDouble()) }
            }
        return PDAnnotationHighlight().apply {
            rectangle = bounds(corners, 0.0)
            quadPoints = corners.flatMap { listOf(it.x.toFloat(), it.y.toFloat()) }.toFloatArray()
            common(mark)
            constructAppearances(doc)
        }
    }

    /** A sticky note whose icon's corner is the note's point, the icon [ICON] points wide and high as shown. */
    private fun note(
        doc: PDDocument,
        mark: ExportMark,
        box: PageBox,
    ): PDAnnotationText {
        val (x, y) = checkNotNull(mark.fields.point) { "a note without its point" }
        val across = ICON * AnnotationFrame.SCALE / box.shownWidth
        val down = ICON * AnnotationFrame.SCALE / box.shownHeight
        val corners = listOf(box.toUser(x.toDouble(), y.toDouble()), box.toUser(x + across, y + down))
        return PDAnnotationText().apply {
            rectangle = bounds(corners, 0.0)
            name = PDAnnotationText.NAME_NOTE
            isNoZoom = true
            isNoRotate = true
            common(mark)
            constructAppearances(doc)
        }
    }

    /** One Ink annotation per stroke width (a pen draws its strokes at one width); the first is named by the mark's id. */
    private fun ink(
        doc: PDDocument,
        mark: ExportMark,
        box: PageBox,
    ): List<PDAnnotation> =
        mark.fields.strokes
            .orEmpty()
            .groupBy { it.width }
            .entries
            .mapIndexed { n, (width, strokes) ->
                val lines = strokes.map { s -> s.points.chunked(2).map { (x, y) -> box.toUser(x.toDouble(), y.toDouble()) } }
                val points = width * box.unit
                PDAnnotationInk().apply {
                    rectangle = bounds(lines.flatten(), points / 2)
                    inkList = lines.map { line -> line.flatMap { listOf(it.x.toFloat(), it.y.toFloat()) }.toFloatArray() }.toTypedArray()
                    borderStyle = PDBorderStyleDictionary().apply { this.width = points.toFloat() }
                    common(mark)
                    if (n > 0) annotationName = "${mark.id}-${n + 1}"
                    constructAppearances(doc)
                }
            }

    /** A highlight or note with words gets a closed popup beside it (what PDF readers show the words in). */
    private fun withPopup(
        markup: PDAnnotationMarkup,
        mark: ExportMark,
        box: PageBox,
    ): List<PDAnnotation> {
        if (mark.fields.text.isNullOrEmpty()) return listOf(markup)
        val at = markup.rectangle
        val left = minOf(at.upperRightX.toDouble(), box.x1 - POPUP_WIDTH).coerceAtLeast(box.x0)
        val top = at.upperRightY.toDouble().coerceIn(box.y0 + POPUP_HEIGHT, box.y1)
        val popup =
            PDAnnotationPopup().apply {
                rectangle = PDRectangle(left.toFloat(), (top - POPUP_HEIGHT).toFloat(), POPUP_WIDTH.toFloat(), POPUP_HEIGHT.toFloat())
                setOpen(false)
                setParent(markup)
                annotationName = "${mark.id}-popup"
            }
        markup.popup = popup
        return listOf(markup, popup)
    }

    /** What every mark's annotation carries: its colour, words, id, date, and that it prints. */
    private fun PDAnnotationMarkup.common(mark: ExportMark) {
        color = PDColor(RGB.getValue(mark.colour), PDDeviceRGB.INSTANCE)
        constantOpacity = 1f
        mark.fields.text
            ?.takeIf { it.isNotEmpty() }
            ?.let { contents = it }
        annotationName = mark.id.toString()
        setModifiedDate(calendar(mark.updatedAt))
        isPrinted = true
    }

    /** A number standing for [marks] (their ids and last changes), the seed of the increment's /ID. */
    private fun idOf(marks: List<ExportMark>): Long {
        val digest = MessageDigest.getInstance("SHA-256")
        marks.sortedBy { it.id.toString() }.forEach { digest.update("${it.id}/${it.updatedAt}\n".toByteArray(Charsets.UTF_8)) }
        return ByteBuffer.wrap(digest.digest()).long
    }

    private fun calendar(at: Instant): Calendar = GregorianCalendar(TimeZone.getTimeZone("UTC")).apply { timeInMillis = at.toEpochMilli() }

    /** The smallest rectangle holding [points], [pad] points wider on every side. */
    private fun bounds(
        points: List<UserPoint>,
        pad: Double,
    ): PDRectangle {
        val left = points.minOf { it.x } - pad
        val bottom = points.minOf { it.y } - pad
        val right = points.maxOf { it.x } + pad
        val top = points.maxOf { it.y } + pad
        return PDRectangle(left.toFloat(), bottom.toFloat(), (right - left).toFloat(), (top - bottom).toFloat())
    }

    companion object {
        /** An export's time limit (`TIME_LIMIT`): far beyond a 1,500-page copy with 5,000 marks (`log/T04.md`). */
        val DEFAULT_TIME: Duration = Duration.ofMinutes(2)

        /** A sticky note's icon, in points. */
        const val ICON = 20.0
        private const val POPUP_WIDTH = 200.0
        private const val POPUP_HEIGHT = 100.0

        /** The palette (design §1.1) in RGB. */
        val RGB: Map<AnnotationColour, FloatArray> =
            mapOf(
                AnnotationColour.YELLOW to floatArrayOf(0.992f, 0.878f, 0.278f),
                AnnotationColour.GREEN to floatArrayOf(0.086f, 0.639f, 0.290f),
                AnnotationColour.BLUE to floatArrayOf(0.145f, 0.388f, 0.922f),
                AnnotationColour.PINK to floatArrayOf(0.859f, 0.153f, 0.467f),
                AnnotationColour.RED to floatArrayOf(0.863f, 0.149f, 0.149f),
                AnnotationColour.BLACK to floatArrayOf(0f, 0f, 0f),
            )

        /** [page]'s visible area and rotation as the frame reads them. */
        fun box(page: PDPage): PageBox {
            val crop = page.cropBox
            return PageBox(
                crop.lowerLeftX.toDouble(),
                crop.lowerLeftY.toDouble(),
                crop.upperRightX.toDouble(),
                crop.upperRightY.toDouble(),
                PageBox.rotationOf(page.rotation),
            )
        }
    }
}
