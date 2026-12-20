package com.memo.book.api

import com.memo.book.compile.BookPlan
import com.memo.book.plan.BookPlanner
import com.memo.book.plan.BookReaders
import com.memo.book.store.BookReads
import com.memo.book.store.BookState
import com.memo.book.store.BookStatusRow
import com.memo.book.store.BookStore
import com.memo.common.web.FieldProblem
import com.memo.meeting.BookSources
import org.springframework.stereotype.Component
import java.time.Clock
import java.util.UUID

/** A READY book an officer may open: its file version, and what the open's audit names. */
data class ServedBook(
    val bookId: UUID,
    val meetingId: UUID,
    val contentKey: String,
    val fileVersionId: UUID,
    val asUser: UUID?,
)

/**
 * The officers' reads of a meeting's board book (design E01 §4), inside a tenant transaction for an officer that
 * [BookAccess] let through: the status of the books the meeting's readers want now (readers' keys are computed, never
 * stored, §3.1), someone's book now (the preview "as"), and the book to stream. Ids, states and counts only: no title.
 */
@Component
class BookStatusReads(
    private val planner: BookPlanner,
    private val sources: BookSources,
    private val store: BookStore,
    private val reads: BookReads,
    private val access: BookAccess,
    private val copyViews: CopyViews,
    private val gaps: BookGaps,
    private val clock: Clock,
) {
    fun status(
        meetingId: UUID,
        officer: BookOfficer,
    ): BookStatusResponse {
        val readers = planner.readers(meetingId)
        val planError = store.meeting(meetingId)?.planError?.name
        val rows = reads.of(meetingId).filter { it.state != BookState.SKIPPED }.associateBy { it.contentKey }
        val wanted = readers?.byKey.orEmpty()
        val mine = readers?.keyOf(officer.userId)
        val wantedRows = wanted.keys.mapNotNull { rows[it] }
        val plans = reads.plans(wantedRows.filter { it.state == BookState.READY || it.state == BookState.WAITING }.map { it.id })
        val ready = wantedRows.filter { it.state == BookState.READY }
        val copies = copyViews.progress(meetingId, readers, ready.associate { it.contentKey to it.id }, officer.userId)
        val books =
            wanted
                .mapNotNull { (key, users) ->
                    rows[key]?.let { version(it, users, officer, key == mine, plans[it.id], copies.byBook[it.id]) }
                }.sortedWith(compareByDescending<BookVersionResponse> { it.mine }.thenByDescending { it.readers })
        val planning = wanted.keys.any { it !in rows }
        val unavailable =
            gaps.unavailable(ready.filter { it.unavailablePapers > 0 }.associate { it.id to plans.getValue(it.id) }, officer)
        return BookStatusResponse(
            meetingId = meetingId,
            revision = readers?.revision,
            state = overall(readers, books, planning, planError),
            pagesDone = books.sumOf { it.pagesDone },
            pagesTotal = books.sumOf { it.pages },
            books = books,
            myBookId = mine?.let { rows[it]?.id },
            planError = planError,
            mayCompile = officer.manages,
            mayPreview = !officer.recused,
            copies = copies.overall,
            copiesState = copies.state,
            myCopyId = copies.mine,
            waitingPapers = gaps.waitingPapers(wantedRows.filter { it.state == BookState.WAITING }.mapNotNull { plans[it.id] }),
            unavailablePapers = unavailable.count,
            unavailable = unavailable.readable,
            pageCap = gaps.pageCap(),
            checkedAt = clock.instant(),
        )
    }

    /** [userId]'s book now, for an officer recused from no item; 422 `NOT_IN_AUDIENCE` for someone the meeting is not for. */
    fun asUser(
        meetingId: UUID,
        officer: BookOfficer,
        userId: UUID,
    ): BookAsResponse {
        access.requireUnrecused(officer)
        val key = keyOfReader(meetingId, userId) ?: throw notInAudience()
        val row = reads.of(meetingId).firstOrNull { it.contentKey == key && it.state != BookState.SKIPPED }
        val (copy, versions) = copyViews.of(meetingId, officer, userId, row?.id)
        return BookAsResponse(userId, row?.id, row?.let { stateOf(it.state) } ?: BookStateView.PLANNING, copy, versions)
    }

    /**
     * Book [bookId] of [meetingId] to stream to [officer]: READY and within their own view, else 404. With [asUser] (the
     * preview "as"), it must also be that reader's book now, and the officer recused from no item (403 `RECUSED`).
     */
    fun servable(
        meetingId: UUID,
        officer: BookOfficer,
        bookId: UUID,
        asUser: UUID?,
    ): ServedBook {
        if (asUser != null) access.requireUnrecused(officer)
        val row =
            reads.one(meetingId, bookId)?.takeIf { it.state == BookState.READY && officer.mayOpen(reads.plan(it.id)) }
                ?: throw BookNotFoundException("book")
        if (asUser != null && keyOfReader(meetingId, asUser) != row.contentKey) throw BookNotFoundException("book")
        return ServedBook(row.id, meetingId, row.contentKey, checkNotNull(row.fileVersionId), asUser)
    }

    /** The key of [userId]'s book now, or null when they do not read the meeting. */
    private fun keyOfReader(
        meetingId: UUID,
        userId: UUID,
    ): String? = if (userId in sources.readers(meetingId)) planner.keyOf(meetingId, userId) else null

    private fun version(
        row: BookStatusRow,
        users: List<UUID>,
        officer: BookOfficer,
        mine: Boolean,
        plan: BookPlan?,
        copies: CopyCountsResponse?,
    ): BookVersionResponse {
        val ready = row.state == BookState.READY
        return BookVersionResponse(
            bookId = row.id,
            state = stateOf(row.state),
            pages = row.pagesTotal,
            pagesDone = if (ready) row.pagesTotal else row.pagesDone,
            builtForRevision = row.builtForRevision,
            readers = users.size,
            readerIds = users.sorted().takeUnless { officer.recused },
            unavailablePapers = row.unavailablePapers,
            error = row.error,
            mayOpen = ready && plan != null && officer.mayOpen(plan),
            mine = mine,
            copies = copies?.takeIf { ready },
        )
    }

    private fun overall(
        readers: BookReaders?,
        books: List<BookVersionResponse>,
        planning: Boolean,
        planError: String?,
    ): BookOverallState {
        val states = books.map { it.state }.toSet()
        return when {
            readers == null -> BookOverallState.NONE
            planError != null -> BookOverallState.FAILED
            BookStateView.PENDING in states || BookStateView.COMPILING in states -> BookOverallState.COMPILING
            planning || books.isEmpty() -> BookOverallState.PLANNING
            BookStateView.WAITING in states -> BookOverallState.WAITING
            states == setOf(BookStateView.FAILED) -> BookOverallState.FAILED
            BookStateView.FAILED in states -> BookOverallState.PARTLY_FAILED
            else -> BookOverallState.READY
        }
    }

    private fun stateOf(state: BookState): BookStateView =
        when (state) {
            BookState.PENDING -> BookStateView.PENDING
            BookState.WAITING -> BookStateView.WAITING
            BookState.COMPILING -> BookStateView.COMPILING
            BookState.READY -> BookStateView.READY
            BookState.FAILED -> BookStateView.FAILED
            BookState.SKIPPED -> BookStateView.PLANNING
        }

    private fun notInAudience() =
        BookRejectedException(listOf(FieldProblem("userId", NOT_IN_AUDIENCE, "Choose someone the meeting is for.")))

    companion object {
        const val NOT_IN_AUDIENCE = "NOT_IN_AUDIENCE"
    }
}
