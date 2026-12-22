package com.memo.book.api

import com.memo.book.plan.BookReaders
import com.memo.book.store.BookReads
import com.memo.book.store.CopyReads
import com.memo.book.store.CopyState
import com.memo.book.store.CopyViewRow
import com.memo.meeting.BookSources
import org.springframework.stereotype.Component
import java.util.UUID

/** What the status says of copies (E02 design §4): together, per READY book, their state, and the caller's own READY copy. */
data class CopyProgress(
    val overall: CopyCountsResponse,
    val byBook: Map<UUID, CopyCountsResponse>,
    val state: BookCopiesState,
    val mine: UUID?,
)

/** A READY copy an officer may open: its file version, and what the open's audit names. */
data class ServedCopy(
    val copyId: UUID,
    val meetingId: UUID,
    val bookId: UUID,
    val ownerId: UUID,
    val code: String?,
    val fileVersionId: UUID,
)

/**
 * The officers' reads of copies (E02 design §4), inside a tenant transaction for an officer that [BookAccess] let through:
 * the copies' progress over the readers of READY books, someone's copy and their older versions, and the copy to stream.
 * Older copies follow the serving rule ([BookAccess.servesCopy], invariant 6). Ids, states, codes and counts: no title.
 */
@Component
class CopyViews(
    private val copies: CopyReads,
    private val reads: BookReads,
    private val sources: BookSources,
) {
    /**
     * The copies wanted now, one per reader whose key names a READY book ([ready], key to book id), and where each stands;
     * a copy not issued yet, or SKIPPED and wanted again, is pending.
     */
    fun progress(
        meetingId: UUID,
        readers: BookReaders?,
        ready: Map<String, UUID>,
        callerId: UUID,
    ): CopyProgress {
        val rows = copies.of(meetingId).filter { it.state != CopyState.SKIPPED }.associateBy { it.userId to it.bookId }
        val wanted =
            readers
                ?.byKey
                .orEmpty()
                .flatMap { (key, users) -> ready[key]?.let { book -> users.map { it to book } }.orEmpty() }
        val overall = counts(wanted.map { rows[it]?.state })
        val state =
            when {
                overall.wanted == 0 -> BookCopiesState.NONE
                overall.pending + overall.making > 0 -> BookCopiesState.MAKING
                overall.failed > 0 -> BookCopiesState.PARTLY_FAILED
                else -> BookCopiesState.READY
            }
        val mine =
            wanted
                .firstOrNull { it.first == callerId }
                ?.let { rows[it] }
                ?.takeIf { it.state == CopyState.READY }
                ?.id
        return CopyProgress(
            overall = overall,
            byBook = wanted.groupBy({ it.second }, { rows[it]?.state }).mapValues { (_, states) -> counts(states) },
            state = state,
            mine = mine,
        )
    }

    /**
     * [userId]'s copy of their book now ([bookId], null while it is not planned), and their older READY copies that the
     * serving rule lets [officer] open, newest first.
     */
    fun of(
        meetingId: UUID,
        officer: BookOfficer,
        userId: UUID,
        bookId: UUID?,
    ): Pair<CopyResponse?, List<CopyVersionResponse>> {
        val theirs = copies.of(meetingId).filter { it.userId == userId }
        val current = bookId?.let { book -> theirs.firstOrNull { it.bookId == book } }
        val older = theirs.filter { it.state == CopyState.READY && it.bookId != bookId }
        val versions =
            if (older.isEmpty()) {
                emptyList()
            } else {
                val plans = reads.plans(older.map { it.bookId }.toSet())
                val ownerView = if (userId == officer.userId) officer.own else sources.viewOf(meetingId, userId)
                older
                    .filter {
                        BookAccess.servesCopy(
                            plans.getValue(it.bookId),
                            ownerView,
                            officer.own,
                            officer.recused,
                            userId == officer.userId,
                        )
                    }.sortedByDescending { it.madeAt }
                    .map { CopyVersionResponse(it.id, it.builtForRevision, it.issuedAt) }
            }
        return current?.let { CopyResponse(it.id, it.state.name, it.code) } to versions
    }

    /** Copy [copyId] of [meetingId] to stream to [officer]: READY and served by the rule ([BookAccess.servesCopy]), else 404. */
    fun servable(
        meetingId: UUID,
        officer: BookOfficer,
        copyId: UUID,
    ): ServedCopy {
        val copy =
            copies.one(meetingId, copyId)?.takeIf { it.state == CopyState.READY && it.fileVersionId != null }
                ?: throw BookNotFoundException("copy")
        if (!serves(meetingId, officer, copy)) throw BookNotFoundException("copy")
        return ServedCopy(copy.id, meetingId, copy.bookId, copy.userId, copy.code, checkNotNull(copy.fileVersionId))
    }

    private fun serves(
        meetingId: UUID,
        officer: BookOfficer,
        copy: CopyViewRow,
    ): Boolean {
        val own = copy.userId == officer.userId
        // Someone else's copy: refused before their view is read for a recused officer.
        if (!own && officer.recused) return false
        val ownerView = if (own) officer.own else sources.viewOf(meetingId, copy.userId)
        return BookAccess.servesCopy(reads.plan(copy.bookId), ownerView, officer.own, officer.recused, own)
    }

    private fun counts(states: List<CopyState?>): CopyCountsResponse =
        CopyCountsResponse(
            wanted = states.size,
            ready = states.count { it == CopyState.READY },
            making = states.count { it == CopyState.MAKING },
            pending = states.count { it == null || it == CopyState.PENDING },
            failed = states.count { it == CopyState.FAILED },
        )
}
