package com.memo.testsupport

import com.memo.common.tenant.TenantId
import com.memo.live.LiveTopic
import com.memo.live.internal.ByeReason
import com.memo.live.internal.LiveHub
import com.memo.live.internal.LiveOwner
import com.memo.live.internal.LiveSink
import org.awaitility.Awaitility.await
import java.time.Duration
import java.util.UUID

/**
 * A stream opened on this node's hub straight, without HTTP (E07 T2): what a browser holding [topics] would read, as it was
 * written. For tests in the shared context (MockMvc, no real server), where hints still go through the publisher, `NOTIFY`
 * and the listener to the hub. [LiveStreamIT]'s [SseClient] reads a real response instead.
 */
internal class LiveCapture(
    hub: LiveHub,
    tenant: TenantId,
    userId: UUID,
    topics: List<LiveTopic>,
) : AutoCloseable {
    private val sink = Sink()
    private val stream = hub.open(LiveOwner(tenant, userId), topics) { sink }

    /** Everything written so far: the padding, `retry:`, `hello`, heartbeats and hints. */
    val text: String get() = sink.text.toString()

    /** The events written so far, heartbeats left out. */
    fun events(): List<SseEvent> = parse(text).filter { it.name != "heartbeat" }

    /** The hints so far: the events but `hello`, `resync` and `bye`. */
    fun hints(): List<SseEvent> = events().filter { it.name !in FRAMES }

    /** Waits until [count] hints named [name] have arrived; the hints so far. */
    fun await(
        name: String,
        count: Int = 1,
        timeout: Duration = Duration.ofSeconds(5),
    ): List<SseEvent> {
        await().atMost(timeout).until { hints().count { it.name == name } >= count }
        return hints()
    }

    /**
     * Waits until nothing has been written for [quiet] (at most 5 s): the hints of changes committed before the stream
     * opened, still on their way, have then arrived. Returns this.
     */
    fun settle(quiet: Duration = Duration.ofMillis(300)): LiveCapture {
        var seen = -1
        var since = System.nanoTime()
        await().atMost(Duration.ofSeconds(5)).pollInterval(Duration.ofMillis(25)).until {
            val now = sink.text.length
            if (now != seen) {
                seen = now
                since = System.nanoTime()
            }
            System.nanoTime() - since >= quiet.toNanos()
        }
        return this
    }

    override fun close() {
        stream.close(ByeReason.SHUTDOWN, 1_000)
    }

    private class Sink : LiveSink {
        val text = StringBuffer()

        override fun write(text: String) {
            this.text.append(text)
        }

        override fun complete() = Unit
    }

    companion object {
        private val FRAMES = setOf("hello", "resync", "bye")

        /** The events of an event-stream text, as `EventSource` dispatches them (comments and `retry:` left out). */
        fun parse(text: String): List<SseEvent> =
            text.split("\n\n").mapNotNull { block ->
                val lines = block.lines().filter { it.isNotEmpty() && !it.startsWith(":") }
                val data = lines.filter { it.startsWith("data:") }.joinToString("\n") { it.removePrefix("data:").trim() }
                val name = lines.firstOrNull { it.startsWith("event:") }?.removePrefix("event:")?.trim() ?: "message"
                if (data.isEmpty()) null else SseEvent(name, data)
            }
    }
}
