package com.memo.book.job

import com.memo.book.compile.BookLimits
import com.memo.book.compile.BookPlan
import com.memo.book.plan.BookPlanner
import com.memo.book.store.BookBuilds
import com.memo.book.store.BookLeases
import com.memo.book.store.BookState
import com.memo.book.store.BookStore
import com.memo.book.store.BuildRow
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.tenancy.TenantSettings
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * A meeting's compile run (design E01 §3.2), one execution of `book-compile`: it takes the meeting's lease (or comes back
 * in [LEASE_WAIT] while another run holds it), puts books a dead run left COMPILING back to PENDING (one more attempt),
 * then goes through the PENDING and WAITING books, the officers' first, then by readers: a book whose papers still wait
 * for their PDF renditions is WAITING (for at most [RENDITION_WAIT] from its plan, then those papers are "could not be
 * included"), the others are compiled ([BookBuilder]), two at a time ([WORKERS]). It answers when to run again: [POLL]
 * while a book waits, a failed book's backoff, or null when nothing is left, or when a newer plan's run follows this one.
 * Nothing is compiled for a cancelled or unpublished meeting (the planner skips its books).
 */
@Component
class BookRuns(
    private val transactions: TenantTransactions,
    private val store: BookStore,
    private val builds: BookBuilds,
    private val leases: BookLeases,
    private val planner: BookPlanner,
    private val builder: BookBuilder,
    private val spool: BookSpool,
    private val settings: TenantSettings,
    private val clock: Clock,
) {
    /** Runs the compile of [meetingId] for plan sequence [seq]; the delay before the next step, or null when done. */
    fun run(
        meetingId: UUID,
        seq: Int,
    ): Duration? {
        val before = inTenant { store.meeting(meetingId) }
        val holder = "book-compile:${UUID.randomUUID()}"
        val now = clock.instant()
        return when {
            // A newer plan scheduled its own run, which takes over.
            before == null || before.planSeq > seq -> null

            !inTenant { leases.take(meetingId, holder, now, now.plus(BookBuilder.LEASE)) } -> LEASE_WAIT

            else -> leased(meetingId, seq, holder)
        }
    }

    /** The run with the lease held: compile, give the lease back, and come back unless a newer run follows. */
    private fun leased(
        meetingId: UUID,
        seq: Int,
        holder: String,
    ): Duration? {
        val next =
            try {
                compile(meetingId, holder)
            } catch (_: LeaseLost) {
                // Another run took the meeting over after this one's lease expired: it finishes the work.
                null
            } finally {
                inTenant { leases.release(meetingId, holder) }
            }
        val after = inTenant { store.meeting(meetingId) }
        return next.takeUnless { after != null && after.planSeq > seq }
    }

    private fun compile(
        meetingId: UUID,
        holder: String,
    ): Duration? {
        // A cancelled or unpublished meeting: nothing of it moves but to SKIPPED, which the planner does (design §1.3).
        val order = inTenant { planner.compileOrder(meetingId) } ?: return null
        val (queue, limits) =
            inTenant {
                // Books left COMPILING by a dead run: this run holds the lease, so no live run has them.
                builds.queue(meetingId).filter { it.state == BookState.COMPILING }.forEach(builder::recover)
                builds.queue(meetingId) to limits()
            }
        val rank = { row: BuildRow -> order.indexOf(row.contentKey).takeIf { it >= 0 } ?: order.size }
        val run = CompileRun(meetingId, holder, spool.open(), limits, SPOOL_BYTES)
        try {
            return Worklist(run, queue.sortedBy(rank)).drain()
        } finally {
            spool.close(run.dir)
        }
    }

    /**
     * The run's books in order, worked through by the run's own thread and, when there is more than one, by [WORKERS] - 1
     * helpers bound to the same tenant and actor: two books of a meeting compile at once (still within the node's
     * [BookBuilder.PERMITS]), so every view of a meeting is READY within twice its first book (design §5). The run's own
     * thread takes the first book (the officers'). A book that asks the run to stop (the node is busy) stops every worker;
     * the first failure of any worker is the run's, once all have finished.
     */
    private inner class Worklist(
        private val run: CompileRun,
        rows: List<BuildRow>,
    ) {
        private val rows = ConcurrentLinkedQueue(rows)
        private val stopped = AtomicBoolean(false)
        private val next = AtomicReference<Duration?>(null)
        private val failure = AtomicReference<Throwable?>(null)

        /** Works through the books; the shortest wait any of them asked for, or null. */
        fun drain(): Duration? {
            val first = rows.poll() ?: return null
            val tenant = TenantContext.current()
            val actor = ActorContext.current()
            val helpers =
                if (rows.isEmpty()) {
                    emptyList()
                } else {
                    (1 until WORKERS).map { n ->
                        Thread.ofPlatform().name("book-compile-helper-$n").start {
                            TenantContext.call(tenant) { ActorContext.call(actor) { work(null) } }
                        }
                    }
                }
            work(first)
            helpers.forEach(Thread::join)
            failure.get()?.let { throw it }
            return next.get()
        }

        @Suppress("TooGenericExceptionCaught")
        private fun work(first: BuildRow?) {
            try {
                var row = first ?: rows.poll()
                while (row != null && !stopped.get()) {
                    val step = step(run, row)
                    step.after?.let { after ->
                        next.accumulateAndGet(after) { a, b ->
                            if (a == null ||
                                b == null
                            ) {
                                a ?: b
                            } else {
                                minOf(a, b)
                            }
                        }
                    }
                    if (step.stop) stopped.set(true)
                    row = rows.poll()
                }
            } catch (e: Throwable) {
                stopped.set(true)
                failure.compareAndSet(null, e)
            }
        }
    }

    /** One book of the run: wait, compile, or leave for later; when it asks to be looked at again. */
    private fun step(
        run: CompileRun,
        row: BuildRow,
    ): Step {
        val now = clock.instant()
        val due = due(row)?.takeIf { it.isAfter(now) }
        return if (due != null) Step(Duration.between(now, due)) else attempt(run, row, now)
    }

    /** A book that is due: WAITING while its papers' renditions are, else compiled. */
    private fun attempt(
        run: CompileRun,
        row: BuildRow,
        now: Instant,
    ): Step {
        val (plan, waiting) =
            inTenant {
                val plan = BookPlan.parse(builds.plan(row.id))
                plan to builder.fetcher.waiting(plan.papers.map { it.fileVersionId }.distinct())
            }
        val waitUntil = row.plannedAt.plus(RENDITION_WAIT)
        if (waiting.isNotEmpty() && waitUntil.isAfter(now)) {
            if (row.state == BookState.PENDING) inTenant { builds.move(row.id, row.version, BookState.PENDING, BookState.WAITING) }
            return Step(minOf(POLL, Duration.between(now, waitUntil)))
        }
        val pending = if (row.state == BookState.WAITING) resumed(row) else row
        return when (val outcome = pending?.let { builder.build(run, it, plan) } ?: BuildOutcome.Done) {
            BuildOutcome.Done -> Step(null)
            BuildOutcome.Busy -> Step(BUSY, stop = true)
            is BuildOutcome.Retry -> Step(outcome.after)
        }
    }

    /** A WAITING book whose wait is over, PENDING again; null when another run moved it meanwhile. */
    private fun resumed(row: BuildRow): BuildRow? =
        row
            .takeIf { inTenant { builds.move(it.id, it.version, BookState.WAITING, BookState.PENDING) } }
            ?.copy(state = BookState.PENDING, version = row.version + 1)

    /** What a book asks of the run: to be looked at again [after] (null: not for its sake), and whether the run stops. */
    private data class Step(
        val after: Duration?,
        val stop: Boolean = false,
    )

    /** When a book that failed before may be tried again (its last start plus its backoff); null for a fresh one. */
    private fun due(row: BuildRow): Instant? =
        row.startedAt?.takeIf { row.attempts > 0 && row.state == BookState.PENDING }?.plus(BookBuilder.backoff(row.attempts))

    /** The tenant's limits: its page cap (`book.pages.max`, 500 to 5,000; 3,000 when unset or out of range). */
    private fun limits(): BookLimits =
        BookLimits(
            maxPages =
                settings
                    .get(PAGES_SETTING)
                    ?.value
                    ?.toIntOrNull()
                    ?.takeIf { it in BookLimits.MIN_MAX_PAGES..BookLimits.MAX_MAX_PAGES } ?: BookLimits.DEFAULT_MAX_PAGES,
        )

    private fun <T> inTenant(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)

    companion object {
        /** The tenant setting of the page cap per book (design E01 §3.3). */
        const val PAGES_SETTING = "book.pages.max"

        /** The run comes back this much later when another run holds the lease. */
        val LEASE_WAIT: Duration = Duration.ofSeconds(30)

        /** How often a run looks again at books waiting for renditions. */
        val POLL: Duration = Duration.ofSeconds(30)

        /** The run comes back this much later when the node compiles as many books as it may. */
        val BUSY: Duration = Duration.ofSeconds(30)

        /** How long a book waits for its papers' PDF renditions, from its plan. */
        val RENDITION_WAIT: Duration = Duration.ofHours(2)

        /** Books of one meeting compiled at once by its run. */
        const val WORKERS = 2

        /** The most a run's spool may hold (design E01 §3.3). */
        const val SPOOL_BYTES: Long = 2L shl 30
    }
}
