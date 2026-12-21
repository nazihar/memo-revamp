package com.memo.book.api

import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanPlaceholder
import com.memo.book.copy.BookChange
import com.memo.book.copy.ChangedLine
import com.memo.book.store.BookReads
import com.memo.book.store.CopyReads
import com.memo.book.store.CopyState
import com.memo.meeting.BookSources
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * "What changed in revision n" for the officers (E02 design §4): the copies issued for revision n (not SKIPPED), grouped
 * by their move (the previous book to the new one, or a first copy), with each group's change. Titles come from the new
 * book's plan, only when that book is within the officer's view (invariant 5, threat model I1); an officer recused from
 * an item gets counts only (I5). Inside a tenant transaction for an officer that [BookAccess] let through.
 */
@Component
class BookChangeReads(
    private val copies: CopyReads,
    private val reads: BookReads,
    private val sources: BookSources,
) {
    fun changes(
        meetingId: UUID,
        officer: BookOfficer,
        revision: Int,
    ): BookChangesResponse {
        if (revision !in sources.publications(meetingId).keys) throw BookNotFoundException("revision")
        val issued = copies.of(meetingId).filter { it.state != CopyState.SKIPPED && it.issuedForRevision == revision }
        val changes = copies.changes(issued.mapNotNull { it.changeId }.toSet())
        val groups = issued.groupBy { it.changeId to it.bookId }
        val plans = if (officer.recused) emptyMap() else reads.plans(groups.keys.map { it.second }.toSet())
        val renewed = issued.map { it.userId }.toSet()
        return BookChangesResponse(
            meetingId = meetingId,
            revision = revision,
            newVersionFor = renewed.size,
            unchanged = (sources.readers(meetingId) - renewed).size,
            groups =
                groups
                    .map { (move, copies) ->
                        val (changeId, toBookId) = move
                        val change = changeId?.let { changes.getValue(it) }
                        group(
                            toBookId,
                            change?.fromBookId,
                            copies.size,
                            change?.let { BookChange.parse(it.summary) },
                            plans[toBookId],
                            officer,
                        )
                    }.sortedWith(compareByDescending<BookChangeGroupResponse> { it.readers }.thenBy { it.toBookId }),
            countsOnly = officer.recused,
        )
    }

    private fun group(
        toBookId: UUID,
        fromBookId: UUID?,
        readers: Int,
        change: BookChange?,
        plan: BookPlan?,
        officer: BookOfficer,
    ): BookChangeGroupResponse {
        val summary = change ?: BookChange.NONE
        val titles = plan?.takeIf { officer.mayOpen(it) }?.let(::titles).orEmpty()
        return BookChangeGroupResponse(
            toBookId = toBookId,
            fromBookId = fromBookId,
            readers = readers,
            itemsChanged = summary.itemsChanged,
            items = summary.items.map { item(it, titles) }.takeUnless { officer.recused },
            removed = summary.removed,
            details = summary.details,
        )
    }

    private fun item(
        line: ChangedLine,
        titles: Map<UUID, String?>,
    ) = BookChangedItemResponse(
        number = line.number,
        oldNumber = line.oldNumber,
        title = titles[line.itemId],
        flags = line.flags.sorted().map { it.name },
        papersRemoved = line.papersRemoved,
    )

    /** The titles the plan prints, by item (null for a "Restricted item" placeholder). */
    private fun titles(plan: BookPlan): Map<UUID, String?> =
        plan.sections.flatMap { it.lines }.associate { line ->
            line.itemId to
                when (line) {
                    is PlanItem -> line.title
                    is PlanPlaceholder -> line.title
                }
        }
}
