package com.memo.live.internal

import com.memo.common.tenant.TenantId
import com.memo.live.LiveKind
import com.memo.live.LiveMessage
import com.memo.live.LiveTopic
import com.memo.testsupport.PropertyRuns
import io.kotest.property.Arb
import io.kotest.property.arbitrary.long
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.Random
import java.util.UUID

/**
 * A stream's queue (design E07 §1.1, threat model D3): folding, overflow into one `resync`, `bye` first and last; and the
 * random spreads of the retries and lifetimes (design E07 §7–§8).
 */
class LiveQueueTest {
    private val tenant = TenantId(UUID.randomUUID())
    private val meeting = LiveTopic.meeting(UUID.randomUUID())

    private fun progress(
        item: UUID,
        seq: Long,
    ) = LiveMessage(tenant, meeting, LiveKind.MEETING_PROGRESS, item, seq)

    private fun LiveQueue.drain(): List<LiveFrame> = generateSequence { take(0) }.toList()

    @Test
    fun `a newer hint with the same key replaces the waiting one in its place`() {
        val queue = LiveQueue()
        val item = UUID.randomUUID()
        assertThat(queue.offer(progress(item, 1))).isEqualTo(LiveQueue.Offer.QUEUED)
        assertThat(queue.offer(LiveMessage(tenant, meeting, LiveKind.MEETING_VOTES))).isEqualTo(LiveQueue.Offer.QUEUED)
        assertThat(queue.offer(progress(item, 2))).isEqualTo(LiveQueue.Offer.FOLDED)
        assertThat(queue.drain()).containsExactly(
            LiveFrame.Hint(progress(item, 2)),
            LiveFrame.Hint(LiveMessage(tenant, meeting, LiveKind.MEETING_VOTES)),
        )
    }

    @Test
    fun `a full queue is cleared and one resync takes its place`() {
        val queue = LiveQueue(capacity = 4)
        repeat(4) { assertThat(queue.offer(progress(UUID.randomUUID(), 1))).isEqualTo(LiveQueue.Offer.QUEUED) }
        assertThat(queue.offer(progress(UUID.randomUUID(), 1))).isEqualTo(LiveQueue.Offer.OVERFLOWED)
        val after = progress(UUID.randomUUID(), 2)
        queue.offer(after)
        assertThat(queue.drain()).containsExactly(LiveFrame.Resync, LiveFrame.Hint(after))
    }

    @Test
    fun `a resync replaces what waits, and two resyncs are one`() {
        val queue = LiveQueue()
        queue.offer(progress(UUID.randomUUID(), 1))
        queue.resync()
        queue.resync()
        assertThat(queue.drain()).containsExactly(LiveFrame.Resync)
    }

    @Test
    fun `bye goes out before anything waiting, once, and nothing is taken after it`() {
        val queue = LiveQueue()
        queue.offer(progress(UUID.randomUUID(), 1))
        assertThat(queue.close(LiveFrame.Bye(ByeReason.REPLACED, 500))).isTrue()
        assertThat(queue.close(LiveFrame.Bye(ByeReason.SHUTDOWN, 500))).describedAs("the first bye wins").isFalse()
        assertThat(queue.offer(progress(UUID.randomUUID(), 2))).isEqualTo(LiveQueue.Offer.CLOSED)
        assertThat(queue.take(0)).isEqualTo(LiveFrame.Bye(ByeReason.REPLACED, 500))
    }

    @Test
    fun `take waits for a hint, and returns null when none came`() {
        val queue = LiveQueue()
        val started = System.nanoTime()
        assertThat(queue.take(50_000_000)).isNull()
        assertThat(System.nanoTime() - started).isGreaterThanOrEqualTo(40_000_000)
        val hint = progress(UUID.randomUUID(), 1)
        Thread.ofVirtual().start { queue.offer(hint) }
        assertThat(queue.take(5_000_000_000)).isEqualTo(LiveFrame.Hint(hint))
    }

    @Test
    fun `retries and lifetimes stay within their spreads`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, Arb.long()) { seed ->
                val jitter = LiveJitter(Random(seed))
                assertThat(jitter.reconnectMs()).isBetween(2_000, 20_000)
                assertThat(jitter.shutdownRetryMs()).isBetween(1_000, 20_000)
                assertThat(jitter.soonRetryMs()).isBetween(250, 2_000)
                assertThat(jitter.retryAfterSeconds()).isBetween(1, 20)
                assertThat(jitter.lifetimeMs(300_000, 30_000)).isBetween(270_000, 330_000)
                assertThat(jitter.lifetimeMs(300_000, 0)).isEqualTo(300_000)
            }
        }
}
