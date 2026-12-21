package com.memo.book.copy

import com.memo.book.job.BookBuilder
import com.memo.book.job.BookSpool
import com.memo.book.job.BuildOutcome
import com.memo.book.job.LeaseLost
import com.memo.book.job.RunStep
import com.memo.book.job.Workers
import com.memo.book.store.BookStore
import com.memo.book.store.CopyBuildRow
import com.memo.book.store.CopyBuilds
import com.memo.book.store.CopyLeases
import com.memo.book.store.CopyState
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.meeting.BookSources
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * A meeting's copy run (E02 design §3.2), one execution of `book-copy`: it takes the meeting's copy lease (or comes back
 * in [LEASE_WAIT] while another run holds it), puts copies a dead run left MAKING back to PENDING (one more attempt),
 * then makes the PENDING copies of READY books, the officers' first, then by book, two at a time ([WORKERS]) within the
 * node's [CopyBuilder.PERMITS], renewing the lease after each. Copies issued while it runs are made by it too, so a burst
 * of issues (one per book made READY) is one run. It answers when to run again: a failed copy's backoff, [BUSY] when the
 * node makes as many copies as it may, or null when nothing is left, or when a newer issue's run follows this one.
 */
@Component
class CopyRuns(
    private val transactions: TenantTransactions,
    private val store: BookStore,
    private val builds: CopyBuilds,
    private val leases: CopyLeases,
    private val sources: BookSources,
    private val builder: CopyBuilder,
    private val outcomes: CopyOutcomes,
    private val spool: BookSpool,
    private val clock: Clock,
) {
    /** Runs the copies of [meetingId] for copy sequence [seq]; the delay before the next step, or null when done. */
    fun run(
        meetingId: UUID,
        seq: Int,
    ): Duration? {
        val before = inTenant { store.meeting(meetingId) }
        val holder = "book-copy:${UUID.randomUUID()}"
        val now = clock.instant()
        return when {
            // A newer issue scheduled its own run, which takes over.
            before == null || before.copySeq > seq -> null

            !inTenant { leases.take(meetingId, holder, now, now.plus(BookBuilder.LEASE)) } -> LEASE_WAIT

            else -> leased(meetingId, seq, holder)
        }
    }

    /** The run with the lease held: make the copies, give the lease back, and come back unless a newer run follows. */
    private fun leased(
        meetingId: UUID,
        seq: Int,
        holder: String,
    ): Duration? {
        val next =
            try {
                make(meetingId, holder)
            } catch (_: LeaseLost) {
                // Another run took the meeting over after this one's lease expired: it finishes the work.
                null
            } finally {
                inTenant { leases.release(meetingId, holder) }
            }
        val after = inTenant { store.meeting(meetingId) }
        return next.takeUnless { after != null && after.copySeq > seq }
    }

    /** Makes the meeting's PENDING copies, and those issued meanwhile, until none is left or one asks to wait. */
    private fun make(
        meetingId: UUID,
        holder: String,
    ): Duration? {
        val officers =
            inTenant {
                // Copies left MAKING by a dead run: this run holds the lease, so no live run has them.
                builds.queue(meetingId).filter { it.state == CopyState.MAKING }.forEach(outcomes::recover)
                sources.officers(meetingId)
            }
        val order = compareByDescending<CopyBuildRow> { it.userId in officers }.thenBy { it.bookId }.thenBy { it.id }
        val run = CopyRun(meetingId, holder, spool.open(), SPOOL_BYTES)
        val tried = HashSet<UUID>()
        try {
            while (true) {
                val queue = inTenant { builds.queue(meetingId) }.filter { it.state == CopyState.PENDING && tried.add(it.id) }
                if (queue.isEmpty()) return null
                Workers.drain(queue.sortedWith(order), WORKERS, "book-copy") { step(run, it) }?.let { return it }
            }
        } finally {
            spool.close(run.dir)
        }
    }

    /** One copy of the run: wait for its backoff, or make it; then the lease is renewed. */
    private fun step(
        run: CopyRun,
        row: CopyBuildRow,
    ): RunStep {
        val now = clock.instant()
        val due = due(row)?.takeIf { it.isAfter(now) }
        if (due != null) return RunStep(Duration.between(now, due))
        val outcome = builder.build(run, row)
        if (!inTenant { leases.renew(run.meetingId, run.holder, clock.instant().plus(BookBuilder.LEASE)) }) throw LeaseLost()
        return when (outcome) {
            BuildOutcome.Done -> RunStep(null)
            BuildOutcome.Busy -> RunStep(BUSY, stop = true)
            is BuildOutcome.Retry -> RunStep(outcome.after)
        }
    }

    /** When a copy that failed before may be tried again (its last start plus its backoff); null for a fresh one. */
    private fun due(row: CopyBuildRow): Instant? = row.startedAt?.takeIf { row.attempts > 0 }?.plus(BookBuilder.backoff(row.attempts))

    private fun <T> inTenant(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)

    companion object {
        /** The run comes back this much later when another run holds the lease. */
        val LEASE_WAIT: Duration = Duration.ofSeconds(30)

        /** The run comes back this much later when the node makes as many copies as it may. */
        val BUSY: Duration = Duration.ofSeconds(30)

        /** Copies of one meeting made at once by its run. */
        const val WORKERS = 2

        /** The most a run's spool may hold (the books fetched and the copies in the making). */
        const val SPOOL_BYTES: Long = 2L shl 30
    }
}
