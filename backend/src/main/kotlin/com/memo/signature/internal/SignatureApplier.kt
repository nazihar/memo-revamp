package com.memo.signature.internal

import com.memo.audit.AuditLog
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.files.GeneratedFiles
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
import java.io.OutputStream
import java.nio.file.Path
import java.security.DigestInputStream
import java.security.MessageDigest
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.Arrays
import java.util.HexFormat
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

/** What the job made: the new signature's field, the output, its SHA-256 (hex) and DSS's verdict on it. */
data class SignedOutput(
    val field: String,
    val file: Path,
    val sha256: String,
    val validation: PadesValidation,
)

/**
 * The `signature-apply` job (design E06 §1.3), outside a transaction and under the request's lock ([SigningLocks]), so two
 * signers authorised at once are applied one after the other, each over the revision the other left (a try that finds the
 * lock taken is busy: it does nothing and the scheduler runs it again soon):
 *  1. reads the request, the APPLYING slot (a slot in any other state: nothing to do) and the head;
 *  2. streams the head to a temp file and checks its SHA-256 against the request's (`SOURCE_CHANGED`);
 *  3. signs it at B-B with the signer's credential, the claimed time the authorisation's: the credential is read in a short
 *     transaction, the signing runs outside one (the `software` provider reads its wrapped key in a short transaction of
 *     its own);
 *  4. checks the head's bytes are a prefix of the output (`SIGNING_ERROR`), veraPDF 2u (`PDFA_BROKEN`), and DSS's verdict
 *     on the new signature (`SIGNING_ERROR` unless valid), and hashes the output;
 *  5. stores the output as the request's `signature.signed-pdf` file (a new version per revision; `STORAGE`), through
 *     the generated-files path without the malware scan: the output is the scanned record plus our own signature (E10 C12);
 *  6. in one transaction ([SignatureCompletion.signed]): the stored version's SHA-256 must be the output's (`STORAGE`
 *     otherwise), then the slot SIGNED, the head moved on, the check kept, audited; the request COMPLETE on its last slot.
 *
 * A failure, wherever it happens (the lock, the reads, a step), is thrown back to the scheduler to try again, unless it is
 * final or this is the [last] try: then the slot is FAILED with its code ([SignatureCompletion.failed]; `SIGNING_ERROR` for
 * anything but an [ApplyFailure]), best effort. A slot that still stays APPLYING (the failure could not be recorded either)
 * is failed by [StaleSigning]'s sweep. The temp files go in `finally`; the provider zeroes the decrypted key bytes after
 * their one use (the parsed `PrivateKey` lives until garbage collection).
 */
@Service
class SignatureApplier(
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
    private val credentials: SignerCredentials,
    private val signer: PadesSigner,
    private val validation: SignatureValidation,
    private val pdfa: RecordPdfaCheck,
    private val generated: GeneratedFiles,
    private val files: Files,
    private val locks: SigningLocks,
    private val users: UserSummaries,
    private val completion: SignatureCompletion,
    private val transactions: TenantTransactions,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** One try of the job; false when it was busy (another try of the request holds its lock): run it again soon. */
    fun apply(
        requestId: UUID,
        slotId: UUID,
        last: Boolean,
    ): Boolean {
        val tenant = TenantContext.current()
        try {
            return locks.tryHolding(tenant, requestId) { attempt(tenant, requestId, slotId) }
        } catch (e: ApplyFailure) {
            log.warn("Signature {} of request {} not applied: {}", slotId, requestId, e.code)
            if (!e.final && !last) throw e
            failOrRethrow(slotId, e.code, e)
        } catch (
            @Suppress("TooGenericExceptionCaught") e: Throwable,
        ) {
            log.warn("Signature {} of request {} not applied: {}", slotId, requestId, e.javaClass.simpleName)
            if (!last) throw e
            failOrRethrow(slotId, SIGNING_ERROR, e)
        }
        return true
    }

    private fun attempt(
        tenant: TenantId,
        requestId: UUID,
        slotId: UUID,
    ) {
        val job = transactions.readInTenant(tenant) { prepare(requestId, slotId) } ?: return
        if (job.row.state.closed) return completion.failed(slotId, NOT_OPEN)
        val work = Paths.createTempDirectory("signature-apply-")
        try {
            val output = signAndCheck(tenant, job, work)
            val versionId = store(job, output.file)
            transactions.inTenant(tenant) { completion.signed(job, output, versionId) }
        } finally {
            work.toFile().deleteRecursively()
        }
    }

    /**
     * The last try, or a final failure: [slotId] FAILED with [code], best effort. [cause] is thrown again when that could not
     * be recorded (the slot stays APPLYING for [StaleSigning]'s sweep), or when it is an [Error].
     */
    private fun failOrRethrow(
        slotId: UUID,
        code: String,
        cause: Throwable,
    ) {
        try {
            completion.failed(slotId, code)
        } catch (
            @Suppress("TooGenericExceptionCaught") e: RuntimeException,
        ) {
            log.error("Signature {} could not be marked FAILED: it stays APPLYING until the sweep", slotId, e)
            cause.addSuppressed(e)
            throw cause
        }
        if (cause is Error) throw cause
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

    /** Steps 2 to 4: the new signature's field, the output, its SHA-256 and DSS's verdict on it. */
    private fun signAndCheck(
        tenant: TenantId,
        job: ApplyJob,
        work: Path,
    ): SignedOutput {
        val head = work.resolve("head.pdf")
        if (validation.download(job.head, head) != job.row.headSha256) fail(SOURCE_CHANGED, final = true)
        val out = work.resolve("signed.pdf")
        val credential = transactions.readInTenant(tenant) { credentials.credentialFor(checkNotNull(job.slot.signerId)) }
        if (credential == null || credential.id != job.slot.credentialId) fail(SIGNING_ERROR, final = true)
        val details = SignatureDetails(job.signerName, "Signed as ${roleName(job.slot.role)}", checkNotNull(job.slot.authorisedAt))
        val field = signer.sign(head, out, credential, details)
        if (!isPrefix(head, out)) fail(SIGNING_ERROR, final = true)
        val verdict = pdfa.check(out)
        if (!verdict.compliant && job.sourceCompliant) fail(PDFA_BROKEN, final = verdict.error == null)
        val result = validation.validate(out, job.anchors, job.signed, field)
        val status = result.outcome(field)?.status
        if (status != SignatureStatus.VALID && status != SignatureStatus.VALID_TEST) fail(SIGNING_ERROR, final = true)
        return SignedOutput(field, out, sha256(out), result)
    }

    /** [file]'s SHA-256 (hex), streamed. */
    private fun sha256(file: Path): String {
        val digest = MessageDigest.getInstance("SHA-256")
        DigestInputStream(Paths.newInputStream(file), digest).use { it.transferTo(OutputStream.nullOutputStream()) }
        return HexFormat.of().formatHex(digest.digest())
    }

    /**
     * Revision 1 is a new file of the request; later revisions are new versions of it. As the signing job, through
     * [GeneratedFiles] (no scan: ADR-0029 amendment of ADR-0075, E10 C12).
     */
    private fun store(
        job: ApplyJob,
        out: Path,
    ): UUID {
        val tenant = TenantContext.current()
        val key = "signature-apply:${job.slot.id}:${job.slot.version}:${UUID.randomUUID()}"
        return try {
            ActorContext.asSystem(SignedPdfPurpose.JOB) {
                if (job.row.headRevision == 0) {
                    generated.store(SignedPdfPurpose.KEY, job.row.id.toString(), FILE_NAME, out, null, key)
                } else {
                    val file = checkNotNull(transactions.readInTenant(tenant) { files.info(job.row.headFileId) }) { "signed file missing" }
                    generated.storeVersion(file.id, file.version, FILE_NAME, out, null, key)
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
     * [job]'s slot SIGNED as the next revision, [output] stored as [versionId], its evidence hash chained to the previous
     * revision's signature; the head moved on; the output's validation kept as the job's check; audited `signature.applied`.
     * A slot or request that moved on meanwhile leaves the stored version an orphan (logged, never referenced); so does a
     * stored version whose SHA-256 is not the output's, the bytes validated (`STORAGE`, tried again).
     */
    fun signed(
        job: ApplyJob,
        output: SignedOutput,
        versionId: UUID,
    ) {
        val field = output.field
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
        if (stored.sha256.lowercase() != output.sha256) {
            log.warn("Signed revision {} of request {} is an orphan: it is not the output validated", versionId, job.row.id)
            throw ApplyFailure(SignatureApplier.STORAGE, final = false)
        }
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
        val signedNow = after.filter { it.state == SignatureSlotState.SIGNED }
        validation.record(row.id, revision.revision, revision.sha256, output.validation, signedNow, null)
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

    /**
     * [slotId], still APPLYING (and, for the sweep, authorised before [staleBefore]), FAILED with [code]; audited
     * `signature.failed`. In a transaction of its own.
     */
    fun failed(
        slotId: UUID,
        code: String,
        staleBefore: Instant? = null,
    ) = transactions.inTenant(TenantContext.current()) {
        signing
            .slot(slotId)
            ?.takeIf { it.state == SignatureSlotState.APPLYING }
            ?.takeIf { staleBefore == null || checkNotNull(it.authorisedAt) < staleBefore }
            ?.let { failSlot(it, code, stale = staleBefore != null) }
        Unit
    }

    /** [slot] FAILED with [code]; audited `signature.failed` ([stale]: by the sweep). Inside a transaction. */
    private fun failSlot(
        slot: SlotRow,
        code: String,
        stale: Boolean = false,
    ) {
        if (!signing.failed(slot, code)) return
        val what = mapOf("slotId" to slot.id.toString(), "role" to slot.role.name, "signerId" to slot.signerId?.toString(), "error" to code)
        audit.record(
            "signature.failed",
            SignatureRequestService.OBJECT_TYPE,
            slot.requestId.toString(),
            after = if (stale) what + ("stale" to true) else what,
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
