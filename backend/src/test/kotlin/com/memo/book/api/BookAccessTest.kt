package com.memo.book.api

import com.memo.book.compile.BookFixtures
import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanLine
import com.memo.book.compile.PlanPaper
import com.memo.book.compile.PlanPlaceholder
import com.memo.book.compile.PlanSection
import com.memo.meeting.LineAccess
import com.memo.meeting.Visibility
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The ⊆-own-view rule (design E01 §4.1, threat model I3): an officer opens a book only when every line and paper it
 * carries is one they see at least as far.
 */
class BookAccessTest {
    private val item = UUID.randomUUID()
    private val other = UUID.randomUUID()
    private val paper = PlanPaper(UUID.randomUUID(), UUID.randomUUID(), "Credit paper", 2)

    private fun plan(vararg lines: PlanLine) =
        BookPlan(BookFixtures.cover, listOf(PlanSection(UUID.randomUUID(), "For decision", false, lines.toList())))

    private fun own(
        lines: Map<UUID, LineAccess>,
        papers: Set<UUID> = setOf(paper.paperId),
        recused: Set<UUID> = emptySet(),
    ) = Visibility(lines, papers, recused)

    @Test
    fun `an item in full is within a view that sees it in full with its papers`() {
        val full = plan(PlanItem(item, "5", "Credit facility", listOf(paper)), PlanPlaceholder(other, "6", "Liquidity"))
        assertThat(BookAccess.within(full, own(mapOf(item to LineAccess.FULL, other to LineAccess.TITLE)))).isTrue()
        // The officer sees more than the book: still within.
        assertThat(BookAccess.within(full, own(mapOf(item to LineAccess.FULL, other to LineAccess.FULL)))).isTrue()
    }

    @Test
    fun `an item in full is not within a view that sees its title only, misses a paper, is recused, or lacks the line`() {
        val full = plan(PlanItem(item, "5", "Credit facility", listOf(paper)))
        assertThat(BookAccess.within(full, own(mapOf(item to LineAccess.TITLE)))).isFalse()
        assertThat(BookAccess.within(full, own(mapOf(item to LineAccess.FULL), papers = emptySet()))).isFalse()
        assertThat(BookAccess.within(full, own(mapOf(item to LineAccess.FULL), recused = setOf(item)))).isFalse()
        assertThat(BookAccess.within(full, own(emptyMap()))).isFalse()
    }

    @Test
    fun `a placeholder with its title needs the title, a hidden one only the line`() {
        val titled = plan(PlanPlaceholder(item, "5", "Credit facility"))
        val hidden = plan(PlanPlaceholder(item, "5", null))
        assertThat(BookAccess.within(titled, own(mapOf(item to LineAccess.HIDDEN)))).isFalse()
        assertThat(BookAccess.within(titled, own(mapOf(item to LineAccess.TITLE)))).isTrue()
        assertThat(BookAccess.within(hidden, own(mapOf(item to LineAccess.HIDDEN)))).isTrue()
        assertThat(BookAccess.within(hidden, own(emptyMap()))).isFalse()
    }
}
