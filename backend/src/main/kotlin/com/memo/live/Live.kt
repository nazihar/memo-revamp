package com.memo.live

/**
 * Publishes hints to the browsers that hold a stream on the message's topic, on every node (ADR-0079).
 *
 * Inside a transaction the hint is queued when it commits, and never when it rolls back; outside one it is queued at once.
 * A batching publisher per node sends the queue every 50 ms, outside any business transaction, so business commits never
 * take `NOTIFY`'s lock for a hint. A hint may be lost if the node dies in that window: the clients' safety refetch covers it.
 */
interface Live {
    fun publish(message: LiveMessage)
}
