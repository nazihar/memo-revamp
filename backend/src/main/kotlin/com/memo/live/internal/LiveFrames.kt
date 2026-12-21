package com.memo.live.internal

import com.memo.live.LiveMessage
import com.memo.live.LiveTopicType
import java.security.SecureRandom
import java.util.UUID
import java.util.random.RandomGenerator

/** Why a stream ends with `bye` (design E07 §1.2). The client reconnects after `retryMs`. */
enum class ByeReason {
    LIFETIME,
    SHUTDOWN,
    SESSION_ENDED,
    REPLACED,
}

/** What a stream's writer sends, besides the opening and the heartbeat. */
internal sealed interface LiveFrame {
    data class Hint(
        val message: LiveMessage,
    ) : LiveFrame

    /** Something was missed (the listener reconnected, the queue overflowed): refetch every live query. */
    data object Resync : LiveFrame

    data class Bye(
        val reason: ByeReason,
        val retryMs: Long,
    ) : LiveFrame
}

/**
 * The event-stream text (WHATWG HTML §9.2). Every event has a `data:` line, because a browser drops an event without one;
 * so the heartbeat is an event too, not a comment (`EventSource` never shows comments to the page, and the client must see
 * the heartbeat to fall back to polling when a proxy holds the stream back).
 */
internal object LiveText {
    /** A comment that pushes the first bytes past proxies and browsers that buffer the start of a response. */
    private const val PADDING_BYTES = 2_048
    private const val EMPTY = "{}"

    fun opening(
        streamId: UUID,
        topics: Collection<LiveTopicType>,
        heartbeatMs: Long,
        lifetimeMs: Long,
        retryMs: Long,
    ): String {
        val names = topics.distinct().joinToString(",", "[", "]") { "\"${it.wire}\"" }
        val hello = "{\"streamId\":\"$streamId\",\"topics\":$names,\"heartbeatMs\":$heartbeatMs,\"lifetimeMs\":$lifetimeMs}"
        return ":" + " ".repeat(PADDING_BYTES) + "\n\nretry: $retryMs\n\n" + event("hello", hello)
    }

    fun heartbeat(): String = event("heartbeat", EMPTY)

    fun of(frame: LiveFrame): String =
        when (frame) {
            is LiveFrame.Hint -> event(frame.message.kind.wire, frame.message.body())
            LiveFrame.Resync -> event("resync", EMPTY)
            is LiveFrame.Bye -> event("bye", "{\"reason\":\"${frame.reason}\",\"retryMs\":${frame.retryMs}}")
        }

    private fun event(
        name: String,
        data: String,
    ) = "event: $name\ndata: $data\n\n"
}

/**
 * The random spreads of design E07 §7–§8, so that many clients do not come back at the same moment (a reconnect storm after
 * a deploy, or every stream of a meeting opened in the same minute reaching its lifetime together).
 */
internal class LiveJitter(
    private val random: RandomGenerator = SecureRandom(),
) {
    /** The `retry:` field: how long the browser waits before it reconnects after an error. */
    fun reconnectMs(): Long = random.nextLong(RECONNECT_MIN_MS, RECONNECT_MAX_MS + 1)

    /** `bye SHUTDOWN`: the node's streams come back spread over 20 s. */
    fun shutdownRetryMs(): Long = random.nextLong(SHUTDOWN_MIN_MS, SHUTDOWN_MAX_MS + 1)

    /** `bye LIFETIME` and `bye REPLACED`: soon; the lifetimes are spread already. */
    fun soonRetryMs(): Long = random.nextLong(SOON_MIN_MS, SOON_MAX_MS + 1)

    /** `Retry-After` on 503, in whole seconds. */
    fun retryAfterSeconds(): Long = random.nextLong(SHUTDOWN_MIN_MS / MS_PER_S, SHUTDOWN_MAX_MS / MS_PER_S + 1)

    /** A lifetime of [base] ± [spread]. */
    fun lifetimeMs(
        base: Long,
        spread: Long,
    ): Long = if (spread <= 0) base else base + random.nextLong(-spread, spread + 1)

    companion object {
        const val RECONNECT_MIN_MS = 2_000L
        const val RECONNECT_MAX_MS = 20_000L
        const val SHUTDOWN_MIN_MS = 1_000L
        const val SHUTDOWN_MAX_MS = 20_000L
        const val SOON_MIN_MS = 250L
        const val SOON_MAX_MS = 2_000L
        private const val MS_PER_S = 1_000L
    }
}
