package com.memo.live.internal

import com.memo.common.tenant.TenantId
import com.memo.live.LiveMessage
import com.memo.live.LiveTopic
import java.io.IOException
import java.time.Duration
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/** Where a stream's text goes: the servlet response in the app, a list in tests. */
internal interface LiveSink {
    /** Writes and flushes [text]; an [IOException] means the client is gone. */
    @Throws(IOException::class)
    fun write(text: String)

    /** Ends the response. Never throws. */
    fun complete()

    /** [action] runs when the container learns the client is gone before a write does. */
    fun onGone(action: () -> Unit) = Unit
}

/** Whose stream it is: the tenant (from the host) and the signed-in user. */
internal data class LiveOwner(
    val tenant: TenantId,
    val userId: UUID,
)

/** The session a stream belongs to: its [key] (never its id) and how long it has until its absolute end. */
internal data class LiveSession(
    val key: UUID,
    val remaining: Duration,
)

/**
 * One browser tab's stream on this node (design E07 §1.1): its topics, fixed at open; its queue; and its writer, which
 * [run] is, on a virtual thread of its own. Only the writer writes to the sink. [deadlineNanos] is when it ends with
 * `bye` [deadlineReason]: LIFETIME, or SESSION_ENDED when its session's absolute end comes first. [session] is the session's
 * key: `session.ended` on it closes the stream on every node (E07 T3).
 */
internal class LiveStream(
    val id: UUID,
    val owner: LiveOwner,
    val topics: List<LiveTopic>,
    private val sink: LiveSink,
    private val heartbeatNanos: Long,
    private val deadlineNanos: Long,
    private val deadlineReason: ByeReason,
    private val jitter: LiveJitter,
    val session: UUID? = null,
) {
    private val queue = LiveQueue()

    /** Where the hub finds it: its topics, and its session's internal topic. */
    val routes: List<LiveTopic> = topics + listOfNotNull(session?.let(LiveTopic::session))

    /** When the current write started ([System.nanoTime]), or 0 between writes: the hub's watchdog reads it. */
    @Volatile var writingSince: Long = 0L
        private set

    @Volatile private var abandoned = false

    /**
     * Whether the write under way started more than [timeoutNanos] before [now]. [writingSince] is read once: a write that
     * ended between two reads (0 the second time) read as blocked since the clock's origin, and the watchdog ended a
     * healthy stream with no `bye` (E10 C25, `LiveStreamIT` on CI).
     */
    fun blocked(
        now: Long,
        timeoutNanos: Long,
    ): Boolean {
        val since = writingSince
        return since != 0L && now - since > timeoutNanos
    }

    init {
        sink.onGone { abandon() }
    }

    fun deliver(message: LiveMessage): LiveQueue.Offer = queue.offer(message)

    fun resync() = queue.resync()

    /** Asks the writer to send `bye` with [reason] and end; false if the stream was already ending. */
    fun close(
        reason: ByeReason,
        retryMs: Long,
    ): Boolean = queue.close(LiveFrame.Bye(reason, retryMs))

    /** The client is gone or stuck: end without another write. */
    fun abandon() {
        abandoned = true
        queue.close(LiveFrame.Bye(ByeReason.SHUTDOWN, 0))
    }

    /** Writes the opening (padding, `retry:` [retryMs], `hello`) on the caller's thread, before the writer starts. */
    @Throws(IOException::class)
    fun open(
        lifetimeMs: Long,
        retryMs: Long,
    ) = write(LiveText.opening(id, topics.map { it.type }, TimeUnit.NANOSECONDS.toMillis(heartbeatNanos), lifetimeMs, retryMs))

    /** The writer: messages as they come, a heartbeat when idle, `bye` at the end. Returns how the stream ended. */
    fun run(): String {
        var ended: String? = null
        return try {
            var nextBeat = System.nanoTime() + heartbeatNanos
            while (ended == null && !abandoned) {
                val now = System.nanoTime()
                if (now >= deadlineNanos) queue.close(LiveFrame.Bye(deadlineReason, jitter.soonRetryMs()))
                val frame = queue.take(minOf(nextBeat, deadlineNanos) - now)
                when {
                    abandoned -> {
                        ended = GONE
                    }

                    frame is LiveFrame.Bye -> {
                        write(LiveText.of(frame))
                        ended = frame.reason.name
                    }

                    frame != null -> {
                        write(LiveText.of(frame))
                    }

                    System.nanoTime() >= nextBeat -> {
                        write(LiveText.heartbeat())
                        nextBeat += heartbeatNanos
                    }
                }
            }
            ended ?: GONE
        } catch (_: IOException) {
            GONE
        } finally {
            sink.complete()
        }
    }

    private fun write(text: String) {
        writingSince = System.nanoTime().coerceAtLeast(1)
        try {
            sink.write(text)
        } finally {
            writingSince = 0L
        }
    }

    companion object {
        /** The close cause when the client went away (a failed or blocked write, or the container's error). */
        const val GONE = "CLIENT_GONE"
    }
}

/** This node's streams, by tenant and topic and by user (design E07 §2). */
internal class LiveRegistry {
    private val all = ConcurrentHashMap.newKeySet<LiveStream>()
    private val byTopic = ConcurrentHashMap<Pair<TenantId, LiveTopic>, MutableSet<LiveStream>>()
    private val byUser = ConcurrentHashMap<LiveOwner, MutableList<LiveStream>>()

    val size: Int get() = all.size

    /**
     * Adds [stream]; returns the owner's oldest streams beyond [perUser], which the caller replaces. Each set is changed
     * inside its map entry's `compute`, as [remove] drops an emptied one: a stream added to a set that a removal is dropping
     * meanwhile would be off its topic (and miss `session.ended`) for its whole life.
     */
    fun add(
        stream: LiveStream,
        perUser: Int,
    ): List<LiveStream> {
        all.add(stream)
        stream.routes.forEach { topic ->
            byTopic.compute(stream.owner.tenant to topic) { _, set -> (set ?: ConcurrentHashMap.newKeySet()).apply { add(stream) } }
        }
        var beyond = emptyList<LiveStream>()
        byUser.compute(stream.owner) { _, list ->
            (list ?: mutableListOf()).apply {
                add(stream)
                beyond = take((size - perUser).coerceAtLeast(0))
            }
        }
        return beyond
    }

    /** Removes [stream]; false if it was gone already. */
    fun remove(stream: LiveStream): Boolean {
        if (!all.remove(stream)) return false
        stream.routes.forEach { topic ->
            byTopic.computeIfPresent(stream.owner.tenant to topic) { _, set -> set.apply { remove(stream) }.ifEmpty { null } }
        }
        byUser.computeIfPresent(stream.owner) { _, list -> list.apply { remove(stream) }.ifEmpty { null } }
        return true
    }

    /** The streams subscribed to [topic] in [tenant]: never another tenant's, whatever the topic's name. */
    fun subscribers(
        tenant: TenantId,
        topic: LiveTopic,
    ): Collection<LiveStream> = byTopic[tenant to topic]?.let(::snapshot).orEmpty()

    fun all(): Collection<LiveStream> = snapshot(all)

    /**
     * A copy of a concurrent set. Not `toList()`: for a set of size one it calls `iterator().next()`, which throws if the
     * stream is removed between the size check and the call; `ArrayList(set)` copies through `toArray()`, which is safe.
     */
    private fun snapshot(set: Set<LiveStream>): List<LiveStream> = ArrayList(set)
}
