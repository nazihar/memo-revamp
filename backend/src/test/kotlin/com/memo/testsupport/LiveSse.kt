package com.memo.testsupport

import jakarta.servlet.http.Cookie
import java.io.BufferedReader
import java.io.EOFException
import java.io.IOException
import java.io.InputStream
import java.io.InputStreamReader
import java.net.Socket
import java.time.Duration
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/** One server-sent event as a browser would dispatch it; [END] marks the end of the response. */
data class SseEvent(
    val name: String,
    val data: String,
) {
    companion object {
        val END = SseEvent("", "<end>")
    }
}

/**
 * A real event-stream client for the live channel's tests (ADR-0079): HTTP/1.1 over a plain socket, so the request carries
 * the tenant's host as nginx would send it, and the stream is read as it arrives, chunk by chunk, on a thread of its own.
 * Comments (the padding) are counted, not dispatched, as `EventSource` does.
 */
class SseClient(
    port: Int,
    host: String,
    session: Cookie?,
    path: String = "/api/v1/live",
) : AutoCloseable {
    private val socket = Socket("localhost", port)
    private val events = LinkedBlockingQueue<SseEvent>()
    private val input: InputStream

    val status: Int
    val headers: Map<String, String>

    /** The last `retry:` the server sent, in milliseconds. */
    @Volatile var retryMs: Long? = null
        private set

    /** How many comment characters arrived (the padding). */
    @Volatile var commentChars: Int = 0
        private set

    init {
        val cookie = session?.let { "Cookie: ${it.name}=${it.value}\r\n" }.orEmpty()
        socket.getOutputStream().write(
            "GET $path HTTP/1.1\r\nHost: $host\r\nAccept: text/event-stream\r\n${cookie}Connection: close\r\n\r\n".toByteArray(),
        )
        val raw = socket.getInputStream().buffered()
        status = readLine(raw).split(' ')[1].toInt()
        headers =
            generateSequence { readLine(raw).ifEmpty { null } }
                .associate { it.substringBefore(':').lowercase() to it.substringAfter(':').trim() }
        input = if (headers["transfer-encoding"]?.contains("chunked") == true) Dechunked(raw) else raw
        if (status == OK) Thread.ofVirtual().name("sse-client").start { read() } else events += SseEvent.END
    }

    /** The body of a refusal (not an event stream). */
    val body: String by lazy { if (status == OK) "" else input.readBytes().toString(Charsets.UTF_8) }

    /** The next event within [timeout], or null. */
    fun next(timeout: Duration = Duration.ofSeconds(5)): SseEvent? = events.poll(timeout.toMillis(), TimeUnit.MILLISECONDS)

    /** The next event named [name] within [timeout], skipping heartbeats; fails on another event or none. */
    fun expect(
        name: String,
        timeout: Duration = Duration.ofSeconds(5),
    ): SseEvent {
        val until = System.nanoTime() + timeout.toNanos()
        while (true) {
            val left = Duration.ofNanos(until - System.nanoTime())
            val event = if (left.isNegative) null else next(left)
            checkNotNull(event) { "no '$name' within $timeout" }
            if (event.name == "heartbeat" && name != "heartbeat") continue
            check(event.name == name) { "expected '$name', got $event" }
            return event
        }
    }

    /** Every event (heartbeats left out) that arrives within [window]. */
    fun drain(window: Duration): List<SseEvent> {
        val until = System.nanoTime() + window.toNanos()
        return buildList {
            var event = events.poll(window.toNanos(), TimeUnit.NANOSECONDS)
            while (event != null) {
                if (event.name != "heartbeat") add(event)
                event = (until - System.nanoTime()).takeIf { it > 0 }?.let { events.poll(it, TimeUnit.NANOSECONDS) }
            }
        }
    }

    override fun close() {
        runCatching { socket.close() }
    }

    private fun read() {
        try {
            val reader = BufferedReader(InputStreamReader(input, Charsets.UTF_8))
            var name = "message"
            val data = StringBuilder()
            while (true) {
                val line = reader.readLine() ?: break
                when {
                    line.isEmpty() -> {
                        if (data.isNotEmpty()) events += SseEvent(name, data.toString().removeSuffix("\n"))
                        name = "message"
                        data.clear()
                    }

                    line.startsWith(":") -> {
                        commentChars += line.length
                    }

                    line.startsWith("event:") -> {
                        name = line.removePrefix("event:").trim()
                    }

                    line.startsWith("data:") -> {
                        data.append(line.removePrefix("data:").removePrefix(" ")).append('\n')
                    }

                    line.startsWith("retry:") -> {
                        retryMs = line.removePrefix("retry:").trim().toLong()
                    }
                }
            }
        } catch (_: IOException) {
            // closed by the test, or reset by the server
        } finally {
            events += SseEvent.END
        }
    }

    private fun readLine(raw: InputStream): String {
        val line = StringBuilder()
        while (true) {
            val b = raw.read()
            if (b < 0) throw EOFException("response ended in its head")
            if (b == '\n'.code) return line.toString().removeSuffix("\r")
            line.append(b.toChar())
        }
    }

    /** `Transfer-Encoding: chunked`, read as it comes (a stream's chunks are its flushes). */
    private inner class Dechunked(
        private val raw: InputStream,
    ) : InputStream() {
        private var left = 0
        private var ended = false

        override fun read(): Int {
            if (!next()) return -1
            left--
            return raw.read()
        }

        override fun read(
            b: ByteArray,
            off: Int,
            len: Int,
        ): Int {
            if (len == 0 || !next()) return if (len == 0) 0 else -1
            val n = raw.read(b, off, minOf(len, left))
            if (n > 0) left -= n
            return n
        }

        /** Whether bytes of a chunk are left, reading the next chunk's size when the last one is used up. */
        private fun next(): Boolean {
            if (!ended && left == 0) {
                if (started) readLine(raw) // the CRLF after a chunk
                started = true
                left = readLine(raw).substringBefore(';').trim().toInt(HEX)
                if (left == 0) ended = true
            }
            return !ended
        }

        private var started = false
    }

    private companion object {
        const val OK = 200
        const val HEX = 16
    }
}
