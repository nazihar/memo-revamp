package com.memo.live.internal

import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Duration

/**
 * The live channel's install settings (`memo.live.*`, design E07 §7–§8; measured and tuned in T5). [enabled] is an install
 * switch, not a tenant setting: whether a proxy lets the stream through is a fact of the network. Off, `/api/v1/live`
 * answers 404 and the clients poll.
 */
@Suppress("MagicNumber") // the defaults of design E07 §7, each overridable
@ConfigurationProperties("memo.live")
data class LiveProperties(
    val enabled: Boolean = true,
    /** Streams on one node; the next gets 503 with `Retry-After`. */
    val maxStreams: Int = 2_000,
    /** Streams of one user on one node; the next one replaces the oldest (`bye REPLACED`). */
    val maxStreamsPerUser: Int = 10,
    val heartbeat: Duration = Duration.ofSeconds(20),
    /** How long a stream lives before `bye LIFETIME` (± [lifetimeJitter]); reconnecting re-checks the session and topics. */
    val lifetime: Duration = Duration.ofMinutes(5),
    val lifetimeJitter: Duration = Duration.ofSeconds(30),
    /** A write blocked this long means the client is gone: the stream leaves the hub. */
    val writeTimeout: Duration = Duration.ofSeconds(10),
    /** How often the publisher sends its queue. */
    val flushInterval: Duration = Duration.ofMillis(50),
) {
    init {
        require(maxStreams > 0 && maxStreamsPerUser > 0) { "memo.live caps must be positive" }
        require(!heartbeat.isNegative && !heartbeat.isZero && heartbeat < lifetime) {
            "memo.live.heartbeat must be shorter than the lifetime"
        }
        require(lifetimeJitter < lifetime) { "memo.live.lifetime-jitter must be shorter than the lifetime" }
    }
}
