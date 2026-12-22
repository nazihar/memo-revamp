package com.memo.book.plan

import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanPlaceholder
import com.memo.common.authz.ClassificationLevelRef
import com.memo.meeting.BookItem
import com.memo.meeting.BookPaper
import com.memo.meeting.BookRevision
import com.memo.meeting.BookSection
import com.memo.meeting.LineAccess
import com.memo.meeting.MeetingMode
import com.memo.meeting.Visibility
import io.kotest.property.Arb
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.ZoneId
import java.util.UUID
import kotlin.random.Random

/**
 * The plan never says more than its view (test plan E01 T2 `BookPlanTest`, design E01 §1.2 invariant 1, threat model I1 and
 * I4), over random revisions and views:
 *  - its lines are exactly the view's lines of the body, in agenda order, and its sections those holding one;
 *  - an item appears in full only for a FULL line, with exactly the papers of that item the view may read; a TITLE line is
 *    a placeholder with its title, a HIDDEN one a placeholder without; nothing of a line the view does not see, of a
 *    hidden title or of an unreadable paper is anywhere in the plan's canonical form;
 *  - recusal never widens it: the plan of a view narrowed as recusal narrows (some lines no longer in full, their papers
 *    gone) has the same lines, a subset of the items in full and of the papers, the other lines unchanged, and a level no
 *    higher; so the plan without exclusions (`NoExclusions`) contains the plan with declarations;
 *  - equal views give equal keys.
 */
class BookPlanTest {
    @Test
    fun `a plan is never wider than its view, and recusal never widens it`() {
        runBlocking {
            checkAll(ITERATIONS, cases) { case ->
                val planned = PlanBuilder.plan(case.revision, case.view, case.pages, LEVELS)
                withinView(case.revision, case.view, planned.plan)
                assertThat(PlanBuilder.plan(case.revision, case.view, case.pages, LEVELS).contentKey).isEqualTo(planned.contentKey)
                // Each paper's pages: the PDF's own, else its rendition's, else 0 (the assembler then skips the check).
                val byPaper = case.revision.papers.associateBy { it.paperId }
                planned.plan.papers.forEach { paper ->
                    val source = byPaper.getValue(paper.paperId)
                    assertThat(paper.pages).isEqualTo(source.pages ?: case.pages[source.fileVersionId] ?: 0)
                }
                val narrowed = PlanBuilder.plan(case.revision, case.narrowed, case.pages, LEVELS)
                withinView(case.revision, case.narrowed, narrowed.plan)
                narrows(planned, narrowed, case.recused)
            }
        }
    }

    /** Invariant 1: [plan] holds exactly what [view] sees of [revision], and nothing it does not. */
    private fun withinView(
        revision: BookRevision,
        view: Visibility,
        plan: BookPlan,
    ) {
        val lines = plan.sections.flatMap { it.lines }
        val seen = revision.items.filter { it.itemId in view.lines }
        assertThat(lines.map { it.itemId }).isEqualTo(seen.map { it.itemId })
        assertThat(plan.sections.map { it.sectionId })
            .isEqualTo(revision.sections.map { it.sectionId }.filter { s -> seen.any { it.sectionId == s } })
        val items = revision.items.associateBy { it.itemId }
        lines.forEach { line ->
            val item = items.getValue(line.itemId)
            assertThat(line.number).isEqualTo(item.number)
            when (line) {
                is PlanItem -> {
                    assertThat(view.lines[line.itemId]).isEqualTo(LineAccess.FULL)
                    assertThat(line.title).isEqualTo(item.title)
                    val readable = revision.papers.filter { it.itemId == line.itemId && it.paperId in view.papers }
                    assertThat(line.papers.map { it.paperId }).isEqualTo(readable.map { it.paperId })
                    assertThat(line.papers.map { it.fileVersionId }).isEqualTo(readable.map { it.fileVersionId })
                }

                is PlanPlaceholder -> {
                    when (view.lines[line.itemId]) {
                        LineAccess.TITLE -> assertThat(line.title).isEqualTo(item.title)
                        else -> assertThat(view.lines[line.itemId] to line.title).isEqualTo(LineAccess.HIDDEN to null)
                    }
                }
            }
        }
        // No trace of what the view does not see: titles of unseen or hidden lines, items not in full, unreadable papers.
        val canonical = plan.canonical()
        revision.items.forEach { item ->
            val access = view.lines[item.itemId]
            if (access == null || access == LineAccess.HIDDEN) assertThat(canonical).doesNotContain(item.title)
            if (access == null) assertThat(canonical).doesNotContain(item.itemId.toString())
        }
        revision.papers.forEach { paper ->
            val readable = paper.paperId in view.papers && view.lines[paper.itemId] == LineAccess.FULL
            if (!readable) assertThat(canonical).doesNotContain(paper.title, paper.paperId.toString(), paper.fileVersionId.toString())
        }
    }

    /** [narrowed] (the view less [recused]) has [full]'s lines, no more in full, no more papers, and no higher level. */
    private fun narrows(
        full: PlannedBook,
        narrowed: PlannedBook,
        recused: Set<UUID>,
    ) {
        val wide = full.plan.sections.flatMap { it.lines }
        val narrow = narrowed.plan.sections.flatMap { it.lines }
        assertThat(narrow.map { it.itemId }).isEqualTo(wide.map { it.itemId })
        val wideFull = wide.filterIsInstance<PlanItem>().map { it.itemId }
        assertThat(wideFull).containsAll(narrow.filterIsInstance<PlanItem>().map { it.itemId })
        assertThat(full.plan.papers.map { it.paperId }).containsAll(narrowed.plan.papers.map { it.paperId })
        assertThat(narrow.filter { it.itemId !in recused }).isEqualTo(wide.filter { it.itemId !in recused })
        assertThat(narrow.filter { it.itemId in recused }).allSatisfy { assertThat(it).isInstanceOf(PlanPlaceholder::class.java) }
        assertThat(rank(narrowed.classificationId)).isLessThanOrEqualTo(rank(full.classificationId))
    }

    private fun rank(level: UUID): Int = LEVELS.single { it.id == level }.rank

    /** A revision, a view of it, and the view narrowed by recusal from [recused]. */
    private class Case(
        val revision: BookRevision,
        val view: Visibility,
        val pages: Map<UUID, Int>,
        val recused: Set<UUID>,
        val narrowed: Visibility,
    )

    private companion object {
        const val ITERATIONS = 300
        const val MAX_PAGES = 40

        val LEVELS =
            listOf(
                ClassificationLevelRef(UUID.randomUUID(), 0, "Internal"),
                ClassificationLevelRef(UUID.randomUUID(), 1, "Confidential"),
                ClassificationLevelRef(UUID.randomUUID(), 2, "Strictly confidential"),
            )

        val cases: Arb<Case> =
            arbitrary { rs ->
                val random = rs.random
                val revision = revision(random)
                val access = listOf(null, LineAccess.FULL, LineAccess.TITLE, LineAccess.HIDDEN)
                val lines = revision.items.mapNotNull { item -> access.random(random)?.let { item.itemId to it } }.toMap()
                // Any papers at all: the plan must still list only a FULL item's readable ones.
                val papers =
                    revision.papers
                        .filter { random.nextBoolean() }
                        .map { it.paperId }
                        .toSet()
                val view = Visibility(lines, papers)
                val recused = lines.keys.filter { random.nextInt(4) == 0 }.toSet()
                val narrowedLines =
                    lines.mapValues { (item, line) ->
                        if (item in recused && line == LineAccess.FULL) listOf(LineAccess.TITLE, LineAccess.HIDDEN).random(random) else line
                    }
                val narrowedPapers = papers.filter { paper -> revision.papers.single { it.paperId == paper }.itemId !in recused }.toSet()
                val pages =
                    revision.papers
                        .filter { it.pages == null && random.nextBoolean() }
                        .associate { it.fileVersionId to random.nextInt(1, MAX_PAGES) }
                Case(revision, view, pages, recused, Visibility(narrowedLines, narrowedPapers, recused))
            }

        /** A UUID from the property's random source, so a failing case can be replayed from its seed. */
        fun id(random: Random): UUID = UUID(random.nextLong(), random.nextLong())

        fun revision(random: Random): BookRevision {
            val sections =
                (1..random.nextInt(1, 5)).map { BookSection(id(random), "Section ${id(random)}", random.nextBoolean()) }
            var number = 0
            val items =
                sections.flatMap { section ->
                    (0 until random.nextInt(0, 6)).map {
                        number++
                        val level = LEVELS.random(random).id
                        BookItem(id(random), section.sectionId, null, "$number", "Item ${id(random)}", level)
                    }
                }
            val papers =
                items.flatMap { item ->
                    (0 until random.nextInt(0, 4)).map {
                        BookPaper(
                            paperId = id(random),
                            itemId = item.itemId,
                            fileId = id(random),
                            fileVersionId = id(random),
                            title = "Paper ${id(random)}",
                            pages = if (random.nextBoolean()) random.nextInt(1, MAX_PAGES) else null,
                            classificationId = LEVELS.random(random).id,
                        )
                    }
                }
            return BookRevision(
                meetingId = id(random),
                revisionId = id(random),
                number = 1,
                publishedAt = Instant.parse("2026-03-01T04:00:00Z"),
                committee = "Board Risk Committee",
                label = "BRC 3/2026",
                startsAt = Instant.parse("2026-03-03T04:00:00Z"),
                endsAt = Instant.parse("2026-03-03T06:00:00Z"),
                zone = ZoneId.of("Asia/Dhaka"),
                mode = MeetingMode.IN_PERSON,
                place = "Board room",
                classificationId = LEVELS.first().id,
                sections = sections,
                items = items,
                papers = papers,
            )
        }
    }
}
