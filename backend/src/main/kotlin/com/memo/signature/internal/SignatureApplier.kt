package com.memo.signature.internal

import com.memo.audit.AuditLog
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileUploads
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.identity.UserSummaries
import com.memo.memo.RecordPdfaCheck
import com.memo.signature.DocumentSigned
import com.memo.signature.SignatureRequestCompleted
import com.memo.signature.SignatureRole
import com.memo.signature.SignatureStatus
import com.memo.signature.SignerCredentials
import org.slf4j.LoggerFactory
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.io.BufferedInputStream
import java.nio.file.Path
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.Arrays
import java.util.UUID
import java.nio.file.Files as Paths

/** A signing step that failed with [code] (design E06 §1.3); [final]: trying again cannot help. */
class ApplyFailure(
    val code: String,
    val final: Boolean,
) : RuntimeException("signature not applied: $code")

/** What the job read before signing, in one transaction. */
data class ApplyJob(
    val row: RequestRow,
    val slot: SlotRow,
    val signed: List<SlotRow>,
    val head: FileVersionInfo,
    val anchors: List<ValidationAnchor>,
    val signerName: String,
    /** The source was PDF/A-2u: each revision must stay so. */
    val sourceCompliant: Boolean,
)

/**
 * The `signature-apply` job (design E06 §1.3), outside a transaction and under the request's lock ([SigningLocks]), so two
 * signers authorised at once are applied one after the other, each over the revision the other left:
 *  1. reads the request, the APPLYING slot (a slot in any other state: nothing to do) and the head;
 *  2. streams the head to a temp file and checks its SHA-256 against the request's (`SOURCE_CHANGED`);
 *  3. signs it at B-B with the signer's credential, inside a transaction of its tenant (the key is read there), the claimed
 *     time the authorisation's;
 *  4. checks the head's bytes are a prefix of the output (`SIGNING_ERROR`), veraPDF 2u (`PDFA_BROKEN`), and DSS's verdict
 *     on the new signature (`SIGNING_ERROR` unless valid);
 *  5. stores the output as the request's `signature.signed-pdf` file (a new version per revision; `STORAGE`);
 *  6. in one transaction ([SignatureCompletion.signed]): the slot SIGNED, the head moved on, the check kept, audited; the
 *     request COMPLETE on its last slot.
 *
 * A failure is thrown back to the scheduler to try again, unless it is final or this is the [last] try: then the slot is
 * FAILED with its code ([SignatureCompletion.failed]). The temp files go in `finally`; the key bytes are zeroed by the
 * provider after its one use.
 */
@Service
class SignatureApplier(
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
    private val credentials: SignerCredentials,
    private val signer: PadesSigner,
    private val validation: SignatureValidation,
    private val pdfa: RecordPdfaCheck,
    private val uploads: FileUploads,
    private val files: Files,
    private val locks: SigningLocks,
    private val users: UserSummaries,
    private val completion: SignatureCompletion,
    private val transactions: TenantTransactions,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    fun apply(
        requestId: UUID,
        slotId: UUID,
        last: Boolean,
    ) {
        val tenant = TenantContext.current()
        locks.holding(tenant, requestId) {
            val job = transactions.readInTenant(tenant) { prepare(requestId, slotId) } ?: return@holding
            if (job.row.state.closed) return@holding completion.failed(slotId, NOT_OPEN)
            val work = Paths.createTempDirectory("signature-apply-")
            try {
                val (field, out, result) = signAndCheck(tenant, job, work)
                val versionId = store(job, out)
                transactions.inTenant(tenant) { completion.signed(job, field, versionId, result) }
            } catch (e: ApplyFailure) {
                log.warn("Signature {} of request {} not applied: {}", slotId, requestId, e.code)
                if (e.final || last) completion.failed(slotId, e.code) else throw e
            } catch (
                @Suppress("TooGenericExceptionCaught") e: RuntimeException,
            ) {
                log.warn("Signature {} of request {} not applied: {}", slotId, requestId, e.javaClass.simpleName)
                if (last) completion.failed(slotId, SIGNING_ERROR) else throw e
            } finally {
                work.toFile().deleteRecursively()
            }
        }
    }

    private fun prepare(
        requestId: UUID,
        slotId: UUID,
    ): ApplyJob? {
        val row = store.find(requestId)
        val slots = row?.let { store.slots(listOf(requestId)) }.orEmpty()
        val slot = slots.firstOrNull { it.id == slotId && it.state == SignatureSlotState.APPLYING }
        if (row == null || slot == null) return null
        val head = checkNotNull(validation.version(row.headVersionId)) { "the head of request $requestId is missing" }
        val name = users.names(setOfNotNull(slot.signerId))[slot.signerId].orEmpty()
        val compliant =
            documents
                .of(row.subject.kind)
                .source(row.subject)
                ?.file
                ?.compliant ?: true
        return ApplyJob(row, slot, slots.filter { it.state == SignatureSlotState.SIGNED }, head, validation.anchors(), name, compliant)
    }

    /** Steps 2 to 4: the new signature's field, the output and DSS's verdict on it. */
    private fun signAndCheck(
        tenant: TenantId,
        job: ApplyJob,
        work: Path,
    ): Triple<String, Path, PadesValidation> {
        val head = work.resolve("head.pdf")
        if (validation.download(job.head, head) != job.row.headSha256) fail(SOURCE_CHANGED, final = true)
        val out = work.resolve("signed.pdf")
        val field =
            transactions.readInTenant(tenant) {
                val credential = credentials.credentialFor(checkNotNull(job.slot.signerId))
                if (credential?.id != job.slot.credentialId) fail(SIGNING_ERROR, final = true)
                val details =
                    SignatureDetails(job.signerName, "Signed as ${roleName(job.slot.role)}", checkNotNull(job.slot.authorisedAt))
                signer.sign(head, out, checkNotNull(credential), details)
            }
        if (!isPrefix(head, out)) fail(SIGNING_ERROR, final = true)
        val verdict = pdfa.check(out)
        if (!verdict.compliant && job.sourceCompliant) fail(PDFA_BROKEN, final = verdict.error == null)
        val result = validation.validate(out, job.anchors, job.signed, field)
        val status = result.outcome(field)?.status
        if (status != SignatureStatus.VALID && status != SignatureStatus.VALID_TEST) fail(SIGNING_ERROR, final = true)
        return Triple(field, out, result)
    }

    /** Revision 1 is a new file of the request; later revisions are new versions of it. As the signing job. */
    private fun store(
        job: ApplyJob,
        out: Path,
    ): UUID {
        val tenant = TenantContext.current()
        val key = "signature-apply:${job.slot.id}:${job.slot.version}:${UUID.randomUUID()}"
        return try {
            ActorContext.asSystem(SignedPdfPurpose.JOB) {
                if (job.row.headRevision == 0) {
                    uploads.uploadFile(SignedPdfPurpose.KEY, job.row.id.toString(), FILE_NAME, out, key)
                } else {
                    val file = checkNotNull(transactions.readInTenant(tenant) { files.info(job.row.headFileId) }) { "signed file missing" }
                    uploads.uploadVersionFile(file.id, file.version, FILE_NAME, out, key)
                }
            }
        } catch (
            @Suppress("TooGenericExceptionCaught") e: RuntimeException,
        ) {
            log.warn("Signed revision of request {} not stored: {}", job.row.id, e.javaClass.simpleName)
            throw ApplyFailure(STORAGE, final = false)
        }
    }

    /** Whether [head]'s bytes are the first bytes of [out] (an incremental update, design E06 §1.1). */
    private fun isPrefix(
        head: Path,
        out: Path,
    ): Boolean =
        Paths.size(out) > Paths.size(head) &&
            BufferedInputStream(Paths.newInputStream(head)).use { a ->
                BufferedInputStream(Paths.newInputStream(out)).use { b ->
                    val left = ByteArray(BUFFER)
                    val right = ByteArray(BUFFER)
                    var n = a.readNBytes(left, 0, BUFFER)
                    var same = true
                    while (same && n > 0) {
                        same = b.readNBytes(right, 0, n) == n && Arrays.equals(left, 0, n, right, 0, n)
                        n = a.readNBytes(left, 0, BUFFER)
                    }
                    same
                }
            }

    companion object {
        const val SOURCE_CHANGED = "SOURCE_CHANGED"
        const val PDFA_BROKEN = "PDFA_BROKEN"
        const val SIGNING_ERROR = "SIGNING_ERROR"
        const val STORAGE = "STORAGE"
        const val NOT_OPEN = "NOT_OPEN"
        const val FILE_NAME = "signed-document.pdf"
        private const val BUFFER = 64 * 1024

        /** The role as the signature's `/Reason` says it ("Signed as Chair"): never a title. */
        fun roleName(role: SignatureRole): String =
            when (role) {
                SignatureRole.CHAIR -> "Chair"
                SignatureRole.SECRETARY -> "Secretary"
                SignatureRole.ISSUER -> "Issuing secretary"
            }
    }
}

/**
 * The end of a signature (design E06 §1.2, §1.3), inside the job's transactions: SIGNED with the head moved on, or FAILED
 * with a code; the request COMPLETE once no slot is left to sign.
 */
@Component
class SignatureCompletion(
    private val store: SignatureRequestStore,
    private val signing: SigningStore,
    private val documents: SignableRegistry,
    private val validation: SignatureValidation,
    private val evidence: SigningEvidence,
    private val notifier: SignatureNotifier,
    private val files: Files,
    private val events: ApplicationEventPublisher,
    private val audit: AuditLog,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /**
     * [job]'s slot SIGNED as the next revision, stored as [versionId], its evidence hash chained to the previous revision's
     * signature; the head moved on; [result] kept as the job's check; audited `signature.applied`. A slot or request that
     * moved on meanwhile leaves the stored version an orphan (logged, never referenced).
     */
    fun signed(
        job: ApplyJob,
        field: String,
        versionId: UUID,
        result: PadesValidation,
    ) {
        val row = store.lock(job.row.id)
        val slots = store.slots(listOf(job.row.id))
        val slot = slots.firstOrNull { it.id == job.slot.id && it.state == SignatureSlotState.APPLYING }
        val moved = row == null || row.state.closed || row.headRevision != job.row.headRevision
        if (moved || slot == null) {
            log.warn("Signed revision {} of request {} is an orphan: the request moved on", versionId, job.row.id)
            if (row != null && row.headRevision != job.row.headRevision) throw ApplyFailure(SignatureApplier.STORAGE, final = false)
            if (row != null && slot != null) failSlot(slot, SignatureApplier.NOT_OPEN)
            return
        }
        val stored = checkNotNull(files.version(versionId)) { "stored signed revision missing" }
        val at = clock.instant().truncatedTo(ChronoUnit.MICROS)
        val revision =
            SignedRevision(row.headRevision + 1, field, stored.fileId, stored.id, stored.sha256.lowercase(), stored.sizeBytes, at)
        val previous = slots.filter { it.state == SignatureSlotState.SIGNED }.maxByOrNull { checkNotNull(it.revision) }?.evidenceSha256
        val chained = evidence.chained(evidence.recanonical(checkNotNull(signing.evidence(slot.id))), previous)
        check(signing.signed(slot, revision, chained, previous)) { "the APPLYING slot moved on" }
        check(signing.moveHead(row, revision)) { "the locked request moved on" }
        val after =
            slots.map {
                if (it.id == slot.id) it.copy(state = SignatureSlotState.SIGNED, fieldName = field, revision = revision.revision) else it
            }
        validation.record(row.id, revision.revision, revision.sha256, result, after.filter { it.state == SignatureSlotState.SIGNED }, null)
        audit.record(
            "signature.applied",
            SignatureRequestService.OBJECT_TYPE,
            row.id.toString(),
            after =
                mapOf(
                    "slotId" to slot.id.toString(),
                    "role" to slot.role.name,
                    "signerId" to slot.signerId?.toString(),
                    "revision" to revision.revision,
                    "fieldName" to field,
                    "outputSha256" to revision.sha256,
                    "fileVersionId" to stored.id.toString(),
                    "evidenceSha256" to chained,
                    "previousEvidenceSha256" to previous,
                ),
        )
        val tenant = TenantContext.current().value
        events.publishEvent(DocumentSigned(tenant, row.id, slot.id, revision.revision, row.subject.kind, row.subject.id))
        val facts = after.map { SlotFacts(it.id, it.signerId, it.state) }
        if (SignatureRequestRules.afterSigning(row.state, facts) == SignatureRequestState.COMPLETE) {
            complete(row.copy(version = row.version + 1, headRevision = revision.revision))
        }
    }

    /** [slotId], still APPLYING, FAILED with [code]; audited `signature.failed`. In a transaction of its own. */
    fun failed(
        slotId: UUID,
        code: String,
    ) = transactions.inTenant(TenantContext.current()) {
        signing.slot(slotId)?.takeIf { it.state == SignatureSlotState.APPLYING }?.let { failSlot(it, code) }
        Unit
    }

    /** [slot] FAILED with [code]; audited `signature.failed`. Inside a transaction. */
    private fun failSlot(
        slot: SlotRow,
        code: String,
    ) {
        if (!signing.failed(slot, code)) return
        audit.record(
            "signature.failed",
            SignatureRequestService.OBJECT_TYPE,
            slot.requestId.toString(),
            after =
                mapOf("slotId" to slot.id.toString(), "role" to slot.role.name, "signerId" to slot.signerId?.toString(), "error" to code),
        )
    }

    private fun complete(row: RequestRow) {
        val at = clock.instant().truncatedTo(ChronoUnit.MICROS)
        check(store.close(row, SignatureRequestState.COMPLETE, at, null)) { "the locked request moved on" }
        audit.record(
            "signature.request.completed",
            SignatureRequestService.OBJECT_TYPE,
            row.id.toString(),
            after = mapOf("subjectKind" to row.subject.kind.name, "subjectId" to row.subject.id.toString(), "revision" to row.headRevision),
        )
        events.publishEvent(SignatureRequestCompleted(TenantContext.current().value, row.id, row.subject.kind, row.subject.id))
        documents.of(row.subject.kind).source(row.subject)?.let { notifier.completed(row, it) }
    }
}

/** A failed step: [code], and whether trying again cannot help. */
private fun fail(
    code: String,
    final: Boolean,
): Nothing = throw ApplyFailure(code, final)
