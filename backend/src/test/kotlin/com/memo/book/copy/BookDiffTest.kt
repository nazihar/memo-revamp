package com.memo.book.copy

import com.memo.book.compile.BookFixtures.cover
import com.memo.book.compile.BookFixtures.id
import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanLine
import com.memo.book.compile.PlanPaper
import com.memo.book.compile.PlanPlaceholder
import com.memo.book.compile.PlanSection
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.pair
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

/**
 * The book diff (E02 T1, design §3.3): a replaced paper, a new item, an item become a placeholder and an item gone give
 * PAPER_REPLACED, ADDED, NOW_PLACEHOLDER and `removed` = 1 with no text of the old plan; a late paper is added in the
 * first book that carries it and replaced after that (E10, the board cycle); a first copy flags nothing; the
 * other flags; the JSON round trip; and two properties (Kotest): a plan against itself is empty, and every text in a
 * summary is the newer plan's (titles of the older plan, which may be out of the reader's view now, never appear).
 */
class BookDiffTest {
    @Test
    fun `a replaced paper, a new item, a new placeholder and a line gone are flagged with nothing from the old plan`() {
        val from =
            plan { number ->
                when (number) {
                    2 -> item(number, OLD)
                    9 -> null
                    else -> item(number, ITEM)
                }
            }
        val to =
            plan { number ->
                when (number) {
                    2 -> null
                    5 -> item(number, ITEM, version = 2)
                    7 -> PlanPlaceholder(id(number), "$number", "$ITEM title $number")
                    else -> item(number, ITEM)
                }
            }
        val change = BookDiff.of(from, to)

        assertThat(change.items.map { it.number to it.flags }).containsExactly(
            "5" to setOf(ChangeFlag.PAPER_REPLACED),
            "7" to setOf(ChangeFlag.NOW_PLACEHOLDER),
            "9" to setOf(ChangeFlag.ADDED),
        )
        assertThat(change.removed).isEqualTo(1)
        assertThat(change.details).isFalse()
        assertThat(change.itemsChanged).isEqualTo(3)
        assertThat(change.json()).doesNotContain(OLD).doesNotContain(id(2).toString())
        assertThat(BookChange.parse(change.json())).isEqualTo(change)
    }

    @Test
    fun `a late paper reads as added in the first book that carries it, and its late replacement as replaced`() {
        // Revision 1: item 5's paper came after the deadline and the chair has not agreed it, so the book leaves it out.
        val first = plan { number -> if (number == 5) item(number, ITEM, papers = emptyList()) else item(number, ITEM) }
        // Revision 2: agreed, so in the book: the item gains a paper the reader has not had.
        val agreed = plan { item(it, ITEM) }
        // Revision 3: a new version of the same paper, late again and agreed: the reader's paper is replaced.
        val replaced = plan { number -> item(number, ITEM, version = if (number == 5) 2 else 1) }

        assertThat(BookDiff.of(first, agreed).items.map { it.number to it.flags })
            .containsExactly("5" to setOf(ChangeFlag.PAPER_ADDED))
        assertThat(BookDiff.of(agreed, replaced).items.map { it.number to it.flags })
            .containsExactly("5" to setOf(ChangeFlag.PAPER_REPLACED))
    }

    @Test
    fun `a first copy has no flags`() {
        val change = BookDiff.of(null, plan { item(it, ITEM) })
        assertThat(change).isEqualTo(BookChange.NONE)
        assertThat(change.empty).isTrue()
    }

    @Test
    fun `the other flags - in the book again, retitled, moved, papers added and removed, and the meeting's details`() {
        val from =
            BookPlan(
                cover,
                listOf(
                    section(
                        PlanPlaceholder(id(1), "1", null),
                        item(2, "A", papers = listOf(1, 2, 3)),
                        item(3, "A"),
                        PlanPlaceholder(id(4), "4", null),
                    ),
                ),
            )
        val to =
            BookPlan(
                cover.copy(place = "Video call"),
                listOf(
                    section(
                        item(1, "A"),
                        item(2, "A", papers = listOf(1, 4)),
                        item(3, "A").copy(number = "3a", title = "Another title"),
                        PlanPlaceholder(id(4), "4", "Now with a title"),
                    ),
                ),
            )
        val change = BookDiff.of(from, to)
        assertThat(change.items).containsExactly(
            ChangedLine(id(1), "1", setOf(ChangeFlag.NOW_IN_BOOK)),
            ChangedLine(id(2), "2", setOf(ChangeFlag.PAPER_ADDED, ChangeFlag.PAPER_REMOVED), papersRemoved = 2),
            ChangedLine(id(3), "3a", setOf(ChangeFlag.RETITLED, ChangeFlag.MOVED), oldNumber = "3"),
        )
        assertThat(change.details).isTrue()
        assertThat(change.json())
            .isEqualTo(
                "{\"details\":true,\"items\":[{\"flags\":[\"NOW_IN_BOOK\"],\"item\":\"${id(1)}\",\"number\":\"1\"}," +
                    "{\"flags\":[\"PAPER_ADDED\",\"PAPER_REMOVED\"],\"item\":\"${id(2)}\",\"number\":\"2\",\"papersRemoved\":2}," +
                    "{\"flags\":[\"RETITLED\",\"MOVED\"],\"item\":\"${id(3)}\",\"number\":\"3a\",\"oldNumber\":\"3\"}],\"removed\":0}",
            )
        assertThat(BookChange.parse(change.json())).isEqualTo(change)
    }

    @Test
    fun `a plan against itself is empty, and a summary's texts are all the newer plan's`() {
        runBlocking {
            checkAll(ITERATIONS, plans, plans) { from, to ->
                assertThat(BookDiff.of(to, to).empty).isTrue()
                val change = BookDiff.of(from, to)
                val newer = to.canonical()
                val older = from.sections.flatMap { it.lines }.associateBy { it.itemId }
                change.items.forEach { line ->
                    assertThat(newer).contains("\"item\":\"${line.itemId}\"").contains("\"number\":\"${line.number}\"")
                    line.oldNumber?.let { assertThat(it).isEqualTo(older.getValue(line.itemId).number) }
                }
                val json = change.json()
                titles(from).filter { it !in newer }.forEach { assertThat(json).doesNotContain(it) }
                val gone =
                    older.keys -
                        to.sections
                            .flatMap { it.lines }
                            .map { it.itemId }
                            .toSet()
                gone.forEach { assertThat(json).doesNotContain(it.toString()) }
                assertThat(change.removed).isEqualTo(gone.size)
                assertThat(BookChange.parse(json)).isEqualTo(change)
            }
        }
    }

    private fun titles(plan: BookPlan): List<String> =
        plan.sections.flatMap { section ->
            listOf(section.title) +
                section.lines.flatMap { line ->
                    when (line) {
                        is PlanItem -> listOf(line.title) + line.papers.map { it.title }
                        is PlanPlaceholder -> listOfNotNull(line.title)
                    }
                }
        }

    private fun plan(line: (Int) -> PlanLine?) =
        BookPlan(cover, listOf(PlanSection(id(SECTION), "Section", false, (1..LINES).mapNotNull(line))))

    private fun item(
        number: Int,
        words: String,
        version: Int = 1,
        papers: List<Int> = listOf(1),
    ) = PlanItem(
        id(number),
        "$number",
        "$words title $number",
        papers.map { paper ->
            PlanPaper(id(PAPERS + number * 10 + paper), id(VERSIONS + number * 100 + paper * 10 + version), "$words paper", 1)
        },
    )

    private fun section(vararg lines: PlanLine) = PlanSection(id(SECTION), "Section", false, lines.toList())

    private companion object {
        const val OLD = "Older canary"
        const val ITEM = "Item"
        const val LINES = 9
        const val SECTION = 900
        const val PAPERS = 1_000
        const val VERSIONS = 10_000
        const val ITERATIONS = 200

        /**
         * Plans over one pool of 12 items and 3 papers each, so two plans share some: each item present or not, an item or
         * a placeholder (hidden or titled), a number, its papers at version 1 or 2, and titles from a small set.
         */
        val plans: Arb<BookPlan> =
            Arb
                .list(
                    Arb.bind(
                        Arb.int(0..3),
                        Arb.int(1..3),
                        Arb.list(Arb.pair(Arb.boolean(), Arb.int(1..2)), 3..3),
                        Arb.int(0..2),
                    ) { shape, number, papers, title -> listOf(shape, number, title) to papers },
                    12..12,
                ).map { lines ->
                    val drawn =
                        lines.mapIndexedNotNull { index, (shape, papers) ->
                            val (kind, number, title) = shape
                            val itemId = id(index + 1)
                            val words = "Title ${'A' + title} $index"
                            when (kind) {
                                0 -> {
                                    null
                                }

                                1 -> {
                                    PlanPlaceholder(itemId, "${index + number}", null)
                                }

                                2 -> {
                                    PlanPlaceholder(itemId, "${index + number}", words)
                                }

                                else -> {
                                    PlanItem(
                                        itemId,
                                        "${index + number}",
                                        words,
                                        papers.mapIndexedNotNull { p, (present, version) ->
                                            PlanPaper(
                                                id(PAPERS + index * 10 + p),
                                                id(VERSIONS + index * 100 + p * 10 + version),
                                                "Paper $words $p",
                                                1,
                                            ).takeIf { present }
                                        },
                                    )
                                }
                            }
                        }
                    val place = if (lines.first().first[1] == 1) "Video call" else cover.place
                    BookPlan(cover.copy(place = place), listOf(section(drawn)))
                }

        private fun section(lines: List<PlanLine>) = PlanSection(id(SECTION), "Section", false, lines)
    }
}
