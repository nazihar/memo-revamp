package com.memo.memo.internal.rendition

import com.memo.memo.RecordSignature
import org.apache.pdfbox.Loader
import org.apache.pdfbox.io.IOUtils
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType0Font
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory
import java.io.ByteArrayInputStream
import java.nio.file.Path
import javax.imageio.ImageIO

/** A signature with its spot on a part of the record. */
data class PlacedSignature(
    val spot: Spot,
    val signature: RecordSignature,
)

/** A signature to place, and how to find its spot in the text of the converted document; null: on the added page. */
class WantedSignature(
    val signature: RecordSignature,
    val find: (DocumentText) -> Spot?,
)

/**
 * How a signature is drawn (ADR-0084), the same on a memo, minutes, an extract and the added page: the picture on its line
 * (or the name in italics when the person has none), then the name, the position, whom they acted for, and the time. The
 * block has one size, so the place shown before submitting is the place that is filled.
 */
internal object SignatureArt {
    /** The block's size in points; the web draws the same (`signature-layer.tsx`). */
    const val WIDTH = 170f
    const val HEIGHT = 80f
    private const val PICTURE_WIDTH = 140f
    private const val PICTURE_HEIGHT = 34f
    private const val LINE_AT = 37f
    private const val GAP = 1.5f
    private const val PRINTED = 12f
    private const val NAME = 8.5f
    private const val SMALL = 7.5f
    private const val STEP = 9.6f
    private const val UNITS = 1000f

    fun draw(
        canvas: Canvas,
        fonts: PageFonts,
        x: Float,
        top: Float,
        signature: RecordSignature,
    ) {
        val line = top - LINE_AT
        val note = signature.note
        val picture = signature.picture
        when {
            note != null -> text(canvas, fonts, fonts.italic, SMALL, note, x, line + GAP * 2, grey = true)
            picture != null -> canvas.picture(picture, x, line + GAP, PICTURE_WIDTH, PICTURE_HEIGHT)
            else -> text(canvas, fonts, fonts.italic, PRINTED, signature.name, x, line + GAP * 2, ink = true)
        }
        canvas.line(x, line, x + WIDTH, line)
        var at = line - NAME - GAP
        text(canvas, fonts, fonts.bold, NAME, signature.name, x, at)
        listOfNotNull(signature.actingFor?.let { "Acting for $it" } ?: signature.position, RecordPages.time(signature.at)).forEach {
            at -= STEP
            text(canvas, fonts, fonts.regular, SMALL, it, x, at)
        }
    }

    @Suppress("LongParameterList")
    private fun text(
        canvas: Canvas,
        fonts: PageFonts,
        font: PDType0Font,
        size: Float,
        value: String,
        x: Float,
        baseline: Float,
        grey: Boolean = false,
        ink: Boolean = false,
    ) {
        var line = fonts.clean(value.replace('\n', ' '))
        while (line.isNotEmpty() && font.getStringWidth(line) / UNITS * size > WIDTH) line = line.dropLast(1)
        canvas.text(x, baseline, font, size, line, grey, ink)
    }

    /** [spot] moved as little as needed for the whole block to be on its page. */
    fun inside(
        spot: Spot,
        size: PageSize,
    ): Spot =
        Spot(
            spot.page,
            spot.x.coerceIn(0f, (size.width - WIDTH).coerceAtLeast(0f)),
            spot.y.coerceIn(0f, (size.height - HEIGHT).coerceAtLeast(0f)),
        )

    /** Draws [placed] over [document]'s pages, over what is there, in its own graphics state. */
    fun over(
        document: PDDocument,
        placed: List<PlacedSignature>,
    ): Int {
        if (placed.isEmpty()) return 0
        val fonts = PageFonts(document)
        placed.filter { it.spot.page < document.numberOfPages }.forEach { (spot, signature) ->
            val page = document.getPage(spot.page)
            val box = page.cropBox
            PDPageContentStream(document, page, PDPageContentStream.AppendMode.APPEND, true, true).use { stream ->
                draw(Canvas(stream, document), fonts, box.lowerLeftX + spot.x, box.upperRightY - spot.y, signature)
            }
        }
        return fonts.missing
    }

    /** Finds each of [wanted]'s spots in [pdf]: those placed, and those left for the added page. */
    fun place(
        pdf: Path,
        wanted: List<WantedSignature>,
    ): Pair<List<PlacedSignature>, List<RecordSignature>> {
        if (wanted.isEmpty()) return emptyList<PlacedSignature>() to emptyList()
        val text =
            Loader.loadPDF(pdf.toFile(), IOUtils.createTempFileOnlyStreamCache()).use { if (it.isEncrypted) null else DocumentText.of(it) }
        val spots =
            wanted.map { w ->
                w.signature to text?.let { t -> w.find(t)?.takeIf { it.page in t.pages.indices }?.let { inside(it, t.pages[it.page]) } }
            }
        return spots.mapNotNull { (s, spot) -> spot?.let { PlacedSignature(it, s) } } to spots.filter { it.second == null }.map { it.first }
    }
}

/** A picture with transparency drawn inside a box, on its bottom line, keeping its proportions; nothing when it does not decode. */
internal fun PDPageContentStream.picture(
    document: PDDocument,
    png: ByteArray,
    x: Float,
    bottom: Float,
    width: Float,
    height: Float,
) {
    val decoded = ImageIO.read(ByteArrayInputStream(png)) ?: return
    val image = LosslessFactory.createFromImage(document, decoded)
    val scale = minOf(width / image.width, height / image.height)
    drawImage(image, x, bottom, image.width * scale, image.height * scale)
}
