package com.memo.book.copy

import com.memo.book.compile.BookCover
import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanLine
import com.memo.book.compile.PlanPlaceholder

/**
 * What changed from a reader's previous book's plan to their new one (E02 design §3.3), pure. Lines are matched by item,
 * papers by paper. Everything named comes from [to]: from [from] only counts and old numbers are read, so a summary never
 * shows more than the reader's current view (invariant 5). With no [from] (a first copy) nothing is flagged.
 */
object BookDiff {
    fun of(
        from: BookPlan?,
        to: BookPlan,
    ): BookChange {
        if (from == null) return BookChange.NONE
        val before = from.sections.flatMap { it.lines }.associateBy { it.itemId }
        val after = to.sections.flatMap { it.lines }
        val items = after.mapNotNull { line -> changed(before[line.itemId], line) }
        val kept = after.mapTo(HashSet()) { it.itemId }
        return BookChange(items, before.keys.count { it !in kept }, details(from.cover, to.cover))
    }

    private fun changed(
        old: PlanLine?,
        new: PlanLine,
    ): ChangedLine? = if (old == null) ChangedLine(new.itemId, new.number, setOf(ChangeFlag.ADDED)) else compare(old, new)

    private fun compare(
        old: PlanLine,
        new: PlanLine,
    ): ChangedLine? {
        val flags = mutableSetOf<ChangeFlag>()
        var papersRemoved = 0
        when {
            old is PlanPlaceholder && new is PlanItem -> {
                flags += ChangeFlag.NOW_IN_BOOK
            }

            old is PlanItem && new is PlanPlaceholder -> {
                flags += ChangeFlag.NOW_PLACEHOLDER
            }

            old is PlanItem && new is PlanItem -> {
                papersRemoved = papers(old, new, flags)
            }
        }
        if (retitled(old, new)) flags += ChangeFlag.RETITLED
        val moved = old.number != new.number
        if (moved) flags += ChangeFlag.MOVED
        return if (flags.isEmpty()) null else ChangedLine(new.itemId, new.number, flags, old.number.takeIf { moved }, papersRemoved)
    }

    /** Adds the paper flags of an item in both books; returns how many of its papers left. */
    private fun papers(
        old: PlanItem,
        new: PlanItem,
        flags: MutableSet<ChangeFlag>,
    ): Int {
        val before = old.papers.associateBy { it.paperId }
        new.papers.forEach { paper ->
            val was = before[paper.paperId]
            when {
                was == null -> flags += ChangeFlag.PAPER_ADDED
                was.fileVersionId != paper.fileVersionId -> flags += ChangeFlag.PAPER_REPLACED
            }
        }
        val kept = new.papers.mapTo(HashSet()) { it.paperId }
        val removed = before.keys.count { it !in kept }
        if (removed > 0) flags += ChangeFlag.PAPER_REMOVED
        return removed
    }

    private fun retitled(
        old: PlanLine,
        new: PlanLine,
    ): Boolean {
        val before = title(old)
        val after = title(new)
        return before != null && after != null && before != after
    }

    private fun title(line: PlanLine): String? =
        when (line) {
            is PlanItem -> line.title
            is PlanPlaceholder -> line.title
        }

    private fun details(
        from: BookCover,
        to: BookCover,
    ): Boolean =
        from.startsAt != to.startsAt ||
            from.endsAt != to.endsAt ||
            from.zone != to.zone ||
            from.mode != to.mode ||
            from.place != to.place
}
