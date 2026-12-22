package com.memo.book.copy

import com.memo.audit.AuditLog
import com.memo.book.compile.BookPlan
import com.memo.book.plan.BookPlanner
import com.memo.book.store.BookCopies
import com.memo.book.store.BookReads
import com.memo.book.store.BookRow
import com.memo.book.store.BookState
import com.memo.book.store.BookStore
import com.memo.book.store.CopyRow
import com.memo.book.store.CopyState
import com.memo.book.store.NewChange
import com.memo.book.store.NewCopy
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What one issue of a meeting's copies did: copies added, wanted again and skipped; [seq] is the copy sequence after it. */
data class IssueOutcome(
    val seq: Int,
    val added: Int,
    val revived: Int,
    val skipped: Int,
) {
    val changed: Boolean get() = added + revived + skipped > 0

    companion object {
        val NONE = IssueOutcome(0, 0, 0, 0)
    }
}

/**
 * Issues a meeting's copies (E02 design §3.1), in the tenant transaction of the `book-plan` job or of the `book-copy-issue`
 * job a [com.memo.book.BookReady] asks for, with the meeting's planning row locked: every reader whose key now names a
 * READY book they have no copy of gets one (PENDING, or their SKIPPED one wanted again), with the change from the book of
 * their latest READY copy in this meeting (computed once per pair, from the two stored plans, [BookDiff]); PENDING and
 * FAILED copies nobody wants now are SKIPPED. A cancelled or unpublished meeting wants none. An issue that changed a copy
 * bumps the copy sequence, asks for a copy run and is audited (`book.copies.issued`, ids and counts only).
 */
@Component
class CopyPlanner(
    private val store: BookStore,
    private val planner: BookPlanner,
    private val copies: BookCopies,
    private val reads: BookReads,
    private val runs: CopyScheduler,
    private val audit: AuditLog,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    fun issue(meetingId: UUID): IssueOutcome {
        val ready = store.books(meetingId).filter { it.state == BookState.READY }
        val existing = copies.of(meetingId)
        // Never planned, or nothing READY and nothing to skip: nothing to issue (and no lock taken).
        val idle = ready.isEmpty() && existing.none { it.state in BookCopies.SKIPPABLE }
        return if (idle) IssueOutcome.NONE else locked(meetingId)
    }

    /**
     * The issue with the meeting's planning row locked; the books and copies are read again after the lock (PR #409 review
     * B-S4), so an issue that waited for a plan or another issue works from what they left.
     */
    private fun locked(meetingId: UUID): IssueOutcome {
        store.lockMeeting(meetingId)
        val ready = store.books(meetingId).filter { it.state == BookState.READY }
        val existing = copies.of(meetingId)
        val readers = planner.readers(meetingId)
        val byKey = ready.associateBy { it.contentKey }
        // Each reader's wanted book now: the READY book of their key (none while it compiles).
        val wanted =
            readers
                ?.byKey
                ?.entries
                ?.flatMap { (key, users) -> byKey[key]?.let { book -> users.map { it to book } }.orEmpty() }
                ?.toMap()
                .orEmpty()
        val issue = Issue(meetingId, readers?.revision ?: 0, existing, clock.instant().truncatedTo(ChronoUnit.MICROS))
        val outcome = issue.apply(wanted)
        if (!outcome.changed) return outcome
        val seq = copies.bump(meetingId)
        runs.schedule(TenantContext.current().value, meetingId, seq)
        issued(meetingId, outcome.copy(seq = seq))
        return outcome.copy(seq = seq)
    }

    /** One issue's work on the meeting's [existing] copies, at [now], for the latest revision [revision]. */
    private inner class Issue(
        private val meetingId: UUID,
        private val revision: Int,
        private val existing: List<CopyRow>,
        private val now: Instant,
    ) {
        private val byReader = existing.groupBy { it.userId }
        private val changes = HashMap<Pair<UUID?, UUID>, UUID?>()
        private val plans = HashMap<UUID, BookPlan>()

        fun apply(wanted: Map<UUID, BookRow>): IssueOutcome {
            val fresh = ArrayList<NewCopy>()
            var revived = 0
            wanted.forEach { (user, book) ->
                val own = byReader[user].orEmpty().firstOrNull { it.bookId == book.id }
                // A copy they have in any other state stays as it is (a FAILED one is asked for again by an officer).
                if (own == null) {
                    fresh += NewCopy(ids.next(), meetingId, book.id, user, changeFor(user, book), revision, now)
                } else if (own.state == CopyState.SKIPPED && copies.revive(own.id, own.version, changeFor(user, book), revision, now)) {
                    revived++
                }
            }
            val added = copies.insert(fresh)
            val skipped =
                existing.count { copy ->
                    copy.state in BookCopies.SKIPPABLE && wanted[copy.userId]?.id != copy.bookId && copies.skip(copy.id, copy.version)
                }
            return IssueOutcome(0, added, revived, skipped)
        }

        /** The change of [user]'s move to [book]: from the book of their latest READY copy; null for a first copy. */
        private fun changeFor(
            user: UUID,
            book: BookRow,
        ): UUID? {
            val from =
                byReader[user]
                    .orEmpty()
                    .filter { it.state == CopyState.READY && it.bookId != book.id }
                    .maxByOrNull { checkNotNull(it.madeAt) }
                    ?.bookId ?: return null
            return changes.getOrPut(from to book.id) {
                copies.change(meetingId, from, book.id) ?: run {
                    val change = BookDiff.of(plan(from), plan(book.id))
                    copies.insert(NewChange(ids.next(), meetingId, from, book.id, change.json(), change.itemsChanged, now))
                }
            }
        }

        private fun plan(bookId: UUID): BookPlan = plans.getOrPut(bookId) { reads.plan(bookId) }
    }

    private fun issued(
        meetingId: UUID,
        outcome: IssueOutcome,
    ) = audit.record(
        "book.copies.issued",
        "meeting",
        meetingId.toString(),
        after =
            mapOf(
                "meetingId" to meetingId.toString(),
                "copySeq" to outcome.seq,
                "new" to outcome.added,
                "revived" to outcome.revived,
                "skipped" to outcome.skipped,
            ),
    )
}
