package com.memo.live.internal

import com.memo.common.tenant.TenantId
import com.memo.live.LiveKind
import com.memo.live.LiveMessage
import com.memo.live.LiveTopic
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The batching publisher (design E07 §8): identical hints are folded, at most 500 go in one statement, a failed send is
 * dropped and counted (never retried), and above 10,000 waiting the oldest are dropped. Outside a transaction a hint is
 * queued at once; commit and rollback are [LiveStreamIT]'s.
 */
class LivePublisherTest {
    private class Notifier : LiveNotifier {
        val batches = mutableListOf<List<String>>()
        var failing = false

        override fun send(payloads: List<String>) {
            check(!failing) { "the database is away" }
            batches += payloads
        }

        override fun queueUsage(): Double = 0.0
    }

    private val notifier = Notifier()
    private val meters = SimpleMeterRegistry()
    private val publisher = LivePublisher(notifier, LiveProperties(), meters)
    private val tenant = TenantId(UUID.randomUUID())

    private fun votes(meeting: UUID = UUID.randomUUID()) = LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_VOTES)

    private fun counted(outcome: String) = meters.counter("memo.live.published", "outcome", outcome).count().toInt()

    @Test
    fun `identical hints are folded into one notification`() {
        val meeting = UUID.randomUUID()
        repeat(5) { publisher.publish(votes(meeting)) }
        val other = votes()
        publisher.publish(other)
        assertThat(publisher.flush()).isEqualTo(2)
        assertThat(notifier.batches.single()).containsExactly(votes(meeting).encode(), other.encode())
        assertThat(counted("folded")).isEqualTo(4)
        assertThat(publisher.flush()).describedAs("nothing waits after a flush").isZero()
    }

    @Test
    fun `a flush sends at most 500 hints to a statement`() {
        repeat(1_200) { publisher.publish(votes()) }
        assertThat(publisher.flush()).isEqualTo(1_200)
        assertThat(notifier.batches.map { it.size }).containsExactly(500, 500, 200)
    }

    @Test
    fun `a failed send is dropped and counted, never retried`() {
        notifier.failing = true
        repeat(3) { publisher.publish(votes()) }
        assertThat(publisher.flush()).isZero()
        assertThat(counted("failed")).isEqualTo(3)
        notifier.failing = false
        assertThat(publisher.flush()).isZero()
        assertThat(notifier.batches).isEmpty()
    }

    @Test
    fun `above 10,000 waiting, the oldest are dropped`() {
        val first = votes()
        publisher.publish(first)
        repeat(LivePublisher.CAPACITY) { publisher.publish(votes()) }
        assertThat(counted("dropped")).isEqualTo(1)
        assertThat(publisher.flush()).isEqualTo(LivePublisher.CAPACITY)
        assertThat(notifier.batches.flatten()).doesNotContain(first.encode())
    }

    @Test
    fun `nothing is published while live updates are off`() {
        val off = LivePublisher(notifier, LiveProperties(enabled = false), meters)
        off.publish(votes())
        assertThat(off.flush()).isZero()
    }
}
