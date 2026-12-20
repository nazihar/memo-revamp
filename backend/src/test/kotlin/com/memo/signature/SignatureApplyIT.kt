package com.memo.signature

import com.memo.files.FileUploads
import com.memo.identity.UserSummaries
import com.memo.memo.RecordPdfaCheck
import com.memo.signature.internal.PadesSigner
import com.memo.signature.internal.SignableRegistry
import com.memo.signature.internal.SignatureApplier
import com.memo.signature.internal.SignatureCompletion
import com.memo.signature.internal.SignatureValidation
import com.memo.signature.internal.SigningLocks
import com.memo.testsupport.Audit
import com.memo.testsupport.onHost
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import java.nio.file.Path
import java.time.Duration
import java.util.UUID

/**
 * Signing (Phase 5 E06 T4; test plan T4 `SignatureApplyIT`, design E06 §1.3, §3): the sign endpoint with the step-up in the
 * approval window, its refusals, the `signature-apply` job (revisions, the evidence chained, audited, checked), its retries
 * and failures, the check and its rate limit, the document with ranges and its open audit, and the fixity run.
 */
@ExtendWith(OutputCaptureExtension::class)
class SignatureApplyIT : SigningFlowFixture() {
    @Autowired lateinit var documents: SignableRegistry

    @Autowired lateinit var padesSigner: PadesSigner

    @Autowired lateinit var validation: SignatureValidation

    @Autowired lateinit var pdfa: RecordPdfaCheck

    @Autowired lateinit var locks: SigningLocks

    @Autowired lateinit var userSummaries: UserSummaries

    @Autowired lateinit var completion: SignatureCompletion

    @Test
    fun `the chair signs in the approval window, the job writes revision 1, and the secretary's revision 2 completes it`() {
        val (r, v1, id) = signableRecord()
        val first = view(id, chair)
        val chairSlot = slotOf(first, "CHAIR")
        assertThat(first["mine"]["canSign"].asBoolean()).isTrue()

        // No step-up, or one older than the approval window (30 minutes): 401, nothing written.
        steppedUp(chair, Duration.ofDays(1))
        assertThat(sign(id, chairSlot, chair)).hasStatus(HttpStatus.UNAUTHORIZED)
        steppedUp(chair, Duration.ofMinutes(40))
        assertThat(sign(id, chairSlot, chair)).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(audited("signature.sign.authorised", id)).isEmpty()

        // A step-up 10 minutes old: 202, the slot APPLYING; the same key again is the same authorisation.
        steppedUp(chair, Duration.ofMinutes(10))
        val key = UUID.randomUUID().toString()
        val accepted = sign(id, chairSlot, chair, key = key)
        assertThat(accepted).hasStatus(HttpStatus.ACCEPTED)
        assertThat(slotNode(accepted.json(), "CHAIR")["state"].asString()).isEqualTo("APPLYING")
        assertThat(accepted.json()["mine"]["reason"].asString()).isEqualTo("BUSY")
        assertThat(sign(id, chairSlot, chair, key = key)).hasStatus(HttpStatus.ACCEPTED)
        val authorised = audited("signature.sign.authorised", id).single()
        assertThat(authorised.canonical).contains("stepUpAgeSeconds", chairSlot)
        assertThat(reason(sign(id, chairSlot, chair))).isEqualTo("BUSY")

        // The job: revision 1, SIGNED with the claimed time, checked VALID_TEST, audited.
        apply(id, chairSlot)
        val one = view(id, secretary)
        assertThat(one["head"]["revision"].asInt()).isEqualTo(1)
        assertThat(one["state"].asString()).isEqualTo("OPEN")
        val signedChair = slotNode(one, "CHAIR")
        assertThat(signedChair["state"].asString()).isEqualTo("SIGNED")
        assertThat(signedChair["signedAt"].isString).isTrue()
        assertThat(signedChair["status"].asString()).isEqualTo("VALID_TEST")
        assertThat(signedChair["certificate"]["test"].asBoolean()).isTrue()
        assertThat(one["lastCheck"]["statuses"].strings()).containsExactly("VALID_TEST")
        Audit.assertAudited(tenant.id, "signature.applied", id)
        Audit.assertAudited(tenant.id, "signature.checked", id)
        assertThat(reason(sign(id, chairSlot, chair))).isEqualTo("ALREADY_SIGNED")

        // The secretary saw revision 0: HEAD_CHANGED; at revision 1 the job writes revision 2 and the request is COMPLETE.
        steppedUp(secretary)
        val secretarySlot = slotOf(one, "SECRETARY")
        assertThat(reason(sign(id, secretarySlot, secretary, head = first["head"]["sha256"].asString()))).isEqualTo("HEAD_CHANGED")
        assertThat(sign(id, secretarySlot, secretary)).hasStatus(HttpStatus.ACCEPTED)
        apply(id, secretarySlot)
        val two = view(id, secretary)
        assertThat(two["state"].asString()).isEqualTo("COMPLETE")
        assertThat(two["head"]["revision"].asInt()).isEqualTo(2)
        assertThat((0 until 2).map { two["slots"][it]["status"].asString() }).containsOnly("VALID_TEST")
        assertThat(slotNode(two, "SECRETARY")["signer"]["id"].asString()).isEqualTo(secretary.id.toString())
        assertThat(audited("signature.request.completed", id)).hasSize(1)
        assertThat(notices(secretary, "SIGNATURE_COMPLETED")).hasSize(1)
        assertThat(
            read("/api/v1/meetings/${r.meeting.id}/minutes/records", chair.session)
                .json()[0]["fullRecordSigned"]
                .asBoolean(),
        ).isTrue()

        assertEvidenceChain(id)
        assertDocument(id)
        assertThat(v1).isNotNull()
    }

    @Test
    fun `the refusals are signing off, no certificate, a certificate not valid, someone else's slot, a reader outside`() {
        signingOn()
        val r = minutes()
        val v1 = record(r.meeting.id)
        val id = requestOf(MINUTES_RECORD, v1)["id"].asString()
        val chairSlot = slotOf(view(id, chair), "CHAIR")
        steppedUp(chair)
        steppedUp(colleague)

        assertThat(reason(sign(id, chairSlot, chair))).isEqualTo("NO_CERTIFICATE")
        val credential = certified(chair)
        transactions.inTenant(tenant.id) { trustAnchors.retire(checkNotNull(trustAnchors.find(credential.anchorId))) }
        assertThat(reason(sign(id, chairSlot, chair))).isEqualTo("CERTIFICATE_NOT_VALID")
        certified(chair)

        val notMine = sign(id, chairSlot, colleague)
        assertThat(notMine).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(reason(notMine)).isEqualTo("NOT_A_SIGNER")
        assertThat(sign(id, chairSlot, director)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(sign(id, UUID.randomUUID().toString(), chair)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(sign(id, chairSlot, chair, version = 7)).hasStatus(HttpStatus.PRECONDITION_FAILED)

        switchable.reset()
        assertThat(reason(sign(id, chairSlot, chair))).isEqualTo("SIGNING_OFF")
        signingOn()
        assertThat(sign(id, chairSlot, chair)).hasStatus(HttpStatus.ACCEPTED)
        assertThat(audited("signature.sign.authorised", id)).hasSize(1)
    }

    @Test
    fun `a storage failure is tried again, three are FAILED with its code, the signer tries again, and an orphan is logged`(
        output: CapturedOutput,
    ) {
        val (_, _, id) = signableRecord()
        val slot = slotOf(view(id, chair), "CHAIR")
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)

        // Storage down: the job throws back to the scheduler, the slot stays APPLYING; on the third try it is FAILED.
        val down = applierWith(FlakyUploads(uploads, failures = Int.MAX_VALUE))
        repeat(2) { assertThat(runCatching { apply(id, slot, last = false, with = down) }.isFailure).isTrue() }
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("APPLYING")
        apply(id, slot, last = true, with = down)
        val failed = slotNode(view(id, chair), "CHAIR")
        assertThat(failed["state"].asString()).isEqualTo("FAILED")
        assertThat(failed["error"].asString()).isEqualTo("STORAGE")
        Audit.assertAudited(tenant.id, "signature.failed", id)

        // The signer tries again (a fresh authorisation); storage back after one failure: the retry stores it.
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)
        val once = applierWith(FlakyUploads(uploads, failures = 1))
        assertThat(runCatching { apply(id, slot, last = false, with = once) }.isFailure).isTrue()
        apply(id, slot, last = false, with = once)
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("SIGNED")

        // The request closes while the secretary's revision is stored: the object is an orphan, logged; the slot FAILED.
        steppedUp(secretary)
        val secretarySlot = slotOf(view(id, secretary), "SECRETARY")
        assertThat(sign(id, secretarySlot, secretary)).hasStatus(HttpStatus.ACCEPTED)
        val closing = applierWith(FlakyUploads(uploads, failures = 0) { supersede(id) })
        apply(id, secretarySlot, with = closing)
        assertThat(output.out).contains("is an orphan")
        assertThat(slotNode(view(id, secretary), "SECRETARY")["error"].asString()).isEqualTo("NOT_OPEN")
    }

    @Test
    fun `a check is asked for by a reader, ten a minute, and the job keeps it, and the fixity run names an altered revision`() {
        val (_, _, id) = signableRecord()
        signed(id, "CHAIR", chair)

        repeat(10) { assertThat(post("/api/v1/signatures/requests/$id/check", colleague.session)).hasStatus(HttpStatus.ACCEPTED) }
        assertThat(post("/api/v1/signatures/requests/$id/check", colleague.session)).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
        assertThat(post("/api/v1/signatures/requests/$id/check", director.session)).hasStatus(HttpStatus.NOT_FOUND)
        val before = view(id, colleague)["lastCheck"]["at"].asString()
        runCheck(id, colleague)
        val after = view(id, colleague)["lastCheck"]
        assertThat(after["at"].asString()).isNotEqualTo(before)
        assertThat(after["statuses"].strings()).containsExactly("VALID_TEST")
        assertThat(audited("signature.checked", id).last().canonical).contains("VALID_TEST")

        // The weekly fixity run: clean, then a stored revision whose recorded hash no longer matches.
        val clean = asSystem { recordFixity.verify() }
        assertThat(clean.sources.getValue("signature.fixity.verified").let { it.checked to it.mismatched }).isEqualTo(1 to 0)
        asOwner("signature", "signature_guard", "update signature set sha256 = repeat('0', 64) where request_id = ?", UUID.fromString(id))
        val tampered = asSystem { recordFixity.verify() }
        assertThat(tampered.sources.getValue("signature.fixity.verified").mismatched).isEqualTo(1)
        Audit.assertAudited(tenant.id, "signature.fixity.mismatch", id)
    }

    /** Each SIGNED slot's evidence hash recomputed from its stored evidence, chained in revision order. */
    private fun assertEvidenceChain(id: String) {
        var previous: String? = null
        storedSlots(id).filter { it.revision != null }.sortedBy { it.revision }.forEach { slot ->
            val stored = checkNotNull(transactions.readInTenant(tenant.id) { signingStore.evidence(slot.id) })
            assertThat(slot.previousEvidenceSha256).isEqualTo(previous)
            assertThat(slot.evidenceSha256).isEqualTo(signingEvidence.chained(signingEvidence.recanonical(stored), previous))
            assertThat(stored).contains("\"stepUpAgeSeconds\"", "\"sessionHash\"", "\"headSha256\"")
            previous = slot.evidenceSha256
        }
        assertThat(previous).isNotNull()
    }

    /** The head served with ranges to a reader, its open audited once per session and revision; 404 to the recused. */
    private fun assertDocument(id: String) {
        val uri = "/api/v1/signatures/requests/$id/document"
        val part =
            mvc
                .get()
                .uri(uri)
                .with(onHost(tenant.slug))
                .cookie(colleague.session)
                .header(HttpHeaders.RANGE, "bytes=0-99")
                .exchange()
        assertThat(part).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(part.response.contentAsByteArray.size).isEqualTo(100)
        val whole = read(uri, colleague.session)
        assertThat(whole).hasStatusOk()
        assertThat(String(whole.response.contentAsByteArray.copyOf(5))).isEqualTo("%PDF-")
        assertThat(
            java.util.HexFormat
                .of()
                .formatHex(
                    java.security.MessageDigest
                        .getInstance("SHA-256")
                        .digest(whole.response.contentAsByteArray),
                ),
        ).isEqualTo(view(id, colleague)["head"]["sha256"].asString())
        assertThat(audited("signature.document.opened", id)).hasSize(1)
        assertThat(read(uri, director.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    private fun supersede(id: String) =
        asOwner(
            "signature_request",
            "signature_request_guard",
            "update signature_request set state = 'SUPERSEDED', closed_at = now(), version = version + 1 where id = ?",
            UUID.fromString(id),
        )

    /** The signing job with [with] as its uploads, the rest this context's. */
    private fun applierWith(with: FileUploads) =
        SignatureApplier(
            requestStore,
            documents,
            switchable,
            padesSigner,
            validation,
            pdfa,
            with,
            files,
            locks,
            userSummaries,
            completion,
            transactions,
        )

    /** Uploads that fail the first [failures] times, then store and run [after]. */
    private class FlakyUploads(
        private val real: FileUploads,
        private var failures: Int,
        private val after: () -> Unit = {},
    ) : FileUploads by real {
        override fun uploadFile(
            purposeKey: String,
            ownerId: String?,
            name: String,
            file: Path,
            idempotencyKey: String,
        ): UUID = maybe { real.uploadFile(purposeKey, ownerId, name, file, idempotencyKey) }

        override fun uploadVersionFile(
            fileId: UUID,
            expectedFileVersion: Long,
            name: String,
            file: Path,
            idempotencyKey: String,
        ): UUID = maybe { real.uploadVersionFile(fileId, expectedFileVersion, name, file, idempotencyKey) }

        private fun maybe(store: () -> UUID): UUID {
            if (failures > 0) {
                failures--
                throw IllegalStateException("object storage unavailable")
            }
            return store().also { after() }
        }
    }
}
