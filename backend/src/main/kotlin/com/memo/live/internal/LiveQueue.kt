package com.memo.live.internal

import com.memo.live.LiveMessage
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * A stream's bounded queue (design E07 §1.1, threat model D3). A hint replaces an unsent one with the same key, keeping its
 * place; when [capacity] distinct hints wait, the queue is cleared and one [LiveFrame.Resync] takes their place, so a slow
 * client costs at most [capacity] entries. A [LiveFrame.Bye] goes out before anything still waiting, and nothing is accepted
 * after it.
 */
internal class LiveQueue(
    private val capacity: Int = CAPACITY,
) {
    enum class Offer { QUEUED, FOLDED, OVERFLOWED, CLOSED }

    private val lock = ReentrantLock()
    private val ready = lock.newCondition()
    private val pending = LinkedHashMap<Any, LiveFrame>()
    private var bye: LiveFrame.Bye? = null
    private var closed = false

    fun offer(message: LiveMessage): Offer =
        lock.withLock {
            val key = message.foldKey
            when {
                closed -> {
                    Offer.CLOSED
                }

                key in pending -> {
                    pending[key] = LiveFrame.Hint(message)
                    Offer.FOLDED
                }

                pending.size >= capacity -> {
                    resyncLocked()
                    Offer.OVERFLOWED
                }

                else -> {
                    pending[key] = LiveFrame.Hint(message)
                    ready.signal()
                    Offer.QUEUED
                }
            }
        }

    /** Drops what waits and asks the client to refetch everything instead. */
    fun resync() = lock.withLock { if (!closed) resyncLocked() }

    /** Ends the stream with [frame]; false if it was already ending. */
    fun close(frame: LiveFrame.Bye): Boolean =
        lock.withLock {
            if (closed) return false
            closed = true
            bye = frame
            ready.signal()
            true
        }

    /** The next frame, waiting at most [timeoutNanos]; null when nothing came. */
    fun take(timeoutNanos: Long): LiveFrame? =
        lock.withLock {
            var remaining = timeoutNanos
            while (bye == null && pending.isEmpty() && remaining > 0) remaining = ready.awaitNanos(remaining)
            bye?.let { return it.also { bye = null } }
            val first = pending.keys.firstOrNull() ?: return null
            pending.remove(first)
        }

    val size: Int get() = lock.withLock { pending.size }

    private fun resyncLocked() {
        pending.clear()
        pending[LiveFrame.Resync] = LiveFrame.Resync
        ready.signal()
    }

    companion object {
        const val CAPACITY = 64
    }
}
