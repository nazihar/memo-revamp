package com.memo.book.compile

import com.memo.book.compile.BookFixtures.cover
import com.memo.book.compile.BookFixtures.id
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

/**
 * The plan's canonical form and content key (design §1.1, E01 T1): sorted keys, no whitespace, NFC; the same plan gives
 * the same key, and any printed text or pinned version changes it, a page count does not (PR #409 review B-S1); the
 * stored form reads back as the same plan.
 */
class BookPlanCanonicalTest {
    private fun plan(
        itemTitle: String = "Credit policy review",
        version: Int = 3,
        pages: Int = 12,
    ) = BookPlan(
        cover,
        listOf(
            PlanSection(
                id(1),
                "For decision",
                membersOnly = false,
                lines =
                    listOf(
                        PlanItem(id(2), "1", itemTitle, listOf(PlanPaper(id(3), id(version), "Policy paper", pages))),
                        PlanItem(id(5), "2", "Liquidity", emptyList()),
                        PlanPlaceholder(id(6), "3", null),
                        PlanPlaceholder(id(7), "4", "Related-party loan"),
                    ),
            ),
            PlanSection(id(8), "In camera", membersOnly = true, lines = listOf(PlanPlaceholder(id(9), "5", null))),
        ),
    )

    @Test
    fun `the canonical form has sorted keys, no whitespace and the format version`() {
        val json = plan().canonical()
        assertThat(json).startsWith("""{"cover":{"classification":"Restricted","committee":"Board Risk Committee",""")
        assertThat(json).contains(""""endsAt":"2026-03-03T06:00:00Z","label":"BRC 3/2026","mode":"In person",""")
        assertThat(json).endsWith(""""v":1}""")
        assertThat(json).doesNotContain("\n").doesNotContain(": ")
        assertThat(json).contains(""""kind":"placeholder","number":"3","title":null""")
    }

    @Test
    fun `the same plan twice has the same key, and a changed title or pinned version another`() {
        val key = plan().contentKey()
        assertThat(plan().contentKey()).isEqualTo(key).hasSize(64).matches("[0-9a-f]{64}")
        assertThat(plan(itemTitle = "Credit policy review.").contentKey()).isNotEqualTo(key)
        assertThat(plan(version = 4).contentKey()).isNotEqualTo(key)
        assertThat(plan().copy(cover = cover.copy(place = null)).contentKey()).isNotEqualTo(key)
    }

    @Test
    fun `composed and decomposed text give one key`() {
        val composed = plan(itemTitle = "Café lease")
        val decomposed = plan(itemTitle = "Café lease")
        assertThat(decomposed.contentKey()).isEqualTo(composed.contentKey())
        assertThat(decomposed.canonical()).contains("Café lease")
    }

    @Test
    fun `the stored form reads back as the same plan, and another format version is refused`() {
        val plan = plan()
        assertThat(BookPlan.parse(plan.canonical())).isEqualTo(plan)
        assertThat(plan.papers.map { it.paperId }).containsExactly(id(3))
        assertThatThrownBy { BookPlan.parse(plan.canonical().replace(""""v":1""", """"v":2""")) }
            .isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun `a paper's page count is stored but not keyed - one still rendering (0 pages) keeps its key once it is done`() {
        val rendering = plan(pages = 0)
        val done = plan(pages = 12)
        assertThat(rendering.contentKey()).isEqualTo(done.contentKey())
        assertThat(rendering.canonical()).contains(""""pages":0""")
        assertThat(done.canonical()).contains(""""pages":12""")
        assertThat(
            BookPlan
                .parse(rendering.canonical())
                .papers
                .single()
                .pages,
        ).isZero()
    }
}
