package com.memo.signature

import com.memo.signature.internal.SigningLocks
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.LockSupport

/**
 * Two signers at once on one document (Phase 5 E06 T4; test plan T4 `SignatureConcurrencyIT`): both authorised over
 * revision 0, their jobs started together; the request's lock lets one try at a time through (the other is busy and runs
 * again, as the scheduler would), each over the revision the other left, so both signatures end up in the document, in
 * order, and the request completes once. The same job run twice at once writes one revision. A busy try waits for nothing
 * and changes nothing (PR #404 review).
 */
class SignatureConcurrencyIT : SigningFlowFixture() {
    @Test
    fun `the chair and the secretary sign at once, and both signatures are in the document, in order`() {
        val (_, _, id) = signableRecord()
        val before = view(id, secretary)
        val slots = listOf(chair to slotOf(before, "CHAIR"), secretary to slotOf(before, "SECRETARY"))
        slots.forEach { (who, slot) ->
            steppedUp(who)
            assertThat(sign(id, slot, who)).hasStatus(HttpStatus.ACCEPTED)
        }

        together(slots.map { (_, slot) -> { untilDone(id, slot) } })

        val after = view(id, secretary)
        assertThat(after["state"].asString()).isEqualTo("COMPLETE")
        assertThat(after["head"]["revision"].asInt()).isEqualTo(2)
        assertThat(after["lastCheck"]["statuses"].strings()).containsExactly("VALID_TEST", "VALID_TEST")
        val stored = storedSlots(id)
        assertThat(stored.mapNotNull { it.revision }).containsExactlyInAnyOrder(1, 2)
        assertThat(stored.map { it.fieldName }.toSet()).hasSize(2)
        val (first, second) = stored.sortedBy { it.revision }
        assertThat(second.previousEvidenceSha256).isEqualTo(first.evidenceSha256)
        assertThat(audited("signature.applied", id)).hasSize(2)
        assertThat(audited("signature.request.completed", id)).hasSize(1)
        assertThat(notices(secretary, "SIGNATURE_COMPLETED")).hasSize(1)
    }

    @Test
    fun `the same job run twice at once writes one revision`() {
        val (_, _, id) = signableRecord()
        val slot = slotOf(view(id, chair), "CHAIR")
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)

        together(List(2) { { untilDone(id, slot) } })

        val after = view(id, chair)
        assertThat(after["head"]["revision"].asInt()).isEqualTo(1)
        assertThat(slotNode(after, "CHAIR")["state"].asString()).isEqualTo("SIGNED")
        assertThat(audited("signature.applied", id)).hasSize(1)
    }

    @Test
    fun `a try that finds the request's lock taken, or the node's signings all running, is busy and changes nothing`() {
        val (_, _, id) = signableRecord()
        val slot = slotOf(view(id, chair), "CHAIR")
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)

        // Another try of the request holds its lock: this one answers busy at once, without waiting for it.
        holding(listOf(UUID.fromString(id))) {
            assertThat(apply(id, slot)).isFalse()
            assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("APPLYING")
        }
        // As many signings as the node runs at once, of other requests: busy too.
        holding(List(SigningLocks.AT_ONCE) { UUID.randomUUID() }) {
            assertThat(apply(id, slot)).isFalse()
        }
        assertThat(audited("signature.applied", id)).isEmpty()

        assertThat(apply(id, slot)).isTrue()
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("SIGNED")
    }

    /** The job for [slot] run again while busy, as the scheduler does [SigningLocks.BUSY_RETRY] later. */
    private fun untilDone(
        id: String,
        slot: String,
    ) {
        while (!apply(id, slot)) LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(BUSY_PAUSE_MS))
    }

    /** Runs [jobs] on their own threads, released together; rethrows the first failure. */
    private fun together(jobs: List<() -> Unit>) {
        val pool = Executors.newFixedThreadPool(jobs.size)
        try {
            val start = CountDownLatch(1)
            val running = jobs.map { job -> pool.submit<Unit> { start.await().also { job() } } }
            start.countDown()
            running.forEach { it.get(2, TimeUnit.MINUTES) }
        } finally {
            pool.shutdownNow()
        }
    }

    private companion object {
        const val BUSY_PAUSE_MS = 20L
    }
}
