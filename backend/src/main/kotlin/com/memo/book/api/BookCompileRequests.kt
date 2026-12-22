package com.memo.book.api

import com.memo.audit.AuditLog
import com.memo.book.copy.CopyScheduler
import com.memo.book.job.BookCompileScheduler
import com.memo.book.plan.BookPlanner
import com.memo.book.plan.PlanOutcome
import com.memo.book.store.BookBuilds
import com.memo.book.store.BookCopies
import com.memo.book.store.BookReads
import com.memo.book.store.BookState
import com.memo.book.store.BookStore
import com.memo.book.store.CopyBuilds
import com.memo.book.store.CopyReads
import com.memo.book.store.CopyState
import com.memo.common.tenant.TenantContext
import com.memo.common.web.refuseIf
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What "Compile again" put back in line: books and copies. */
data class CompileRequested(
    val books: Int,
    val copies: Int,
)

/**
 * "Compile again" (design E01 §4, E02 §4, threat model D2): plans the meeting again and puts its FAILED wanted books back
 * to PENDING with their attempts from 0, then asks for a compile run; and puts the FAILED copies still wanted (the copy
 * of the READY book a reader's key names now) back to PENDING, then asks for a copy run. A wanted book or copy still on
 * its way gets a new run too, in case its run was dropped or died (PR #409 review B-S2). 409 `NOTHING_TO_COMPILE` when
 * every wanted book and copy is READY. Audited `book.compile.requested` (ids and counts). Inside the tenant
 * transaction of a secretary or `forums.manage` that [BookAccess] let through.
 */
@Component
class BookCompileRequests(
    private val planner: BookPlanner,
    private val store: BookStore,
    private val reads: BookReads,
    private val builds: BookBuilds,
    private val compiles: BookCompileScheduler,
    private val copyReads: CopyReads,
    private val copyBuilds: CopyBuilds,
    private val copies: BookCopies,
    private val copyRuns: CopyScheduler,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    fun compile(meetingId: UUID): CompileRequested {
        val outcome = planner.plan(meetingId)
        refuseIf(outcome !is PlanOutcome.Planned, NOTHING_TO_COMPILE) { NOTHING }
        val planned = outcome as PlanOutcome.Planned
        val wanted = reads.of(meetingId).filter { it.contentKey in planned.wanted }
        val reset =
            wanted
                .filter { it.state == BookState.FAILED }
                .count { builds.move(it.id, it.version, BookState.FAILED, BookState.PENDING, attempts = 0) }
        // A wanted book still on its way may be stuck (its run dropped or dead, PR #409 review B-S2): a new run is asked for.
        val unready = wanted.count { it.state in BookBuilds.QUEUED }
        val (copiesReset, copiesUnready) = resetCopies(meetingId)
        refuseIf(reset + copiesReset + unready + copiesUnready == 0 && !planned.changed, NOTHING_TO_COMPILE) { NOTHING }
        // A new plan sequence, so a run that is under way runs again at its end and the new run is not a duplicate.
        val seq =
            if (planned.changed) {
                planned.seq
            } else {
                store.planned(meetingId, changed = true, error = null, now = clock.instant().truncatedTo(ChronoUnit.MICROS))
            }
        compiles.schedule(TenantContext.current().value, meetingId, seq)
        audit.record(
            "book.compile.requested",
            "meeting",
            meetingId.toString(),
            after =
                mapOf(
                    "meetingId" to meetingId.toString(),
                    "booksReset" to reset,
                    "copiesReset" to copiesReset,
                    "planned" to planned.added + planned.revived,
                    "planSeq" to seq,
                ),
        )
        return CompileRequested(reset, copiesReset)
    }

    /**
     * The FAILED copies still wanted, PENDING again with their attempts from 0 (E02 design §1.3), and a copy run asked for
     * when there were any, or when a wanted copy is still PENDING or MAKING (its run may be stuck, PR #409 review B-S2; the
     * meeting's planning row is locked by the plan above). How many were reset, and how many were on their way.
     */
    private fun resetCopies(meetingId: UUID): Pair<Int, Int> {
        val open = copyReads.of(meetingId).filter { it.state in OPEN_COPIES }
        if (open.isEmpty()) return 0 to 0
        val ready = reads.of(meetingId).filter { it.state == BookState.READY }.associate { it.contentKey to it.id }
        val wanted =
            planner
                .readers(meetingId)
                ?.byKey
                .orEmpty()
                .flatMap { (key, users) -> ready[key]?.let { book -> users.map { it to book } }.orEmpty() }
                .toSet()
        val mine = open.filter { (it.userId to it.bookId) in wanted }
        val reset =
            mine
                .filter { it.state == CopyState.FAILED }
                .count { copyBuilds.move(it.id, it.version, CopyState.FAILED, CopyState.PENDING, attempts = 0) }
        val unready = mine.count { it.state != CopyState.FAILED }
        if (reset > 0 || unready > 0) copyRuns.schedule(TenantContext.current().value, meetingId, copies.bump(meetingId))
        return reset to unready
    }

    companion object {
        const val NOTHING_TO_COMPILE = "NOTHING_TO_COMPILE"
        private const val NOTHING = "Every book and copy is ready: there is nothing to compile again."
        private val OPEN_COPIES = setOf(CopyState.FAILED, CopyState.PENDING, CopyState.MAKING)
    }
}
