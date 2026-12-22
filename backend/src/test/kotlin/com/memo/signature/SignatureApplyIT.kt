package com.memo.signature

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.SchedulableInstance
import com.github.kagkarlsson.scheduler.task.helper.CustomTask
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantId
import com.memo.files.GeneratedFiles
import com.memo.identity.UserSummaries
import com.memo.memo.RecordPdfaCheck
import com.memo.signature.internal.ApplyFailure
import com.memo.signature.internal.ApplyTask
import com.memo.signature.internal.CheckTask
import com.memo.signature.internal.PadesSigner
import com.memo.signature.internal.SignableRegistry
import com.memo.signature.internal.SignatureApplier
import com.memo.signature.internal.SignatureChecks
import com.memo.signature.internal.SignatureCompletion
import com.memo.signature.internal.SignatureJobs
import com.memo.signature.internal.SignatureValidation
import com.memo.signature.internal.SigningLocks
import com.memo.signature.internal.StaleSigning
import com.memo.testsupport.Audit
import com.memo.testsupport.onHost
import io.mockk.every
import io.mockk.spyk
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.support.StaticListableBeanFactory
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import java.lang.reflect.Proxy
import java.nio.file.Path
import java.sql.SQLTransientConnectionException
import java.time.Duration
import java.util.UUID
import javax.sql.DataSource

/**
 * Signing (Phase 5 E06 T4; test plan T4 `SignatureApplyIT`, design E06 §1.3, §3): the sign endpoint with the step-up in the
 * approval window, its refusals, the `signature-apply` job (revisions, the evidence chained, audited, checked), its retries
 * and failures, the check and its rate limit, the document with ranges and its open audit, and the fixity run.
 */
@ExtendWith(OutputCaptureExtension::class)
class SignatureApplyIT : SigningFlowFixture() {
    @Autowired lateinit var documents: SignableRegistry

    @Autowired lateinit var generated: GeneratedFiles

    @Autowired lateinit var padesSigner: PadesSigner

    @Autowired lateinit var validation: SignatureValidation

    @Autowired lateinit var pdfa: RecordPdfaCheck

    @Autowired lateinit var locks: SigningLocks

    @Autowired lateinit var userSummaries: UserSummaries

    @Autowired lateinit var completion: SignatureCompletion

    @Autowired lateinit var staleSigning: StaleSigning

    @Autowired lateinit var dataSource: DataSource

    @Autowired
    @Qualifier("signatureApplyTask")
    lateinit var applyTask: CustomTask<ApplyTask>

    @Autowired
    @Qualifier("signatureCheckTask")
    lateinit var checkTask: OneTimeTask<CheckTask>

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
        // The chair's step-up is a day old: a certificate refusal comes before it is asked for (PR #404 review).
        steppedUp(chair, Duration.ofDays(1))
        steppedUp(colleague)

        assertThat(reason(sign(id, chairSlot, chair))).isEqualTo("NO_CERTIFICATE")
        assertThat(view(id, chair)["mine"]["reason"].asString()).isEqualTo("NO_CERTIFICATE")
        val credential = certified(chair)
        transactions.inTenant(tenant.id) { trustAnchors.retire(checkNotNull(trustAnchors.find(credential.anchorId))) }
        assertThat(reason(sign(id, chairSlot, chair))).isEqualTo("CERTIFICATE_NOT_VALID")
        // The view applies the same rule: a certificate whose anchor is retired cannot sign, and it says so.
        val retired = view(id, chair)["mine"]
        assertThat(retired["canSign"].asBoolean()).isFalse()
        assertThat(retired["reason"].asString()).isEqualTo("CERTIFICATE_NOT_VALID")
        certified(chair)
        assertThat(view(id, chair)["mine"]["canSign"].asBoolean()).isTrue()
        assertThat(sign(id, chairSlot, chair)).hasStatus(HttpStatus.UNAUTHORIZED)
        steppedUp(chair)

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
        val down = applierWith(FlakyStore(generated, failures = Int.MAX_VALUE))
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
        val once = applierWith(FlakyStore(generated, failures = 1))
        assertThat(runCatching { apply(id, slot, last = false, with = once) }.isFailure).isTrue()
        apply(id, slot, last = false, with = once)
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("SIGNED")

        // The request closes while the secretary's revision is stored: the object is an orphan, logged; the slot FAILED.
        steppedUp(secretary)
        val secretarySlot = slotOf(view(id, secretary), "SECRETARY")
        assertThat(sign(id, secretarySlot, secretary)).hasStatus(HttpStatus.ACCEPTED)
        val closing = applierWith(FlakyStore(generated, failures = 0) { supersede(id) })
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

    @Test
    fun `a failure outside the steps is tried again and FAILED on the last try, and one never recorded is swept`(output: CapturedOutput) {
        val (_, _, id) = signableRecord()
        val slot = slotOf(view(id, chair), "CHAIR")
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)

        // The lock's connection cannot be had (the pool timed out): thrown back to the scheduler; FAILED on the last try.
        val noPool = applierWith(lockedBy = PoolTimedOut(dataSource))
        assertThat(runCatching { apply(id, slot, last = false, with = noPool) }.exceptionOrNull())
            .isInstanceOf(SQLTransientConnectionException::class.java)
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("APPLYING")
        assertThat(apply(id, slot, last = true, with = noPool)).isTrue()
        assertThat(slotNode(view(id, chair), "CHAIR")["error"].asString()).isEqualTo("SIGNING_ERROR")
        assertThat(audited("signature.failed", id)).hasSize(1)

        // Signed again; the job's first reads fail (the head or the signer cannot be read): FAILED on the last try too.
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)
        val unreadable = applierWith(users = Unreadable(tenantDsl))
        assertThat(runCatching { apply(id, slot, last = false, with = unreadable) }.isFailure).isTrue()
        assertThat(apply(id, slot, last = true, with = unreadable)).isTrue()
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("FAILED")
        assertThat(audited("signature.failed", id)).hasSize(2)

        // Signed again; neither the lock nor the failure can be had: the last try throws, and the slot stays APPLYING.
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)
        val nothing = applierWith(lockedBy = PoolTimedOut(dataSource), ending = failingCompletion())
        assertThat(runCatching { apply(id, slot, last = true, with = nothing) }.isFailure).isTrue()
        assertThat(output.out).contains("could not be marked FAILED")
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("APPLYING")

        // The sweep leaves a slot authorised within the hour, and one whose request's lock is held (a try still running);
        // an hour on, it is FAILED, audited as stale, and a late try of the job does nothing.
        assertThat(sweep()).isZero()
        asOwner(
            "signature",
            "signature_guard",
            "update signature set authorised_at = authorised_at - interval '2 hours' where id = ?",
            UUID.fromString(slot),
        )
        holding(listOf(UUID.fromString(id))) { assertThat(sweep()).isZero() }
        assertThat(sweep()).isEqualTo(1)
        val swept = slotNode(view(id, chair), "CHAIR")
        assertThat(swept["state"].asString()).isEqualTo("FAILED")
        assertThat(swept["error"].asString()).isEqualTo("SIGNING_ERROR")
        assertThat(audited("signature.failed", id).last().canonical).contains("\"stale\"")
        assertThat(apply(id, slot)).isTrue()
        assertThat(audited("signature.applied", id)).isEmpty()
        assertThat(audited("signature.failed", id)).hasSize(3)
    }

    @Test
    fun `a stored revision that is not the output validated is never the head, it is tried again and FAILED`(output: CapturedOutput) {
        val (_, _, id) = signableRecord()
        val slot = slotOf(view(id, chair), "CHAIR")
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)
        val head = view(id, chair)["head"]

        val altering = applierWith(AlteringStore(generated))
        val failure = runCatching { apply(id, slot, last = false, with = altering) }.exceptionOrNull()
        assertThat(failure).isInstanceOf(ApplyFailure::class.java)
        assertThat((failure as ApplyFailure).code).isEqualTo("STORAGE")
        assertThat(output.out).contains("it is not the output validated")
        assertThat(slotNode(view(id, chair), "CHAIR")["state"].asString()).isEqualTo("APPLYING")
        assertThat(apply(id, slot, last = true, with = altering)).isTrue()

        val after = view(id, chair)
        assertThat(slotNode(after, "CHAIR")["error"].asString()).isEqualTo("STORAGE")
        assertThat(after["head"]).isEqualTo(head)
        assertThat(audited("signature.applied", id)).isEmpty()
        assertThat(storedSlots(id).mapNotNull { it.fileVersionId }).isEmpty()
    }

    @Test
    fun `asks for a check of one head join one job, and a new head is a new one`() {
        val (_, _, id) = signableRecord()
        val scheduled = mutableListOf<String>()
        val client =
            Proxy.newProxyInstance(SchedulerClient::class.java.classLoader, arrayOf(SchedulerClient::class.java)) { _, method, args ->
                check(method.name == "scheduleIfNotExists") { "unexpected ${method.name}" }
                scheduled += (args[0] as SchedulableInstance<*>).taskInstance.id
                true
            } as SchedulerClient
        val provider = StaticListableBeanFactory().apply { addBean("scheduler", client) }.getBeanProvider(SchedulerClient::class.java)
        val checks = SignatureChecks(requestStore, documents, validation, SignatureJobs(provider, applyTask, checkTask), transactions)

        fun ask(by: com.memo.testsupport.Person) = asUser(by.account) { checks.ask(UUID.fromString(id)) }
        ask(colleague)
        ask(secretary)
        signed(id, "CHAIR", chair)
        ask(colleague)

        assertThat(scheduled).containsExactly("$id:0", "$id:0", "$id:1")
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

    /** The signing job with [with] as its file store (and the other parts given), the rest this context's. */
    private fun applierWith(
        with: GeneratedFiles = generated,
        lockedBy: SigningLocks = locks,
        users: UserSummaries = userSummaries,
        ending: SignatureCompletion = completion,
    ) = SignatureApplier(
        requestStore,
        documents,
        switchable,
        padesSigner,
        validation,
        pdfa,
        with,
        files,
        lockedBy,
        users,
        ending,
        transactions,
    )

    /** A store that fails the first [failures] times, then stores and runs [after]. */
    private class FlakyStore(
        private val real: GeneratedFiles,
        private var failures: Int,
        private val after: () -> Unit = {},
    ) : GeneratedFiles {
        override fun store(
            purposeKey: String,
            ownerId: String?,
            name: String,
            file: Path,
            pdfPages: Int?,
            idempotencyKey: String,
        ): UUID = maybe { real.store(purposeKey, ownerId, name, file, pdfPages, idempotencyKey) }

        override fun storeVersion(
            fileId: UUID,
            expectedFileVersion: Long,
            name: String,
            file: Path,
            pdfPages: Int?,
            idempotencyKey: String,
        ): UUID = maybe { real.storeVersion(fileId, expectedFileVersion, name, file, pdfPages, idempotencyKey) }

        private fun maybe(store: () -> UUID): UUID {
            if (failures > 0) {
                failures--
                throw IllegalStateException("object storage unavailable")
            }
            return store().also { after() }
        }
    }

    /** The stale-signing sweep of the test's tenant, as its task runs it. */
    private fun sweep(): Int = TenantContext.call(tenant.id) { ActorContext.asSystem("signature-stale") { staleSigning.sweep() } }

    /** Locks whose connection cannot be had: the pool timed out. */
    private class PoolTimedOut(
        dataSource: DataSource,
    ) : SigningLocks(dataSource) {
        override fun tryHolding(
            tenant: TenantId,
            requestId: UUID,
            work: () -> Unit,
        ): Boolean = throw SQLTransientConnectionException("Connection is not available, request timed out after 30000ms")
    }

    /** User names that cannot be read: the job's first reads fail. */
    private class Unreadable(
        tenantDsl: TenantDsl,
    ) : UserSummaries(tenantDsl) {
        override fun names(users: Collection<UUID>): Map<UUID, String> = error("the database went away")
    }

    /** An end that cannot record a failure either. */
    private fun failingCompletion(): SignatureCompletion =
        spyk(completion).also { every { it.failed(any(), any(), any()) } throws IllegalStateException("the database went away") }

    /** A store that stores other bytes than it is given (as if storage altered them on the way). */
    private class AlteringStore(
        private val real: GeneratedFiles,
    ) : GeneratedFiles {
        override fun store(
            purposeKey: String,
            ownerId: String?,
            name: String,
            file: Path,
            pdfPages: Int?,
            idempotencyKey: String,
        ): UUID = real.store(purposeKey, ownerId, name, altered(file), pdfPages, idempotencyKey)

        override fun storeVersion(
            fileId: UUID,
            expectedFileVersion: Long,
            name: String,
            file: Path,
            pdfPages: Int?,
            idempotencyKey: String,
        ): UUID = real.storeVersion(fileId, expectedFileVersion, name, altered(file), pdfPages, idempotencyKey)

        private fun altered(file: Path): Path {
            val copy = file.resolveSibling("altered-${UUID.randomUUID()}.pdf")
            java.nio.file.Files
                .write(
                    copy,
                    java.nio.file.Files
                        .readAllBytes(file) + "\n%altered\n".toByteArray(),
                )
            return copy
        }
    }
}
