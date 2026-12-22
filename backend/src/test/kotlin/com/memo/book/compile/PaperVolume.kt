package com.memo.book.compile

import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDType0Font
import org.apache.pdfbox.pdmodel.graphics.image.JPEGFactory
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import kotlin.random.Random

/**
 * Generated board papers for volume runs (test plan "PaperVolume", research §2's spike): papers of 10 to 40 pages, each
 * page with 50 lines of text in an embedded Noto Sans subset and vector lines, and a JPEG picture on every fourth page,
 * until [pages] pages in all (the last paper is cut to fit). Deterministic for a [seed]. T3 uploads them through the
 * pipeline for `BookVolumeIT`.
 */
object PaperVolume {
    /** Writes the papers to [dir] as `paper-000.pdf`…; returns them in order with their page counts. */
    fun generate(
        dir: Path,
        pages: Int,
        seed: Long = SEED,
    ): List<Pair<Path, Int>> {
        Files.createDirectories(dir)
        val random = Random(seed)
        val papers = mutableListOf<Pair<Path, Int>>()
        var left = pages
        while (left > 0) {
            val count = minOf(left, random.nextInt(MIN_PAGES, MAX_PAGES + 1))
            val file = dir.resolve("paper-%03d.pdf".format(papers.size))
            write(file, papers.size, count, random)
            papers += file to count
            left -= count
        }
        return papers
    }

    private fun write(
        file: Path,
        number: Int,
        pages: Int,
        random: Random,
    ) {
        PDDocument().use { doc ->
            val font =
                PaperVolume::class.java.getResourceAsStream("/fonts/noto-sans/NotoSans-Regular.ttf").use { PDType0Font.load(doc, it, true) }
            val picture = picture(doc, random)
            repeat(pages) { index ->
                val page = PDPage(PDRectangle.A4)
                doc.addPage(page)
                PDPageContentStream(doc, page).use { cs ->
                    cs.beginText()
                    cs.setFont(font, TEXT_SIZE)
                    cs.setLeading(LEADING)
                    cs.newLineAtOffset(LEFT, TOP)
                    cs.showText("Paper $number — page ${index + 1}")
                    cs.newLine()
                    repeat(LINES) { line ->
                        cs.showText(
                            "Board paper line $line: credit exposure ${random.nextInt(100_000)}, risk appetite and capital adequacy.",
                        )
                        cs.newLine()
                    }
                    cs.endText()
                    if (index % PICTURE_EVERY == 0) cs.drawImage(picture, LEFT, PICTURE_Y, PICTURE_W, PICTURE_H)
                    repeat(STROKES) { k ->
                        cs.moveTo(LEFT + k * STROKE_STEP, STROKE_Y)
                        cs.lineTo(LEFT + k * STROKE_STEP + STROKE_STEP, STROKE_Y + random.nextInt(STROKE_STEP.toInt()))
                    }
                    cs.stroke()
                }
            }
            doc.save(file.toFile())
        }
    }

    private fun picture(
        doc: PDDocument,
        random: Random,
    ): PDImageXObject {
        val image = BufferedImage(IMAGE_W, IMAGE_H, BufferedImage.TYPE_INT_RGB)
        for (x in 0 until IMAGE_W) {
            for (y in 0 until IMAGE_H) image.setRGB(x, y, ((x * 7 + y * 3 + random.nextInt(40)) * 0x010101) and 0xffffff)
        }
        return JPEGFactory.createFromImage(doc, image, JPEG_QUALITY)
    }

    private const val SEED = 42L
    private const val MIN_PAGES = 10
    private const val MAX_PAGES = 40
    private const val LINES = 50
    private const val TEXT_SIZE = 10f
    private const val LEADING = 13f
    private const val LEFT = 57f
    private const val TOP = 780f
    private const val PICTURE_EVERY = 4
    private const val PICTURE_Y = 60f
    private const val PICTURE_W = 480f
    private const val PICTURE_H = 300f
    private const val STROKES = 20
    private const val STROKE_STEP = 20f
    private const val STROKE_Y = 40f
    private const val IMAGE_W = 800
    private const val IMAGE_H = 500
    private const val JPEG_QUALITY = 0.75f
}
