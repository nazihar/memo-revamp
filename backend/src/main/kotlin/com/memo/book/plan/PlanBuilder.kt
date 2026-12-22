package com.memo.book.plan

import com.memo.book.compile.BookCover
import com.memo.book.compile.BookPlan
import com.memo.book.compile.BookWords
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanLine
import com.memo.book.compile.PlanPaper
import com.memo.book.compile.PlanPlaceholder
import com.memo.book.compile.PlanSection
import com.memo.common.authz.ClassificationLevelRef
import com.memo.meeting.BookPaper
import com.memo.meeting.BookRevision
import com.memo.meeting.LineAccess
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMode
import com.memo.meeting.Visibility
import java.util.UUID

/** One view's book as planned: its plan, content key, level and estimated length. */
data class PlannedBook(
    val plan: BookPlan,
    val contentKey: String,
    val canonical: String,
    /** The highest level among the meeting and every item and paper the plan carries in full (invariant 4). */
    val classificationId: UUID,
    /** The plan's pages: one each for the cover, the contents, a divider and a placeholder, and each paper's own. */
    val pagesTotal: Int,
)

/**
 * Turns what one person sees of a revision into a book's plan (design E01 §1.1, invariant 1), a pure function of the
 * revision, the view, the papers' page counts and the tenant's levels:
 *  - a section appears when the view sees one of its lines, with its title and "Members only";
 *  - each line the view sees, in agenda order: an item seen in full with the papers the view may read (each pinned to
 *    its version, with its pages: the PDF's own, else its rendition's, else 0, which skips the check), or a placeholder
 *    with the title for a TITLE line or none for a HIDDEN one (a recused line is one of these: one wording for every
 *    reason, decision 3);
 *  - lines the view does not see leave nothing, and no paper outside the view's papers is ever listed.
 */
object PlanBuilder {
    fun plan(
        revision: BookRevision,
        view: Visibility,
        pages: Map<UUID, Int>,
        levels: List<ClassificationLevelRef>,
    ): PlannedBook {
        val papers = revision.papers.groupBy { it.itemId }
        // The levels of what the plan carries in full: the items seen in full and the papers they hold.
        val full = mutableListOf(revision.classificationId)
        val sections =
            revision.sections.mapNotNull { section ->
                val lines =
                    revision.items.filter { it.sectionId == section.sectionId }.mapNotNull { item ->
                        when (view.lines[item.itemId]) {
                            null -> {
                                null
                            }

                            LineAccess.FULL -> {
                                val readable = papers[item.itemId].orEmpty().filter { it.paperId in view.papers }
                                full += item.classificationId
                                full += readable.map { it.classificationId }
                                PlanItem(item.itemId, item.number, item.title, readable.map { paper(it, pages) })
                            }

                            LineAccess.TITLE -> {
                                PlanPlaceholder(item.itemId, item.number, item.title)
                            }

                            LineAccess.HIDDEN -> {
                                PlanPlaceholder(item.itemId, item.number, null)
                            }
                        }
                    }
                lines.takeIf { it.isNotEmpty() }?.let { PlanSection(section.sectionId, section.title, section.membersOnly, it) }
            }
        val level = highest(full, levels)
        // A review room's cover (Phase 5 E09 design §2): "Review room · Closes …" in place of the mode, and its kind.
        val room = revision.kind == MeetingKind.REVIEW
        val plan =
            BookPlan(
                BookCover(
                    committee = revision.committee,
                    label = revision.label,
                    startsAt = revision.startsAt,
                    endsAt = revision.endsAt,
                    zone = revision.zone.id,
                    mode = if (room) BookWords.reviewRoom(revision.endsAt, revision.zone.id) else mode(revision.mode),
                    place = revision.place,
                    classification = level?.name.orEmpty(),
                    kind = if (room) MeetingKind.REVIEW.name else null,
                ),
                sections,
            )
        val canonical = plan.canonical()
        return PlannedBook(plan, plan.contentKey(), canonical, level?.id ?: revision.classificationId, pages(sections))
    }

    /** A readable paper pinned to its version, with the PDF's own pages, else its rendition's, else 0 (no check). */
    private fun paper(
        paper: BookPaper,
        pages: Map<UUID, Int>,
    ) = PlanPaper(paper.paperId, paper.fileVersionId, paper.title, paper.pages ?: pages[paper.fileVersionId] ?: 0)

    /** The level of the highest rank among [ids] (an id the tenant does not have is not counted). */
    private fun highest(
        ids: List<UUID>,
        levels: List<ClassificationLevelRef>,
    ): ClassificationLevelRef? {
        val byId = levels.associateBy { it.id }
        return ids.distinct().mapNotNull { byId[it] }.maxByOrNull { it.rank }
    }

    private fun pages(sections: List<PlanSection>): Int =
        FRONT_PAGES + sections.size +
            sections.flatMap { it.lines }.sumOf { line: PlanLine ->
                when (line) {
                    is PlanPlaceholder -> 1
                    is PlanItem -> line.papers.sumOf { maxOf(it.pages, 1) }
                }
            }

    /** How the cover prints the meeting's mode. */
    private fun mode(mode: MeetingMode): String =
        when (mode) {
            MeetingMode.IN_PERSON -> "In person"
            MeetingMode.ONLINE -> "Online"
            MeetingMode.HYBRID -> "Hybrid"
        }

    /** The cover and (at least) one page of contents. */
    private const val FRONT_PAGES = 2
}
