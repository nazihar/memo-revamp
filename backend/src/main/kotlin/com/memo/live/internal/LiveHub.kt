package com.memo.live.internal

import com.memo.live.LiveKind
import com.memo.live.LiveMessage
import com.memo.live.LiveTopic
import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import org.springframework.stereotype.Component
import java.io.IOException
import java.time.Duration
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** The node takes no more streams (its cap, or it is shutting down): 503 with `Retry-After`. */
internal class LiveFullException(
    val retryAfterSeconds: Long,
) : RuntimeException("live streams full")

/**
 * This node's live streams (design E07 §2, §8): opens them within the caps, hands each message to the streams on its
 * `(tenant, topic)`, and ends them. Never touches the database: messages come from [LiveChannel], already decoded.
 *
 * It stops first among the live parts (the highest phase): new streams get 503, every stream gets `bye SHUTDOWN` with a
 * random retry of 1–20 s, so the clients come back spread out; then the publisher flushes and the listener closes.
 */
@Component
internal class LiveHub(
    private val properties: LiveProperties,
    meters: MeterRegistry,
) : SmartLifecycle {
    private val log = LoggerFactory.getLogger(javaClass)
    private val registry = LiveRegistry()
    private val jitter = LiveJitter()
    private val count = AtomicInteger()
    private val metrics = LiveHubMetrics(meters, registry)

    @Volatile private var running = false

    @Volatile private var watchdog: Thread? = null

    /** The servlet's async timeout: past any stream's lifetime, so the stream always ends first and cleanly. */
    val asyncTimeoutMs: Long get() =
        properties.lifetime
            .plus(properties.lifetimeJitter)
            .plus(ASYNC_MARGIN)
            .toMillis()

    /**
     * The places held on this node: a stream holds one from its open until its writer has ended. Counted, not the registry's
     * size, which drops a moment before the place is given back (`LiveHubTest` reopened in that moment and got 503).
     */
    val size: Int get() = count.get()

    /** The streams open on this node now. */
    val streams: Collection<LiveStream> get() = registry.all()

    /**
     * Opens a stream for [owner] on [topics]: within the caps, it takes the sink from [sink] (which starts the response),
     * registers the stream, writes the opening and starts the writer. The owner's oldest streams beyond their cap get
     * `bye REPLACED`. With a [session], the stream closes when that session ends ([dispatch] of `session.ended`) or reaches
     * its absolute end, whichever comes first.
     *
     * [sessionAlive] is asked once more right after the stream is registered under its session (E07 T4): a session that
     * ended between the caller's read and the registration sent its `session.ended` before the hub could route it here,
     * so the stream says `bye SESSION_ENDED` at once instead of living out its lifetime. A session that ends after this
     * check finds the stream registered; a check that throws counts as an ended session. Once registered, the stream holds
     * a slot until its writer ends; if the opening write throws more than an [IOException], the slot is freed here and the
     * failure goes on to the caller.
     */
    @Suppress("TooGenericExceptionCaught")
    fun open(
        owner: LiveOwner,
        topics: List<LiveTopic>,
        session: LiveSession? = null,
        sessionAlive: () -> Boolean = { true },
        sink: () -> LiveSink,
    ): LiveStream {
        if (!running) refuseWhenFull()
        if (count.incrementAndGet() > properties.maxStreams) {
            count.decrementAndGet()
            refuseWhenFull(full = true)
        }
        val stream =
            runCatching { newStream(owner, topics, session, sink()) }.getOrElse {
                count.decrementAndGet()
                throw it
            }
        registry.add(stream, properties.maxStreamsPerUser).forEach { it.close(ByeReason.REPLACED, jitter.soonRetryMs()) }
        // From here the stream holds a slot: it is either handed to its writer, which always frees it, or freed here.
        try {
            // A check that fails (the database away) counts as an ended session: the stream says bye and the client re-checks.
            if (session != null && !runCatching(sessionAlive).getOrDefault(false)) {
                stream.close(ByeReason.SESSION_ENDED, jitter.soonRetryMs())
            }
            stream.open(properties.lifetime.toMillis(), jitter.reconnectMs())
        } catch (_: IOException) {
            stream.abandon()
        } catch (failure: Exception) {
            stream.abandon()
            finished(stream, LiveStream.GONE)
            throw failure
        }
        metrics.opened.increment()
        log
            .atDebug()
            .addKeyValue("tenant.id", owner.tenant)
            .addKeyValue("user.id", owner.userId)
            .addKeyValue("live.stream", stream.id)
            .log("Live stream opened")
        Thread.ofVirtual().name("live-${stream.id}").start {
            // Whatever ends the writer (a bye, a gone client, a sink throwing more than an IOException), it frees the slot.
            val cause =
                runCatching { stream.run() }.getOrElse { failure ->
                    log
                        .atDebug()
                        .addKeyValue("live.stream", stream.id)
                        .setCause(failure)
                        .log("Live stream failed")
                    LiveStream.GONE
                }
            finished(stream, cause)
        }
        return stream
    }

    /**
     * Hands [message] to the streams of its tenant and topic; returns how many took it. `session.ended` is not handed on:
     * the session's streams say `bye SESSION_ENDED` and close, and the client's reconnect then gets 401 `session-ended`.
     */
    fun dispatch(message: LiveMessage): Int {
        val streams = registry.subscribers(message.tenant, message.topic)
        if (message.kind == LiveKind.SESSION_ENDED) {
            streams.forEach { it.close(ByeReason.SESSION_ENDED, jitter.soonRetryMs()) }
        } else {
            streams.forEach { metrics.offered(it.deliver(message)) }
        }
        return streams.size
    }

    /** Every stream on this node refetches everything (the listener reconnected: notifications may have been lost). */
    fun resyncAll() {
        registry.all().forEach { it.resync() }
        metrics.resyncs.increment()
    }

    override fun start() {
        if (running) return
        running = true
        watchdog = Thread.ofVirtual().name("live-watchdog").start { watch() }
    }

    override fun stop() {
        running = false
        watchdog?.interrupt()
        registry.all().forEach { it.close(ByeReason.SHUTDOWN, jitter.shutdownRetryMs()) }
        val until = System.nanoTime() + STOP_WAIT.toNanos()
        while (registry.size > 0 && System.nanoTime() < until) Thread.sleep(STOP_POLL.toMillis())
    }

    override fun isRunning(): Boolean = running

    /** Stops before the publisher and the listener, and before the web server waits for open requests. */
    override fun getPhase(): Int = SmartLifecycle.DEFAULT_PHASE

    /**
     * Refuses at once when the node is stopping or holds all the streams it can, before the open reads anything (E07 T5):
     * a node taking a restarted node's clients answers their 503s without a database round trip each. [open] checks again.
     */
    fun refuseWhenFull(full: Boolean = count.get() >= properties.maxStreams) {
        if (!running || full) {
            metrics.refused.increment()
            throw LiveFullException(jitter.retryAfterSeconds())
        }
    }

    private fun newStream(
        owner: LiveOwner,
        topics: List<LiveTopic>,
        session: LiveSession?,
        sink: LiveSink,
    ): LiveStream {
        val lifetime =
            TimeUnit.MILLISECONDS.toNanos(
                jitter.lifetimeMs(properties.lifetime.toMillis(), properties.lifetimeJitter.toMillis()),
            )
        val sessionEnds = session?.remaining?.toNanos()?.takeIf { it < lifetime }
        return LiveStream(
            UUID.randomUUID(),
            owner,
            topics,
            sink,
            properties.heartbeat.toNanos(),
            System.nanoTime() + (sessionEnds ?: lifetime),
            if (sessionEnds != null) ByeReason.SESSION_ENDED else ByeReason.LIFETIME,
            jitter,
            session?.key,
        )
    }

    private fun finished(
        stream: LiveStream,
        cause: String,
    ) {
        if (!registry.remove(stream)) return
        count.decrementAndGet()
        metrics.closed(cause)
        log
            .atDebug()
            .addKeyValue("tenant.id", stream.owner.tenant)
            .addKeyValue("live.stream", stream.id)
            .addKeyValue("live.close", cause)
            .log("Live stream closed")
    }

    /** A write blocked past the write timeout means the client is stuck: the stream leaves the hub at once (threat D3). */
    private fun watch() {
        val timeout = properties.writeTimeout.toNanos()
        try {
            while (running) {
                Thread.sleep(WATCH_EVERY.toMillis())
                val now = System.nanoTime()
                registry.all().filter { it.blocked(now, timeout) }.forEach { stream ->
                    stream.abandon()
                    finished(stream, BLOCKED)
                }
            }
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
        }
    }

    private companion object {
        const val BLOCKED = "BLOCKED"
        val ASYNC_MARGIN: Duration = Duration.ofSeconds(30)
        val STOP_WAIT: Duration = Duration.ofSeconds(2)
        val STOP_POLL: Duration = Duration.ofMillis(20)
        val WATCH_EVERY: Duration = Duration.ofSeconds(1)
    }
}

/** The hub's meters (design E07 §7; alerts in T5's runbook). Counts and reasons only, never a payload. */
internal class LiveHubMetrics(
    private val meters: MeterRegistry,
    registry: LiveRegistry,
) {
    val opened: Counter = meters.counter("memo.live.streams.opened")
    val refused: Counter = meters.counter("memo.live.streams.refused")
    val resyncs: Counter = meters.counter("memo.live.resyncs", "cause", "listener")

    init {
        meters.gauge("memo.live.streams", registry) { it.size.toDouble() }
    }

    fun offered(offer: LiveQueue.Offer) = meters.counter("memo.live.messages", "outcome", offer.name.lowercase()).increment()

    fun closed(cause: String) = meters.counter("memo.live.streams.closed", "cause", cause.lowercase()).increment()
}
