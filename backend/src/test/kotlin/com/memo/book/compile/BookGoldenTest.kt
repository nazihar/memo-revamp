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
import java.nio.file.Path

/**
 * The pages a book draws (E01 T1): the cover, the contents, a section divider and a placeholder, with the running
 * "{label} · Page n of N", match their golden images at 100 dpi. See [GoldenImages].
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
            NAMES.forEachIndexed {
                index,
                name,
                ->
                GoldenImages.check("book-$name.png", images.renderImageWithDPI(index, DPI, ImageType.RGB))
            }
        }
    }

    private companion object {
        val NAMES = listOf("cover", "contents", "divider", "placeholder")
        const val PAGES = 4
        const val DPI = 100f
    }
}
