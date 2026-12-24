package com.memo.book.annotate

import com.memo.book.compile.BookLimitExceeded
import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.InkStroke
import io.kotest.property.Arb
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdfwriter.compress.CompressParameters
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationHighlight
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationInk
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationPopup
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationText
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.assertj.core.data.Offset
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * The page frame and the export (E04 T4, ADR-0081): the frame's table to PDF user space and its inverse for each rotation,
 * checked against PDF.js's own page viewport; and a copy with a highlight, a note and ink on pages turned 0, 90, 180 and
 * 270 degrees, exported and read back with PDFBox: each annotation's type, `/Rect`, QuadPoints and InkList where the table
 * puts them (±0.5 pt), the popups, and the copy's bytes untouched as the file's beginning.
 */
class AnnotationFrameTest {
    @TempDir lateinit var dir: Path

    /**
     * PDF.js 6.4.299's `page.getViewport({ scale: 1 }).convertToPdfPoint(u × width, v × height)` on a US Letter page with the
     * crop box [36 48 576 756] and each rotation (taken 2026-12-21 with the web app's pdfjs-dist, legacy build in Node), for
     * the frame points of [GOLDEN_POINTS].
     */
    private val goldens: Map<Int, List<Pair<Double, Double>>> =
        mapOf(
            0 to listOf(36.0 to 756.0, 576.0 to 756.0, 36.0 to 48.0, 576.0 to 48.0, 171.0 to 225.0, 102.636 to 353.998),
            90 to listOf(36.0 to 48.0, 36.0 to 756.0, 576.0 to 48.0, 576.0 to 756.0, 441.0 to 225.0, 342.612 to 135.367),
            180 to listOf(576.0 to 48.0, 36.0 to 48.0, 576.0 to 756.0, 36.0 to 756.0, 441.0 to 579.0, 509.364 to 450.002),
            270 to listOf(576.0 to 756.0, 576.0 to 48.0, 36.0 to 756.0, 36.0 to 48.0, 171.0 to 579.0, 269.388 to 668.633),
        )

    @Test
    fun `the table puts each frame point where PDF_js does, for each rotation, and its inverse brings it back`() {
        goldens.forEach { (rotation, expected) ->
            val box = PageBox(CROP[0], CROP[1], CROP[2], CROP[3], rotation)
            GOLDEN_POINTS.zip(expected).forEach { (frame, user) ->
                val p = box.toUser(frame.first.toDouble(), frame.second.toDouble())
                assertThat(p.x).describedAs("x of $frame at $rotation").isCloseTo(user.first, EXACT)
                assertThat(p.y).describedAs("y of $frame at $rotation").isCloseTo(user.second, EXACT)
                val back = box.toFrame(p)
                assertThat(back.first).isCloseTo(frame.first.toDouble(), EXACT)
                assertThat(back.second).isCloseTo(frame.second.toDouble(), EXACT)
            }
            // The shown width is the crop box's width upright and upside down, its height turned a quarter.
            assertThat(box.shownWidth).isEqualTo(if (rotation % 180 == 0) 540.0 else 708.0)
        }
        assertThat(listOf(-90, 450, 720, 45).map(PageBox::rotationOf)).containsExactly(270, 90, 0, 0)
        assertThatThrownBy { PageBox(0.0, 0.0, 10.0, 10.0, 45) }.isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun `any frame point on any box and rotation comes back from user space`() =
        runBlocking<Unit> {
            checkAll(
                Arb.int(-5_000, 5_000).map { it / 10.0 },
                Arb.int(-5_000, 5_000).map { it / 10.0 },
                Arb.int(500, 20_000).map { it / 10.0 },
                Arb.int(500, 20_000).map { it / 10.0 },
                Arb.element(0, 90, 180, 270),
                Arb.int(0, 10_000),
                Arb.int(0, 10_000),
            ) { x0, y0, w, h, rotation, x, y ->
                val box = PageBox(x0, y0, x0 + w, y0 + h, rotation)
                val p = box.toUser(x.toDouble(), y.toDouble())
                assertThat(p.x).isBetween(x0 - EPSILON, x0 + w + EPSILON)
                assertThat(p.y).isBetween(y0 - EPSILON, y0 + h + EPSILON)
                val (fx, fy) = box.toFrame(p)
                assertThat(fx).isCloseTo(x.toDouble(), CLOSE)
                assertThat(fy).isCloseTo(y.toDouble(), CLOSE)
            }
        }

    @Test
    fun `a highlight, a note and ink on pages turned each way are standard annotations where the table puts them`() {
        val copy = copy(dir.resolve("copy.pdf"))
        val marks = (1..4).flatMap { marks(it) }
        val out = dir.resolve("annotated.pdf")
        val exported = AnnotationExport().export(copy, marks, out)
        assertThat(exported.annotations).isEqualTo(marks.size)
        assertThat(exported.bytes).isEqualTo(Files.size(out))

        // The copy's bytes, watermark included, are the export's beginning: only an increment follows.
        val original = Files.readAllBytes(copy)
        val written = Files.readAllBytes(out)
        assertThat(written.size).isGreaterThan(original.size)
        assertThat(written.copyOf(original.size)).isEqualTo(original)
        // The same marks write the same bytes: a job revived after a crash stores the same version again.
        val again = dir.resolve("again.pdf")
        AnnotationExport().export(copy, marks.shuffled(), again)
        assertThat(Files.readAllBytes(again)).isEqualTo(written)

        Loader.loadPDF(out.toFile()).use { doc ->
            assertThat(doc.numberOfPages).isEqualTo(5)
            (1..4).forEach { number ->
                val page = doc.getPage(number - 1)
                val box = AnnotationExport.box(page)
                assertThat(box.rotation).isEqualTo(ROTATIONS[number - 1])
                val annotations = page.annotations
                // Highlight + popup, note + popup, ink; and the copy's own link stays first on page 1.
                val own = if (number == 1) 1 else 0
                assertThat(annotations).hasSize(own + 5)

                val highlight = annotations.filterIsInstance<PDAnnotationHighlight>().single()
                val corners =
                    listOf(1000 to 2000, 4000 to 2000, 1000 to 2500, 4000 to 2500).map { (x, y) ->
                        box.toUser(x.toDouble(), y.toDouble())
                    }
                assertPoints(highlight.quadPoints, corners)
                // The line is the rectangle's height as shown: 500 of 10,000.
                assertHolds(highlight.rectangle, corners, 500 * box.shownHeight / AnnotationFrame.SCALE / 2)
                assertThat(highlight.contents).isEqualTo("Ask about covenants $number")
                assertThat(highlight.annotationName).isEqualTo(id(number, 1).toString())
                assertThat(highlight.appearance?.normalAppearance).describedAs("the highlight's appearance").isNotNull()
                assertThat(highlight.popup).isNotNull()
                assertThat(highlight.color.components).containsExactly(*AnnotationExport.RGB.getValue(AnnotationColour.YELLOW))

                val note = annotations.filterIsInstance<PDAnnotationText>().single()
                val at = box.toUser(9000.0, 500.0)
                val rect = note.rectangle
                assertThat(listOf(rect.lowerLeftX, rect.upperRightX).any { kotlin.math.abs(it - at.x) <= HALF_POINT }).isTrue()
                assertThat(listOf(rect.lowerLeftY, rect.upperRightY).any { kotlin.math.abs(it - at.y) <= HALF_POINT }).isTrue()
                assertThat(rect.width.toDouble()).isCloseTo(AnnotationExport.ICON, Offset.offset(HALF_POINT))
                assertThat(note.contents).isEqualTo("Check page 3")
                assertThat(note.popup.contents ?: note.contents).isEqualTo("Check page 3")

                val ink = annotations.filterIsInstance<PDAnnotationInk>().single()
                val stroke = listOf(5000 to 5000, 6000 to 5500, 7000 to 5000).map { (x, y) -> box.toUser(x.toDouble(), y.toDouble()) }
                assertThat(ink.inkList).hasNumberOfRows(1)
                assertPoints(ink.inkList[0], stroke)
                assertThat(ink.borderStyle.width.toDouble()).isCloseTo(40 * box.unit, Offset.offset(0.01))
                assertHolds(ink.rectangle, stroke, 3 * 40 * box.unit)
                assertThat(annotations.filterIsInstance<PDAnnotationPopup>()).hasSize(2)
            }
            assertThat(doc.getPage(4).annotations).isEmpty()
        }
    }

    @Test
    fun `strokes of two widths are two ink annotations, and a slow export stops at its time limit`() {
        val copy = copy(dir.resolve("copy.pdf"))
        val strokes =
            listOf(InkStroke(10, listOf(100, 100, 200, 200)), InkStroke(30, listOf(300, 300, 400, 400)), InkStroke(10, listOf(1, 1, 2, 2)))
        val id = UUID.randomUUID()
        val ink = ExportMark(id, 2, AnnotationType.INK, AnnotationColour.BLUE, AnnotationFields(strokes = strokes), AT)
        val out = dir.resolve("ink.pdf")
        AnnotationExport().export(copy, listOf(ink), out)
        Loader.loadPDF(out.toFile()).use { doc ->
            val inks = doc.getPage(1).annotations.filterIsInstance<PDAnnotationInk>()
            assertThat(inks.map { it.annotationName }).containsExactly(id.toString(), "$id-2")
            assertThat(inks.map { it.inkList.size }).containsExactly(2, 1)
        }

        var now = 0L
        val slow = AnnotationExport(Duration.ofSeconds(1)) { now.also { now += 2_000_000_000L } }
        assertThatThrownBy { slow.export(copy, marks(1), dir.resolve("slow.pdf")) }.isInstanceOf(BookLimitExceeded::class.java)
    }

    private fun assertPoints(
        actual: FloatArray,
        expected: List<UserPoint>,
    ) {
        assertThat(actual).hasSize(expected.size * 2)
        expected.forEachIndexed { i, p ->
            assertThat(actual[2 * i].toDouble()).describedAs("x $i").isCloseTo(p.x, Offset.offset(HALF_POINT))
            assertThat(actual[2 * i + 1].toDouble()).describedAs("y $i").isCloseTo(p.y, Offset.offset(HALF_POINT))
        }
    }

    /**
     * [rect] holds [points] and is at most [pad] wider on any side: PDFBox's appearance handlers fit `/Rect` to what they draw
     * (a highlight's rounded ends, an ink line's width), so the points' bounds are the check.
     */
    private fun assertHolds(
        rect: PDRectangle,
        points: List<UserPoint>,
        pad: Double,
    ) {
        val (left, right) = points.minOf { it.x } to points.maxOf { it.x }
        val (bottom, top) = points.minOf { it.y } to points.maxOf { it.y }
        val most = pad + HALF_POINT
        assertThat(rect.lowerLeftX.toDouble()).isBetween(left - most, left + HALF_POINT)
        assertThat(rect.lowerLeftY.toDouble()).isBetween(bottom - most, bottom + HALF_POINT)
        assertThat(rect.upperRightX.toDouble()).isBetween(right - HALF_POINT, right + most)
        assertThat(rect.upperRightY.toDouble()).isBetween(top - HALF_POINT, top + most)
    }

    /** Page [number]'s highlight with a note, sticky note and stroke. */
    private fun marks(number: Int): List<ExportMark> =
        listOf(
            ExportMark(
                id(number, 1),
                number,
                AnnotationType.HIGHLIGHT,
                AnnotationColour.YELLOW,
                AnnotationFields(rects = listOf(listOf(1000, 2000, 3000, 500)), text = "Ask about covenants $number", quote = "Delta"),
                AT,
            ),
            ExportMark(
                id(number, 2),
                number,
                AnnotationType.NOTE,
                AnnotationColour.GREEN,
                AnnotationFields(point = listOf(9000, 500), text = "Check page 3"),
                AT,
            ),
            ExportMark(
                id(number, 3),
                number,
                AnnotationType.INK,
                AnnotationColour.BLUE,
                AnnotationFields(strokes = listOf(InkStroke(40, listOf(5000, 5000, 6000, 5500, 7000, 5000)))),
                AT,
            ),
        )

    private fun id(
        page: Int,
        n: Int,
    ): UUID = UUID(page.toLong(), n.toLong())

    /**
     * A copy like the copy job's: five US Letter pages with the crop box [CROP], turned 0, 90, 180 and 270 degrees (and the
     * fifth upright), some text and a link on page 1, saved with object streams and a cross-reference stream.
     */
    private fun copy(file: Path): Path {
        PDDocument().use { doc ->
            (ROTATIONS + 0).forEachIndexed { i, rotation ->
                val page = PDPage(PDRectangle.LETTER)
                page.cropBox =
                    PDRectangle(CROP[0].toFloat(), CROP[1].toFloat(), (CROP[2] - CROP[0]).toFloat(), (CROP[3] - CROP[1]).toFloat())
                page.rotation = rotation
                doc.addPage(page)
                PDPageContentStream(doc, page).use { cs ->
                    cs.beginText()
                    cs.setFont(PDType1Font(Standard14Fonts.FontName.HELVETICA), 12f)
                    cs.newLineAtOffset(100f, 600f)
                    cs.showText("Page ${i + 1} - Farida Rahman - BRC 5/2026")
                    cs.endText()
                }
            }
            doc.getPage(0).annotations =
                listOf(
                    org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink().apply {
                        rectangle = PDRectangle(100f, 100f, 50f, 20f)
                    },
                )
            doc.save(file.toFile(), CompressParameters.DEFAULT_COMPRESSION)
        }
        return file
    }

    private companion object {
        val CROP = listOf(36.0, 48.0, 576.0, 756.0)
        val ROTATIONS = listOf(0, 90, 180, 270)
        val GOLDEN_POINTS = listOf(0 to 0, 10_000 to 0, 0 to 10_000, 10_000 to 10_000, 2_500 to 7_500, 1_234 to 5_678)
        val AT: Instant = Instant.parse("2026-12-21T08:30:00Z")
        const val HALF_POINT = 0.5
        const val EPSILON = 1e-6
        val EXACT: Offset<Double> = Offset.offset(0.001)
        val CLOSE: Offset<Double> = Offset.offset(1e-6)
    }
}
