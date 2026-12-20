package com.memo.book.api

import com.memo.audit.AuditLog
import com.memo.book.job.BookCompileScheduler
import com.memo.book.plan.BookPlanner
import com.memo.book.plan.PlanOutcome
import com.memo.book.store.BookBuilds
import com.memo.book.store.BookReads
import com.memo.book.store.BookState
import com.memo.book.store.BookStore
import com.memo.common.tenant.TenantContext
import com.memo.common.web.refuseIf
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * "Compile again" (design E01 §4, threat model D2): plans the meeting again and puts its FAILED wanted books back to
 * PENDING with their attempts from 0, then asks for a compile run. 409 `NOTHING_TO_COMPILE` when every wanted book is
 * READY or on its way. Audited `book.compile.requested` (ids and counts). Inside the tenant transaction of a secretary or
 * `forums.manage` that [BookAccess] let through.
 */
@Component
class BookCompileRequests(
    private val planner: BookPlanner,
    private val store: BookStore,
    private val reads: BookReads,
    private val builds: BookBuilds,
    private val compiles: BookCompileScheduler,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    /** The books put back to PENDING. */
    fun compile(meetingId: UUID): Int {
        val outcome = planner.plan(meetingId)
        refuseIf(outcome !is PlanOutcome.Planned, NOTHING_TO_COMPILE) { NOTHING }
        val planned = outcome as PlanOutcome.Planned
        val reset =
            reads
                .of(meetingId)
                .filter { it.contentKey in planned.wanted && it.state == BookState.FAILED }
                .count { builds.move(it.id, it.version, BookState.FAILED, BookState.PENDING, attempts = 0) }
        refuseIf(reset == 0 && !planned.changed, NOTHING_TO_COMPILE) { NOTHING }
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
                    "planned" to planned.added + planned.revived,
                    "planSeq" to seq,
                ),
        )
        return reset
    }

    companion object {
        const val NOTHING_TO_COMPILE = "NOTHING_TO_COMPILE"
        private const val NOTHING = "Every book is ready or on its way: there is nothing to compile again."
    }
}
