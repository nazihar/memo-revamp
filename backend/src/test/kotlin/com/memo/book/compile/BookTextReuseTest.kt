package com.memo.book.compile

import com.memo.book.compile.BookFixtures.assembler
import com.memo.book.compile.BookFixtures.cover
import com.memo.book.compile.BookFixtures.id
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.common.PDRectangle
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.json.JsonMapper
import java.io.ByteArrayOutputStream
import java.io.StringWriter
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.UUID

/**
 * A run reads each paper's text once and every book of the run takes it from there (E01 T4, the lead's decision on the
 * four-views budget): a book's text is byte for byte the same with the papers' texts reused as read from the book
 * itself, for two books of different layouts sharing papers; and for papers whose text keeps off the stamp's line it is
 * T1's one-pass text.
 */
class BookTextReuseTest {
    @TempDir
    lateinit var dir: Path

    private val deadline = Deadline(Duration.ofMinutes(2))

    @Test
    fun `a book's text is the same with each paper's text read once per run`() {
        val papers = papers()
        val texts = papers.mapValues { (versionId, prepared) -> paperText(versionId, prepared) }

        listOf(plan(papers.keys.toList()), plan(papers.keys.toList().reversed(), hidden = true)).forEachIndexed { n, plan ->
            val book = dir.resolve("book-$n.pdf")
            val assembled = assembler.assemble(BookInput(plan, 1, papers, spool = dir), book)

            val read = text(book) { BookText.write(book, it, deadline) }
            val reused =
                PaperTexts(assembled.entries, texts).use { reuse ->
                    text(book) { BookText.write(book, it, deadline, papers = reuse) }
                }

            assertThat(reused).isEqualTo(read)
            val lines = read.lines().filter { it.isNotBlank() }
            assertThat(lines).hasSize(assembled.pages)
            assertThat(read).contains("BRC 3/2026 · Page ${assembled.pages} of ${assembled.pages}")
            assertThat(
                read,
            ).contains("Footer at the foot 2").contains("Board paper line 3: credit exposure").contains("Paper with a blank page 3")
        }
    }

    @Test
    fun `for papers whose text keeps off the stamp's line the text is T1's one pass over the book`() {
        val papers = papers().filterKeys { it != FOOTER }
        val plan = plan(papers.keys.toList())
        val book = dir.resolve("book.pdf")
        assembler.assemble(BookInput(plan, 1, papers, spool = dir), book)

        assertThat(text(book) { BookText.write(book, it, deadline) }).isEqualTo(onePass(book))
    }

    @Test
    fun `the time is looked at while a page is read, so a page whose content never ends stops the read`() {
        val paper = dir.resolve("long-page.pdf")
        PDDocument().use { doc ->
            val page = PDPage(PDRectangle.A4)
            doc.addPage(page)
            PDPageContentStream(doc, page).use { cs ->
                // 20,000 operators on one page (PR #409 security review M5).
                repeat(OPERATORS / 2) {
                    cs.moveTo(1f, 1f)
                    cs.lineTo(2f, 2f)
                }
            }
            doc.save(paper.toFile())
        }
        var looks = 0
        val counted = Deadline(Duration.ofMinutes(2)) { looks++.toLong() }
        BookText.paper(paper, ByteArrayOutputStream(), counted)
        // Once made, then every 1,024 operators while the page is read, not only after it.
        assertThat(looks).isGreaterThan(OPERATORS / 1_024)

        var now = 0L
        val over = Deadline(Duration.ofSeconds(1)) { now.also { now += Duration.ofMillis(300).toNanos() } }
        assertThatThrownBy { BookText.paper(paper, ByteArrayOutputStream(), over) }
            .isInstanceOfSatisfying(BookLimitExceeded::class.java) { assertThat(it.failure).isEqualTo(BookFailure.TIME_LIMIT) }
    }

    /** Generated volume papers, a paper with its own footer where the stamp goes, and a paper with a blank page, sanitised. */
    private fun papers(): Map<UUID, PreparedPaper> {
        val sources = PaperVolume.generate(dir.resolve("volume"), VOLUME_PAGES).map { it.first }
        val footer = footerPaper(dir.resolve("footer.pdf"))
        val blank = blankPagePaper(dir.resolve("blank.pdf"))
        val all = sources.mapIndexed { n, file -> id(VERSIONS + n) to file } + listOf(FOOTER to footer, BLANK to blank)
        return all.associate { (versionId, file) ->
            versionId to PaperSanitiser().prepare(file, dir.resolve("sanitised-$versionId.pdf"), 0)
        }
    }

    private fun paperText(
        versionId: UUID,
        prepared: PreparedPaper,
    ): Path {
        val file = dir.resolve("text-$versionId.jsonl")
        Files.newOutputStream(file).use { BookText.paper((prepared as PreparedPaper.Ready).file, it, deadline) }
        return file
    }

    private fun plan(
        versions: List<UUID>,
        hidden: Boolean = false,
    ): BookPlan {
        val items =
            versions.mapIndexed { n, versionId ->
                PlanItem(id(ITEMS + n), "${n + 1}", "Item ${n + 1}", listOf(PlanPaper(id(PAPERS + n), versionId, "Paper ${n + 1}", 0)))
            }
        val lines = if (hidden) listOf(PlanPlaceholder(id(ITEMS + versions.size), "0", null)) + items else items
        return BookPlan(cover, lines.chunked(2).mapIndexed { n, chunk -> PlanSection(id(SECTIONS + n), "Section ${n + 1}", false, chunk) })
    }

    private fun text(
        book: Path,
        write: (ByteArrayOutputStream) -> Unit,
    ): String {
        val out = ByteArrayOutputStream()
        write(out)
        assertThat(Files.exists(book)).isTrue()
        return out.toString(Charsets.UTF_8)
    }

    /** T1's text: one stripper pass over each whole page. */
    private fun onePass(book: Path): String {
        val out = StringBuilder()
        Loader.loadPDF(book.toFile()).use { doc ->
            val stripper =
                object : PDFTextStripper() {
                    val buffer = StringWriter()
                    var written = 0

                    override fun startPage(page: PDPage) {
                        buffer.buffer.setLength(0)
                    }

                    override fun endPage(page: PDPage) {
                        written++
                        val text = buffer.toString().trim().take(BookText.MAX_PAGE_CHARS)
                        out.append(JSON.writeValueAsString(linkedMapOf("page" to written, "text" to text))).append('\n')
                        buffer.buffer.setLength(0)
                    }
                }
            stripper.writeText(doc, stripper.buffer)
        }
        return out.toString()
    }

    /** Two pages whose own footer sits on the line the book's stamp is drawn on. */
    private fun footerPaper(file: Path): Path {
        PDDocument().use { doc ->
            val font = PDType1Font(Standard14Fonts.FontName.HELVETICA)
            repeat(2) { index ->
                val page = PDPage(PDRectangle.A4)
                doc.addPage(page)
                PDPageContentStream(doc, page).use { cs ->
                    cs.beginText()
                    cs.setFont(font, SIZE)
                    cs.newLineAtOffset(LEFT, TOP)
                    cs.showText("Footer paper body ${index + 1}")
                    cs.newLineAtOffset(0f, FOOT - TOP)
                    cs.showText("Footer at the foot ${index + 1}")
                    cs.endText()
                }
            }
            doc.save(file.toFile())
        }
        return file
    }

    /** Three pages, the second without any content. */
    private fun blankPagePaper(file: Path): Path {
        PDDocument().use { doc ->
            val font = PDType1Font(Standard14Fonts.FontName.HELVETICA)
            repeat(3) { index ->
                val page = PDPage(PDRectangle.A4)
                doc.addPage(page)
                if (index != 1) {
                    PDPageContentStream(doc, page).use { cs ->
                        cs.beginText()
                        cs.setFont(font, SIZE)
                        cs.newLineAtOffset(LEFT, TOP)
                        cs.showText("Paper with a blank page ${index + 1}")
                        cs.endText()
                    }
                }
            }
            doc.save(file.toFile())
        }
        return file
    }

    private companion object {
        val JSON: JsonMapper = JsonMapper.builder().build()
        const val VOLUME_PAGES = 60
        const val OPERATORS = 20_000
        const val VERSIONS = 1_000
        const val ITEMS = 2_000
        const val PAPERS = 3_000
        const val SECTIONS = 4_000
        val FOOTER: UUID = id(5_000)
        val BLANK: UUID = id(5_001)
        const val SIZE = 11f
        const val LEFT = 72f
        const val TOP = 760f
        const val FOOT = 12f
    }
}
