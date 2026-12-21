package com.memo.common.cache

/**
 * One `LISTEN` channel on the node's shared listener connection ([PgNotificationListener], ADR-0020, ADR-0079). The cache
 * channel is handled here in `common`; other modules (the live channel) implement this, so `common` depends on none of them.
 *
 * Both calls run on the listener's own thread: they must not block on a socket or open a transaction.
 */
interface NotificationChannelHandler {
    /** The channel name, a lower-case identifier (it goes into `LISTEN` as it is). */
    val channel: String

    /** A notification on [channel]. A payload that cannot be read is dropped here; nothing may be thrown past this call. */
    fun onNotification(payload: String)

    /** The connection was (re)opened: anything sent while it was down is lost, so the handler starts over. */
    fun onConnected()
}

/** The cache channel: evicts on every notification, and flushes every cache on each (re)connect (ADR-0020). */
internal class CacheChannelHandler(
    private val caches: TenantCaches,
) : NotificationChannelHandler {
    override val channel: String = CacheInvalidation.CHANNEL

    override fun onNotification(payload: String) {
        CacheMessage.decode(payload)?.let { caches.evict(it.cache, it.tenant, it.key) }
    }

    override fun onConnected() = caches.evictAll()
}
