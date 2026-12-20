package com.memo.book.compile

import com.memo.book.compile.BookFixtures.assembler
import com.memo.book.compile.BookFixtures.cover
import com.memo.book.compile.BookFixtures.id
import com.memo.book.compile.BookFixtures.paper
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.choice
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.pair
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PageMode
import org.apache.pdfbox.pdmodel.encryption.AccessPermission
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.destination.PDPageDestination
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineItem
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.UUID

/**
 * The assembler (E01 T1): a plan of a cover, contents, 3 sections, 12 items (2 placeholders, 1 paper that cannot be
 * included) and 20 papers becomes one PDF with the parts in plan order, "{label} · Page n of N" on every page, contents
 * whose numbers are the parts' first pages, the outline, page labels and object streams; random plans (a Kotest
 * property) give books whose length is the sum of their parts; and the page cap and the time limit fail the book.
 */
class BookAssemblerTest {
    @TempDir
    lateinit var dir: Path

    @Test
    fun `a plan becomes a book with its parts in order, stamped, with contents, outline and labels`() {
        val (plan, papers) = acceptancePlan()
        val progress = mutableListOf<Int>()
        val out = dir.resolve("book.pdf")
        val book = assembler.assemble(BookInput(plan, builtForRevision = 2, papers = papers, progress = { progress += it }), out)

        assertThat(book.unavailablePapers).isEqualTo(1)
        assertThat(book.entries.map { it.kind }).isEqualTo(expectedKinds(plan))
        assertThat(book.entries.sumOf { it.pages }).isEqualTo(book.pages)
        book.entries.zipWithNext().forEach { (a, b) -> assertThat(b.firstPage).isEqualTo(a.firstPage + a.pages) }
        assertThat(book.entries.first().firstPage).isEqualTo(1)
        assertThat(progress.last()).isEqualTo(book.pages)
        assertThat(String(Files.readAllBytes(out), Charsets.ISO_8859_1)).describedAs("object streams").contains("/ObjStm")

        val pages = pageTexts(out)
        assertThat(pages).hasSize(book.pages)
        pages.forEachIndexed { index, text -> assertThat(text).contains("BRC 3/2026 · Page ${index + 1} of ${book.pages}") }
        book.entries.forEach { entry -> assertThat(pages[entry.firstPage - 1]).contains(firstLine(plan, entry)) }
        assertThat(pages[0]).contains("Board Risk Committee").contains("Revision 2").contains("(Asia/Dhaka)")

        Loader.loadPDF(out.toFile()).use { doc ->
            assertContents(doc, plan, book)
            assertOutline(doc, plan, book)
            assertThat(
                doc.documentCatalog.pageLabels.labelsByPageIndices
                    .take(3),
            ).containsExactly("1", "2", "3")
            assertThat(doc.documentCatalog.pageMode).isEqualTo(PageMode.USE_OUTLINES)
            assertThat(doc.documentInformation.title).isEqualTo("BRC 3/2026")
            assertThat(doc.documentInformation.author).isNull()
        }
    }

    @Test
    fun `random plans give books whose length is the sum of their parts, reported in steps of 100 pages at most`() {
        runBlocking {
            checkAll(ITERATIONS, sections) { shape -> sumOfParts(shape) }
        }
    }

    private fun sumOfParts(shape: List<SectionShape>) {
        val papers = HashMap<UUID, PreparedPaper>()
        val sections =
            shape.mapIndexed { s, section ->
                val lines =
                    section.lines.mapIndexed { n, line ->
                        when (line) {
                            is PlaceholderShape -> {
                                PlanPlaceholder(id(++next), "$s.$n", if (line.hidden) null else "Line $s.$n")
                            }

                            is ItemShape -> {
                                val planned =
                                    line.papers.map { (pages, available) ->
                                        val paper = PlanPaper(id(++next), id(++next), "Paper $next", pages)
                                        if (available) papers[paper.fileVersionId] = ready("r$next", pages, "Paper $next")
                                        paper
                                    }
                                PlanItem(id(++next), "$s.$n", "Item $s.$n", planned)
                            }
                        }
                    }
                PlanSection(id(++next), "Section $s", section.membersOnly, lines)
            }
        val plan = BookPlan(cover, sections)
        val progress = mutableListOf<Int>()
        val out = dir.resolve("random-${++next}.pdf")
        val book = assembler.assemble(BookInput(plan, 1, papers, progress = { progress += it }), out)
        val paperPages = book.entries.filter { it.kind == BookEntryKind.PAPER }.sumOf { it.pages }
        assertThat(paperPages).isEqualTo(plan.papers.filter { it.fileVersionId in papers }.sumOf { it.pages })
        val missing = plan.papers.count { it.fileVersionId !in papers }
        assertThat(book.entries.count { it.kind == BookEntryKind.UNAVAILABLE }).isEqualTo(missing)
        assertThat(book.entries.filter { it.kind != BookEntryKind.PAPER }).allSatisfy { assertThat(it.pages).isPositive() }
        Loader.loadPDF(out.toFile()).use { assertThat(it.numberOfPages).isEqualTo(book.entries.sumOf { e -> e.pages }) }
        assertThat((listOf(0) + progress).zipWithNext()).allSatisfy { (a, b) -> assertThat(b - a).isBetween(0, 100) }
        assertThat(progress.last()).isEqualTo(book.pages)
    }

    @Test
    fun `a book over the page cap fails as TOO_MANY_PAGES, and one over its time as TIME_LIMIT`() {
        val paper = PlanPaper(id(1), id(2), "Annual report", 501)
        val plan = BookPlan(cover, listOf(PlanSection(id(3), "Reports", false, listOf(PlanItem(id(4), "1", "Annual", listOf(paper))))))
        val papers = mapOf(paper.fileVersionId to ready("long", 501, "Annual"))
        assertThatThrownBy { assembler.assemble(BookInput(plan, 1, papers, BookLimits(maxPages = 500)), dir.resolve("long.pdf")) }
            .isInstanceOfSatisfying(BookLimitExceeded::class.java) { assertThat(it.failure).isEqualTo(BookFailure.TOO_MANY_PAGES) }

        var now = 0L
        val ticking = {
            now += Duration.ofMinutes(1).toNanos() / 2
            now
        }
        val limits = BookLimits(bookTime = Duration.ofMinutes(1))
        assertThatThrownBy { assembler.assemble(BookInput(plan, 1, papers, limits, ticker = ticking), dir.resolve("slow.pdf")) }
            .isInstanceOfSatisfying(BookLimitExceeded::class.java) { assertThat(it.failure).isEqualTo(BookFailure.TIME_LIMIT) }
    }

    /** Items 1–12 in 3 sections; 4 and 11 are placeholders (11 hidden), 7 has no papers, item 5's second paper is encrypted. */
    private fun acceptancePlan(): Pair<BookPlan, Map<UUID, PreparedPaper>> {
        val counts = listOf(2, 2, 2, -1, 3, 2, 0, 3, 2, 2, -1, 2)
        val papers = HashMap<UUID, PreparedPaper>()
        var paperNo = 0
        val lines =
            counts.mapIndexed { index, count ->
                val number = "${index + 1}"
                when {
                    index == 3 -> {
                        PlanPlaceholder(id(100 + index), number, "Related-party exposure")
                    }

                    count < 0 -> {
                        PlanPlaceholder(id(100 + index), number, null)
                    }

                    else -> {
                        PlanItem(
                            id(100 + index),
                            number,
                            "Item title $number",
                            (1..count).map {
                                paperNo++
                                val plan = PlanPaper(id(200 + paperNo), id(300 + paperNo), "Paper P$paperNo", 1 + paperNo % 4)
                                papers[plan.fileVersionId] =
                                    if (index == 4 && it == 2) {
                                        encrypted(plan)
                                    } else {
                                        ready("p$paperNo", plan.pages, "P$paperNo", outline = paperNo == 1)
                                    }
                                plan
                            },
                        )
                    }
                }
            }
        assertThat(paperNo).isEqualTo(20)
        val sections =
            listOf(
                PlanSection(id(1), "For decision", false, lines.subList(0, 5)),
                PlanSection(id(2), "For noting", false, lines.subList(5, 9)),
                PlanSection(id(3), "In camera", true, lines.subList(9, 12)),
            )
        return BookPlan(cover, sections) to papers
    }

    private fun ready(
        name: String,
        pages: Int,
        marker: String,
        outline: Boolean = false,
    ): PreparedPaper {
        val source = paper(dir.resolve("$name-source.pdf"), pages, marker, outline)
        return PaperSanitiser().prepare(source, dir.resolve("$name.pdf"), pages)
    }

    private fun encrypted(plan: PlanPaper): PreparedPaper {
        val source = paper(dir.resolve("encrypted-source.pdf"), plan.pages, "SECRET")
        val locked = dir.resolve("encrypted.pdf")
        Loader.loadPDF(source.toFile()).use { doc ->
            doc.protect(StandardProtectionPolicy("owner", "user", AccessPermission()).apply { encryptionKeyLength = 128 })
            doc.save(locked.toFile())
        }
        return PaperSanitiser().prepare(locked, dir.resolve("encrypted-ready.pdf"), plan.pages).also {
            assertThat(it).isEqualTo(PreparedPaper.Unavailable(UnavailableReason.ENCRYPTED))
        }
    }

    private fun expectedKinds(plan: BookPlan): List<BookEntryKind> =
        listOf(BookEntryKind.COVER, BookEntryKind.CONTENTS) +
            plan.sections.flatMap { section ->
                listOf(BookEntryKind.SECTION) +
                    section.lines.flatMap { line ->
                        when (line) {
                            is PlanPlaceholder -> {
                                listOf(BookEntryKind.PLACEHOLDER)
                            }

                            is PlanItem -> {
                                line.papers.map {
                                    if (it.title ==
                                        "Paper P8"
                                    ) {
                                        BookEntryKind.UNAVAILABLE
                                    } else {
                                        BookEntryKind.PAPER
                                    }
                                }
                            }
                        }
                    }
            }

    /** What the first page of an entry must show. */
    private fun firstLine(
        plan: BookPlan,
        entry: BookEntry,
    ): String {
        val paper = plan.papers.firstOrNull { it.paperId == entry.paperId }
        val section = plan.sections.firstOrNull { it.sectionId == entry.sectionId }
        val line = section?.lines?.firstOrNull { it.itemId == entry.itemId }
        return when (entry.kind) {
            BookEntryKind.COVER -> "BRC 3/2026 · Board book"
            BookEntryKind.CONTENTS -> "Contents"
            BookEntryKind.SECTION -> requireNotNull(section).title
            BookEntryKind.PAPER -> "${requireNotNull(paper).title.removePrefix("Paper ")} page 1"
            BookEntryKind.UNAVAILABLE -> "This paper could not be included in the book."
            BookEntryKind.PLACEHOLDER -> "Item ${requireNotNull(line).number}"
        }
    }

    private fun pageTexts(book: Path): List<String> {
        val out = ByteArrayOutputStream()
        BookText.write(book, out, Deadline(Duration.ofMinutes(1)))
        val json =
            tools.jackson.databind.json.JsonMapper
                .builder()
                .build()
        return out.toString(Charsets.UTF_8).lines().filter { it.isNotBlank() }.mapIndexed { index, line ->
            val node = json.readTree(line)
            assertThat(node.get("page").asInt()).isEqualTo(index + 1)
            node.get("text").asString()
        }
    }

    /** Each item and paper is listed with its first page in the book. */
    private fun assertContents(
        doc: PDDocument,
        plan: BookPlan,
        book: AssembledBook,
    ) {
        val contents = book.entries.single { it.kind == BookEntryKind.CONTENTS }
        val text =
            PDFTextStripper()
                .apply {
                    sortByPosition = true
                    startPage = contents.firstPage
                    endPage = contents.firstPage + contents.pages - 1
                }.getText(doc)
                .replace(Regex("[ \\t]+"), " ")
        book.entries.filter { it.paperId != null }.forEach { entry ->
            val paper = plan.papers.single { it.paperId == entry.paperId }
            val note = if (entry.kind == BookEntryKind.UNAVAILABLE) " (could not be included)" else ""
            assertThat(text).contains("– ${paper.title}$note ${entry.firstPage}")
        }
        val placeholder = book.entries.first { it.kind == BookEntryKind.PLACEHOLDER }
        assertThat(text).contains("4 Related-party exposure ${placeholder.firstPage}")
        assertThat(text).contains("11 Restricted item").contains("7 Item title 7 No papers").contains("In camera · Members only")
    }

    /** Cover, Contents, sections > items > papers > the paper's own bookmarks two deep, each at its first page. */
    private fun assertOutline(
        doc: PDDocument,
        plan: BookPlan,
        book: AssembledBook,
    ) {
        val outline = doc.documentCatalog.documentOutline
        assertThat(titles(outline)).containsExactly("Cover", "Contents", "For decision", "For noting", "In camera")
        val decision = outline.children().elementAt(2)
        assertThat(titles(decision)).containsExactly(
            "1. Item title 1",
            "2. Item title 2",
            "3. Item title 3",
            "4. Related-party exposure",
            "5. Item title 5",
        )
        assertThat(titles(outline.children().elementAt(3))).doesNotContain("7. Item title 7")
        assertThat(titles(outline.children().elementAt(4))).contains("11. Restricted item")
        val item1 = decision.children().first()
        assertThat(titles(item1)).containsExactly("Paper P1", "Paper P2")
        val p1 = item1.children().first()
        assertThat(titles(p1)).containsExactly("Part 1")
        assertThat(titles(p1.children().first())).containsExactly("Chapter 1.1")
        assertThat(
            p1
                .children()
                .first()
                .children()
                .first()
                .hasChildren(),
        ).describedAs("depth 2 at most").isFalse()
        val p1Entry = book.entries.first { it.paperId == plan.papers.first().paperId }
        assertThat(pageOf(doc, p1)).isEqualTo(p1Entry.firstPage)
        assertThat(
            pageOf(
                doc,
                p1
                    .children()
                    .first()
                    .children()
                    .first(),
            ),
        ).isEqualTo(p1Entry.firstPage + p1Entry.pages - 1)
    }

    private fun titles(node: PDOutlineNode): List<String> = node.children().map { it.title }

    private fun pageOf(
        doc: PDDocument,
        item: PDOutlineItem,
    ): Int = doc.pages.indexOf((item.destination as PDPageDestination).page) + 1

    /** A generated plan's shape: sections of placeholders and items, an item's papers with their pages and availability. */
    private sealed interface LineShape

    private data class PlaceholderShape(
        val hidden: Boolean,
    ) : LineShape

    private data class ItemShape(
        val papers: List<Pair<Int, Boolean>>,
    ) : LineShape

    private data class SectionShape(
        val membersOnly: Boolean,
        val lines: List<LineShape>,
    )

    private var next = 0

    private companion object {
        const val ITERATIONS = 8

        val line: Arb<LineShape> =
            Arb.choice(
                Arb.boolean().map { PlaceholderShape(it) },
                Arb.list(Arb.pair(Arb.int(1..29), Arb.boolean()), 0..3).map { ItemShape(it) },
            )
        val sections: Arb<List<SectionShape>> =
            Arb.list(Arb.bind(Arb.boolean(), Arb.list(line, 1..5)) { membersOnly, lines -> SectionShape(membersOnly, lines) }, 1..3)
    }
}
