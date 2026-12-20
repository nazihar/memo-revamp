package com.memo.signature

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Two signers at once on one document (Phase 5 E06 T4; test plan T4 `SignatureConcurrencyIT`): both authorised over
 * revision 0, their jobs started together; the request's lock applies one after the other, each over the revision the other
 * left, so both signatures end up in the document, in order, and the request completes once. The same job run twice at once
 * writes one revision.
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

        together(slots.map { (_, slot) -> { apply(id, slot) } })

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

        together(List(2) { { apply(id, slot) } })

        val after = view(id, chair)
        assertThat(after["head"]["revision"].asInt()).isEqualTo(1)
        assertThat(slotNode(after, "CHAIR")["state"].asString()).isEqualTo("SIGNED")
        assertThat(audited("signature.applied", id)).hasSize(1)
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
}
