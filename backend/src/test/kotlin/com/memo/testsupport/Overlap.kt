package com.memo.testsupport

import com.memo.common.tenant.TenantDsl
import org.jooq.impl.DSL
import java.sql.Connection
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/** What two overlapping transactions answered, and whether the second waited for a lock the first held. */
data class Overlapped<A, B>(
    val first: Result<A>,
    val second: Result<B>,
    val waited: Boolean,
)

/**
 * Two transactions overlapping the same way on every run, with no sleep (RecordAtCloseIT's interleaving, shared): [run]
 * starts the first on a thread of its own, which calls [Hold.here] inside its transaction once it has done what it holds;
 * then it starts the second on another thread, and lets the first go on (and commit) only when the database shows the
 * second waiting for it (`pg_blocking_pids`), or once the second has finished without waiting. What the first does after
 * [Hold.here] (a probe with `NOWAIT`, say) runs while the second waits.
 */
object Overlap {
    const val WAIT_SECONDS = 60L

    /** The first transaction's point of overlap. */
    class Hold internal constructor(
        private val held: CountDownLatch,
        private val release: CountDownLatch,
        private val pid: AtomicInteger,
    ) {
        /** In the first transaction (through [dsl]): holds it here until the second waits for it or has finished. */
        fun here(dsl: TenantDsl) {
            pid.set(checkNotNull(dsl.current().fetchValue(DSL.field("pg_backend_pid()", Int::class.java))))
            held.countDown()
            check(release.await(WAIT_SECONDS, TimeUnit.SECONDS)) { "the first transaction was never released" }
        }
    }

    fun <A, B> run(
        first: (Hold) -> A,
        second: () -> B,
    ): Overlapped<A, B> {
        val pool = Executors.newFixedThreadPool(2)
        try {
            val held = CountDownLatch(1)
            val release = CountDownLatch(1)
            val pid = AtomicInteger()
            val a = pool.submit<Result<A>> { runCatching { first(Hold(held, release, pid)) }.also { held.countDown() } }
            check(held.await(WAIT_SECONDS, TimeUnit.SECONDS)) { "the first transaction is not held" }
            if (a.isDone) return Overlapped(a.get(), Result.failure(IllegalStateException("not run: the first failed")), false)
            val b = pool.submit<Result<B>> { runCatching(second) }
            val waited = AtomicBoolean(false)
            OwnerJdbc.connect { c ->
                val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(WAIT_SECONDS)
                while (!b.isDone && !waited.get()) {
                    waited.set(waitingFor(c, pid.get()))
                    check(System.nanoTime() < deadline) { "the second transaction neither waited nor finished" }
                    Thread.onSpinWait()
                }
            }
            release.countDown()
            return Overlapped(a.get(WAIT_SECONDS, TimeUnit.SECONDS), b.get(WAIT_SECONDS, TimeUnit.SECONDS), waited.get())
        } finally {
            pool.shutdownNow()
        }
    }

    /** Whether some session is waiting for a lock that backend [pid] holds. */
    private fun waitingFor(
        c: Connection,
        pid: Int,
    ): Boolean =
        c.prepareStatement("select exists (select 1 from pg_stat_activity where ? = any (pg_blocking_pids(pid)))").use { st ->
            st.setInt(1, pid)
            st.executeQuery().use { it.next() && it.getBoolean(1) }
        }
}
