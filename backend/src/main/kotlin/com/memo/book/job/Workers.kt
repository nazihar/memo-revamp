package com.memo.book.job

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import java.time.Duration
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** What one piece of a run's work asks of the run: to be looked at again [after] (null: not for its sake), and whether the run stops. */
data class RunStep(
    val after: Duration?,
    val stop: Boolean = false,
)

/**
 * A run's work in order, done by the run's own thread and, when there is more than one piece, by `workers - 1` helpers
 * bound to the same tenant and actor (the compile run's books, E01 T3; the copy run's copies, E02 T2). The run's own
 * thread takes the first piece (the officers'). A piece that asks the run to stop (the node is busy) stops every worker;
 * the first failure of any worker is the run's, once all have finished.
 */
internal object Workers {
    /** Works through [items] with [workers] threads; the shortest wait any piece asked for, or null. */
    fun <T : Any> drain(
        items: List<T>,
        workers: Int,
        name: String,
        step: (T) -> RunStep,
    ): Duration? = Worklist(items, step).drain(workers, name)

    private class Worklist<T : Any>(
        items: List<T>,
        private val step: (T) -> RunStep,
    ) {
        private val queue = ConcurrentLinkedQueue(items)
        private val stopped = AtomicBoolean(false)
        private val next = AtomicReference<Duration?>(null)
        private val failure = AtomicReference<Throwable?>(null)

        fun drain(
            workers: Int,
            name: String,
        ): Duration? {
            val first = queue.poll() ?: return null
            val tenant = TenantContext.current()
            val actor = ActorContext.current()
            val helpers =
                if (queue.isEmpty()) {
                    emptyList()
                } else {
                    (1 until workers).map { n ->
                        Thread.ofPlatform().name("$name-helper-$n").start {
                            TenantContext.call(tenant) { ActorContext.call(actor) { work(null) } }
                        }
                    }
                }
            work(first)
            helpers.forEach(Thread::join)
            failure.get()?.let { throw it }
            return next.get()
        }

        /** The shorter of two waits, either of which may be none. */
        private fun shorter(
            a: Duration?,
            b: Duration?,
        ): Duration? = if (a == null || b == null) a ?: b else minOf(a, b)

        @Suppress("TooGenericExceptionCaught")
        private fun work(first: T?) {
            try {
                var item = first ?: queue.poll()
                while (item != null && !stopped.get()) {
                    val result = step(item)
                    result.after?.let { after -> next.accumulateAndGet(after, ::shorter) }
                    if (result.stop) stopped.set(true)
                    item = queue.poll()
                }
            } catch (e: Throwable) {
                stopped.set(true)
                failure.compareAndSet(null, e)
            }
        }
    }
}
