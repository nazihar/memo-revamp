package com.memo.live.internal

import com.memo.common.tenant.TenantId
import com.memo.live.LiveKind
import com.memo.live.LiveMessage
import com.memo.live.LiveTopic
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * A stream's place on the node is always given back (review of PR #407: CR3, CR4, SR1): whatever ends its writer (an
 * exception from the sink that is not an [java.io.IOException] included), whatever fails between its registration and its
 * writer (the opening write), and a second session check that throws (an ended session: the stream says bye). And the
 * registry never leaves a stream off its topic when another stream of the topic leaves at the same moment. The watchdog
 * never takes a write that ends as it looks for a blocked one (E10 C25).
 */
class LiveHubTest {
    private val tenant = TenantId(UUID.randomUUID())
    private val owner = LiveOwner(tenant, UUID.randomUUID())
    private val topic = LiveTopic.user(owner.userId)
    private val hub = LiveHub(LiveProperties(maxStreams = 1), SimpleMeterRegistry()).apply { start() }

    @AfterEach
    fun stop() = hub.stop()

    /** A sink that throws [failure] from its [failOn]th write (1: the opening), and records the rest. */
    private class Sink(
        private val failOn: Int = 0,
        private val failure: Exception = IllegalStateException("the response is already committed"),
    ) : LiveSink {
        val texts = CopyOnWriteArrayList<String>()

        override fun write(text: String) {
            if (texts.size + 1 == failOn) throw failure
            texts += text
        }

        override fun complete() = Unit
    }

    @Test
    fun `a writer that ends with any exception gives its place back`() {
        val sink = Sink(failOn = 2)
        hub.open(owner, listOf(topic)) { sink }
        assertThat(hub.size).isEqualTo(1)
        hub.dispatch(LiveMessage(tenant, topic, LiveKind.USER_NOTIFICATIONS))
        awaitEmpty()
        // The place is free: the node's one stream may open again.
        hub.open(owner, listOf(topic)) { Sink() }
        assertThat(hub.size).isEqualTo(1)
    }

    @Test
    fun `an opening write that throws more than an IOException frees the place and goes on to the caller`() {
        assertThatThrownBy { hub.open(owner, listOf(topic)) { Sink(failOn = 1) } }.isInstanceOf(IllegalStateException::class.java)
        assertThat(hub.size).isZero()
        hub.open(owner, listOf(topic)) { Sink() }
        assertThat(hub.size).isEqualTo(1)
    }

    @Test
    fun `a second session check that throws ends the stream as a session ended, and gives its place back`() {
        val sink = Sink()
        val session = LiveSession(UUID.randomUUID(), Duration.ofHours(1))
        hub.open(owner, listOf(topic), session, { error("the database is away") }) { sink }
        awaitEmpty()
        assertThat(sink.texts.joinToString("")).contains("event: bye", "SESSION_ENDED")
    }

    @Test
    fun `a stream added while the last other stream of its topic leaves stays on the topic`() {
        val pool = Executors.newFixedThreadPool(2)
        val start = CyclicBarrier(3)
        val done = CyclicBarrier(3)
        val registry = AtomicReference<LiveRegistry>()
        val leaving = AtomicReference<LiveStream>()
        val coming = AtomicReference<LiveStream>()
        try {
            pool.submit {
                repeat(ROUNDS) {
                    start.await()
                    registry.get().remove(leaving.get())
                    done.await()
                }
            }
            pool.submit {
                repeat(ROUNDS) {
                    start.await()
                    registry.get().add(coming.get(), PER_USER)
                    done.await()
                }
            }
            repeat(ROUNDS) { round ->
                registry.set(LiveRegistry())
                leaving.set(stream().also { registry.get().add(it, PER_USER) })
                coming.set(stream())
                start.await(1, TimeUnit.MINUTES)
                done.await(1, TimeUnit.MINUTES)
                assertThat(registry.get().subscribers(tenant, topic)).describedAs("round $round").containsExactly(coming.get())
            }
        } finally {
            pool.shutdownNow()
        }
    }

    @Test
    fun `a write that ends while the watchdog looks is never taken for a blocked one`() {
        val writing =
            LiveStream(
                UUID.randomUUID(),
                owner,
                listOf(topic),
                object : LiveSink {
                    override fun write(text: String) = Unit

                    override fun complete() = Unit
                },
                Long.MAX_VALUE / 4,
                Long.MAX_VALUE / 2,
                ByeReason.LIFETIME,
                LiveJitter(),
            )
        val stop = AtomicBoolean(false)
        // Writes start and end all the time, as heartbeats and hints do, only much faster.
        val writer = Thread.ofPlatform().start { while (!stop.get()) writing.open(1, 1) }
        try {
            val until = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(500)
            var checks = 0L
            while (System.nanoTime() < until) {
                assertThat(writing.blocked(System.nanoTime(), TimeUnit.SECONDS.toNanos(10))).describedAs("check $checks").isFalse()
                checks++
            }
        } finally {
            stop.set(true)
            writer.join()
        }
    }

    private fun stream() =
        LiveStream(
            UUID.randomUUID(),
            owner,
            listOf(topic),
            Sink(),
            Long.MAX_VALUE / 4,
            Long.MAX_VALUE / 2,
            ByeReason.LIFETIME,
            LiveJitter(),
        )

    /** Until the hub holds no stream: its writer ended and gave the place back (a minute at most). */
    private fun awaitEmpty() {
        val deadline = System.nanoTime() + TimeUnit.MINUTES.toNanos(1)
        while (hub.size > 0) {
            check(System.nanoTime() < deadline) { "the stream kept its place" }
            Thread.onSpinWait()
        }
    }

    private companion object {
        const val ROUNDS = 20_000
        const val PER_USER = 10
    }
}
