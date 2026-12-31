package com.memo.app.journey

import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.Volatile
import kotlin.concurrent.thread

/**
 * The phone's connection to the server at [port], which can be cut. Android's own switches do not reach a server on the
 * computer the emulator runs on.
 */
class Line(
    private val port: Int,
) : Closeable {
    private val door = ServerSocket(0, 0, InetAddress.getByName("localhost"))
    private val open: MutableSet<Socket> = ConcurrentHashMap.newKeySet()
    val address = "http://localhost:${door.localPort}"

    @Volatile
    private var cut = false

    @Volatile
    private var losing: String? = null

    init {
        background { while (true) join(door.accept()) }
    }

    fun cut() {
        cut = true
        hangUp()
    }

    fun mend() {
        cut = false
    }

    /** The next request with [words] in it reaches the server, whose answer never arrives; then the line is cut. */
    fun loseAnswerTo(words: String) {
        losing = words
    }

    private fun join(phone: Socket) {
        if (cut) return phone.close()
        val server = Socket("localhost", port)
        open += listOf(phone, server)
        val lost = AtomicBoolean()
        background {
            phone.getInputStream().pump(server) { sent ->
                if (losing?.let { it in sent } == true) {
                    losing = null
                    lost.set(true)
                }
                true
            }
        }
        background {
            server.getInputStream().pump(phone) {
                if (lost.get()) cut()
                !lost.get()
            }
        }
    }

    /** [passes] sees each piece before it goes on. */
    private fun InputStream.pump(
        to: Socket,
        passes: (String) -> Boolean,
    ) = to.use {
        val piece = ByteArray(PIECE)
        while (true) {
            val size = read(piece)
            if (size < 0 || !passes(String(piece, 0, size, Charsets.ISO_8859_1))) break
            to.getOutputStream().write(piece, 0, size)
        }
    }

    private fun background(work: () -> Unit) {
        thread(isDaemon = true) {
            try {
                work()
            } catch (_: IOException) {
                // One end hung up.
            }
        }
    }

    private fun hangUp() {
        open.forEach { it.close() }
        open.clear()
    }

    override fun close() {
        door.close()
        hangUp()
    }

    private companion object {
        const val PIECE = 16_384
    }
}
