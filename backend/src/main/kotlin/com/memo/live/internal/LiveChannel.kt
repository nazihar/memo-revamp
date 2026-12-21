package com.memo.live.internal

import com.memo.common.cache.NotificationChannelHandler
import com.memo.live.LiveDecoded
import com.memo.live.LiveMessage
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component

/**
 * The live channel on the node's shared listener connection (ADR-0079): each payload is read strictly and handed to the
 * hub, which routes it by tenant and topic. Any database role can `NOTIFY` on any channel, so a payload that cannot be read
 * is dropped with a warning and a counter, and only its reason is logged, never the payload (threat model T1, I5). A
 * reconnect resyncs every stream, because notifications sent while it was down are lost.
 */
@Component
internal class LiveChannel(
    private val hub: LiveHub,
    private val meters: MeterRegistry,
) : NotificationChannelHandler {
    private val log = LoggerFactory.getLogger(javaClass)

    override val channel: String = CHANNEL

    override fun onNotification(payload: String) {
        when (val decoded = LiveMessage.decode(payload)) {
            is LiveDecoded.Accepted -> {
                hub.dispatch(decoded.message)
            }

            is LiveDecoded.Rejected -> {
                meters.counter("memo.live.rejected", "reason", decoded.reason).increment()
                log.warn("Dropped a live notification that is not well formed ({})", decoded.reason)
            }
        }
    }

    override fun onConnected() = hub.resyncAll()

    companion object {
        const val CHANNEL = "memo_live"
    }
}
