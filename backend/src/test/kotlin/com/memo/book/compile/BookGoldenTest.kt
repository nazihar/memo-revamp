package com.memo.book.compile

import com.memo.book.compile.BookFixtures.assembler
import com.memo.book.compile.BookFixtures.cover
import com.memo.book.compile.BookFixtures.id
import com.memo.book.compile.BookFixtures.paper
import org.apache.pdfbox.Loader
import org.apache.pdfbox.rendering.ImageType
import org.apache.pdfbox.rendering.PDFRenderer
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import kotlin.math.abs

/**
 * The pages a book draws (E01 T1): the cover, the contents, a section divider and a placeholder, with the running
 * "{label} · Page n of N", match their golden images at 100 dpi. Set `GOLDEN_UPDATE=true` to rewrite them (then review
 * them).
 */
class BookGoldenTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `the cover, contents, a divider and a placeholder render as the golden images`() {
        val paper = PlanPaper(id(10), id(11), "Credit policy 2026, with the risk appetite statement", 2)
        val plan =
            BookPlan(
                cover,
                listOf(
                    PlanSection(
                        id(1),
                        "For decision",
                        membersOnly = true,
                        lines =
                            listOf(
                                PlanPlaceholder(id(2), "1", "Related-party exposure"),
                                PlanItem(id(3), "2", "Credit policy review", listOf(paper)),
                                PlanItem(id(4), "3", "Liquidity update", emptyList()),
                                PlanPlaceholder(id(5), "4", null),
                            ),
                    ),
                ),
            )
        val ready = PaperSanitiser().prepare(paper(dir.resolve("p.pdf"), 2, "Policy"), dir.resolve("p-ready.pdf"), 2)
        val out = dir.resolve("golden.pdf")
        val book = assembler.assemble(BookInput(plan, 3, mapOf(paper.fileVersionId to ready)), out)
        assertThat(book.entries.map { it.kind }.take(PAGES))
            .containsExactly(BookEntryKind.COVER, BookEntryKind.CONTENTS, BookEntryKind.SECTION, BookEntryKind.PLACEHOLDER)
        Loader.loadPDF(out.toFile()).use { doc ->
            val images = PDFRenderer(doc)
            NAMES.forEachIndexed { index, name -> golden("book-$name.png", images.renderImageWithDPI(index, DPI, ImageType.RGB)) }
        }
    }

    /** Compares with the golden image within a tolerance (anti-aliasing differs a little between platforms). */
    private fun golden(
        name: String,
        image: BufferedImage,
    ) {
        val path = Path.of("src/test/resources/golden/book", name)
        if (System.getenv("GOLDEN_UPDATE") == "true" || !Files.exists(path)) {
            Files.createDirectories(path.parent)
            ImageIO.write(image, "png", path.toFile())
            if (System.getenv("GOLDEN_UPDATE") != "true") error("golden image $name was missing and has been written: review it")
            return
        }
        val expected = ImageIO.read(path.toFile())
        assertThat(image.width to image.height).isEqualTo(expected.width to expected.height)
        var different = 0
        for (x in 0 until image.width) {
            for (y in 0 until image.height) {
                if (distance(image.getRGB(x, y), expected.getRGB(x, y)) > CHANNEL_TOLERANCE) different++
            }
        }
        assertThat(different.toDouble() / (image.width * image.height)).describedAs(name).isLessThan(PIXEL_SHARE)
    }

    private fun distance(
        a: Int,
        b: Int,
    ): Int = (0..2).maxOf { shift -> abs((a shr (shift * 8) and 0xFF) - (b shr (shift * 8) and 0xFF)) }

    private companion object {
        val NAMES = listOf("cover", "contents", "divider", "placeholder")
        const val PAGES = 4
        const val DPI = 100f
        const val CHANNEL_TOLERANCE = 64
        const val PIXEL_SHARE = 0.005
    }
}
