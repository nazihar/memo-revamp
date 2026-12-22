package com.memo.book.api

import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanLine
import com.memo.book.compile.PlanPlaceholder
import com.memo.book.copy.BookChange
import com.memo.book.plan.BookPlanner
import com.memo.book.plan.ReaderBook
import com.memo.book.store.BookReads
import com.memo.book.store.BookState
import com.memo.book.store.BookStatusRow
import com.memo.book.store.CopyReads
import com.memo.book.store.CopyState
import com.memo.book.store.CopyViewRow
import com.memo.book.store.LinePlace
import com.memo.meeting.LineAccess
import com.memo.meeting.Visibility
import org.springframework.stereotype.Component
import java.util.UUID

/** A member's own served copy (E03 T4) with its book, and whether it is the copy of their book now ([current]). */
data class OwnCopy(
    val copy: CopyViewRow,
    val book: BookStatusRow,
    val current: Boolean,
) {
    /** The copy to stream (the download), with what its audit names. */
    fun served(meetingId: UUID): ServedCopy =
        ServedCopy(copy.id, meetingId, copy.bookId, copy.userId, copy.code, checkNotNull(copy.fileVersionId))
}

/**
 * The members' board book (E03 design §3, §4.3), inside a tenant transaction for someone [BookAccess] let see the meeting:
 * their book now (`mine`), a copy's detail, and the copy to stream. Members read only their own copies: their current one
 * (the copy of the book their key names now, ADR-0078) and earlier ones the serving rule still serves
 * ([BookAccess.servesCopy]); anything else is 404. Officers keep E02's reach ([CopyViews]). Every answer is built from the
 * copy's own book, which is its owner's view: an item's id only for a line they see as an item or a title, and change
 * titles from that book's plan (ADR-0078 invariant 5).
 */
@Component
class MyBookReads(
    private val planner: BookPlanner,
    private val reads: BookReads,
    private val copies: CopyReads,
    private val copyViews: CopyViews,
    private val policies: BookPolicies,
) {
    /**
     * [userId]'s book of [meetingId] (design §1.1): NONE when they do not read it or it has no published revision;
     * READY with their current copy once it is READY, else PREPARING (a FAILED copy too); with their earlier versions.
     */
    fun mine(
        meetingId: UUID,
        userId: UUID,
    ): MyBookResponse {
        val policy = policies.of(meetingId)
        val reader = planner.readerOf(meetingId, userId) ?: return MyBookResponse(MyBookState.NONE, null, emptyList(), policy)
        val books = reads.of(meetingId).associateBy { it.id }
        val book = books.values.firstOrNull { it.contentKey == reader.key && it.state == BookState.READY }
        val ready = copies.of(meetingId, userId).filter { it.state == CopyState.READY && it.fileVersionId != null }
        val current = book?.let { b -> ready.firstOrNull { it.bookId == b.id } }
        val plans = reads.plans(ready.map { it.bookId }.toSet())
        val versions =
            ready
                .filter { it.id != current?.id && serves(plans.getValue(it.bookId), reader.view) }
                .sortedByDescending { it.madeAt }
                .map { CopyVersionResponse(it.id, it.builtForRevision, it.issuedAt) }
        val copy = current?.let { detail(it, books, plans.getValue(it.bookId), reader.view, current = true) }
        return MyBookResponse(if (copy == null) MyBookState.PREPARING else MyBookState.READY, copy, versions, policy)
    }

    /** Copy [copyId] of [meetingId] with its items map and what changed, for its owner or an officer E02 lets open it; else 404. */
    fun detail(
        meetingId: UUID,
        caller: BookReader,
        copyId: UUID,
    ): CopyDetailResponse {
        val (copy, owner) = served(meetingId, caller, copyId)
        val books = reads.of(meetingId).associateBy { it.id }
        val current = owner != null && books[copy.bookId]?.contentKey == owner.key
        return detail(copy, books, reads.plan(copy.bookId), owner?.view, current)
    }

    /** Copy [copyId] of [meetingId] to stream to [caller]: their own served copy, or one E02 lets an officer open; else 404. */
    fun servable(
        meetingId: UUID,
        caller: BookReader,
        copyId: UUID,
    ): ServedCopy {
        val officer = caller.officer
        if (officer != null) return copyViews.servable(meetingId, officer, copyId)
        val (copy, _) = served(meetingId, caller, copyId)
        return ServedCopy(copy.id, meetingId, copy.bookId, copy.userId, copy.code, checkNotNull(copy.fileVersionId))
    }

    /**
     * READY copy [copyId] of [meetingId] that [caller] may open, and its owner's book now (null when they no longer read
     * the meeting): an officer's as E02 ([CopyViews.servable]); anyone else's only their own, while its book is within
     * their view now (invariant 1, threat model S1, I1). Not theirs, not served, or not there: the same 404.
     */
    private fun served(
        meetingId: UUID,
        caller: BookReader,
        copyId: UUID,
    ): Pair<CopyViewRow, ReaderBook?> {
        val officer = caller.officer
        val copy = copies.one(meetingId, copyId)?.takeIf { it.state == CopyState.READY && it.fileVersionId != null }
        if (officer != null && copy != null) {
            copyViews.servable(meetingId, officer, copyId)
            return copy to planner.readerOf(meetingId, copy.userId)
        }
        // Someone else's copy: refused before anything of its owner is read.
        val own = copy?.takeIf { it.userId == caller.userId }?.let { planner.readerOf(meetingId, caller.userId) }
        if (copy == null || own == null || !serves(reads.plan(copy.bookId), own.view)) throw BookNotFoundException("copy")
        return copy to own
    }

    /**
     * Copy [copyId] of [meetingId] when it is [userId]'s own, READY and its book within their view now, as [served] has it
     * for a member; with its book and whether it is their current copy (E03 T4: search, print and download, invariants 2
     * and 4). Anyone else's copy, an officer's preview included (threat model E1), or one no longer served: the same 404,
     * before anything of its owner is read.
     */
    fun own(
        meetingId: UUID,
        userId: UUID,
        copyId: UUID,
    ): OwnCopy {
        val copy =
            copies.one(meetingId, copyId)?.takeIf {
                it.state == CopyState.READY && it.fileVersionId != null && it.userId == userId
            }
        val reader = copy?.let { planner.readerOf(meetingId, userId) }
        if (copy == null || reader == null || !serves(reads.plan(copy.bookId), reader.view)) throw BookNotFoundException("copy")
        val book = reads.one(meetingId, copy.bookId) ?: throw BookNotFoundException("copy")
        return OwnCopy(copy, book, current = book.contentKey == reader.key)
    }

    private fun detail(
        copy: CopyViewRow,
        books: Map<UUID, BookStatusRow>,
        plan: BookPlan,
        view: Visibility?,
        current: Boolean,
    ): CopyDetailResponse {
        val places = reads.places(copy.bookId)
        val lines = plan.sections.flatMap { it.lines }
        val shown = lines.filter { shows(it, view) }.map { it.itemId }.toSet()
        return CopyDetailResponse(
            copyId = copy.id,
            revision = copy.builtForRevision,
            issuedAt = copy.issuedAt,
            pages = books[copy.bookId]?.pagesTotal ?: 0,
            code = copy.code,
            current = current,
            items = lines.map { line(it, places[it.itemId], it.itemId in shown) },
            changes = copy.changeId?.let { changes(it, lines.associateBy { line -> line.itemId }, places, shown, books) },
        )
    }

    private fun line(
        line: PlanLine,
        place: LinePlace?,
        shown: Boolean,
    ) = BookLineResponse(
        number = line.number,
        itemId = line.itemId.takeIf { shown },
        firstPage = place?.firstPage,
        pages = place?.pages ?: 0,
        kind = if (line is PlanItem) BookLineKind.ITEM else BookLineKind.PLACEHOLDER,
    )

    /** What changed into this copy's book (E02's change), with titles and pages from this book only. */
    private fun changes(
        changeId: UUID,
        lines: Map<UUID, PlanLine>,
        places: Map<UUID, LinePlace>,
        shown: Set<UUID>,
        books: Map<UUID, BookStatusRow>,
    ): CopyChangesResponse? {
        val row = copies.changes(listOf(changeId))[changeId] ?: return null
        val change = BookChange.parse(row.summary)
        return CopyChangesResponse(
            fromRevision = row.fromBookId?.let { books[it]?.builtForRevision },
            items =
                change.items.map { changed ->
                    val visible = changed.itemId in shown
                    CopyChangedItemResponse(
                        number = changed.number,
                        itemId = changed.itemId.takeIf { visible },
                        title = lines[changed.itemId]?.takeIf { visible }?.let(::title),
                        flags = changed.flags.sorted().map { it.name },
                        firstPage = places[changed.itemId]?.firstPage,
                        oldNumber = changed.oldNumber,
                        papersRemoved = changed.papersRemoved,
                    )
                },
            removed = change.removed,
            details = change.details,
        )
    }

    private fun title(line: PlanLine): String? =
        when (line) {
            is PlanItem -> line.title
            is PlanPlaceholder -> line.title
        }

    /**
     * Whether [line] names its item to the reader (design §4.3): not a hidden placeholder ("Restricted item"), and a line
     * their view shows as an item or a title now ([view] null: the book's own word only).
     */
    private fun shows(
        line: PlanLine,
        view: Visibility?,
    ): Boolean {
        val titled = line !is PlanPlaceholder || line.title != null
        val access = view?.let { it.lines[line.itemId] }
        return titled && (view == null || access == LineAccess.FULL || access == LineAccess.TITLE)
    }

    /** The serving rule for one's own copy ([BookAccess.servesCopy]): its book within their view now. */
    private fun serves(
        plan: BookPlan,
        view: Visibility,
    ): Boolean = BookAccess.servesCopy(plan, view, view, callerRecused = false, own = true)
}
