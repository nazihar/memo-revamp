package com.memo.signature.internal

import com.memo.audit.AuditLog
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileContents
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.signature.SignatureStatus
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.io.OutputStream
import java.nio.file.Path
import java.security.DigestOutputStream
import java.security.MessageDigest
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.HexFormat
import java.util.UUID
import java.nio.file.Files as Paths

/**
 * Validates a request's document (design E06 §1.4) and keeps the check: DSS offline against every anchor of the tenant
 * (retired ones too, for the signatures made before), each SIGNED slot's field expected (a removed signature reads
 * CHANGED), each line matched to its slot by field name; and the head streamed to a temp file, its SHA-256 computed on
 * the way.
 */
@Component
class SignatureValidation(
    private val validator: PadesValidator,
    private val anchors: TrustAnchors,
    private val signing: SigningStore,
    private val files: Files,
    private val contents: FileContents,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    /** The tenant's anchors as validation takes them, inside a tenant transaction. */
    fun anchors(): List<ValidationAnchor> = anchors.all().map { it.forValidation() }

    /** [file] validated with [anchors], the [signed] slots' fields (and [also]) expected. Outside a transaction. */
    fun validate(
        file: Path,
        anchors: List<ValidationAnchor>,
        signed: List<SlotRow>,
        also: String? = null,
    ): PadesValidation = validator.validate(file, anchors, signed.mapNotNull { it.fieldName } + listOfNotNull(also))

    /** Writes version [version]'s plaintext to [to]; its SHA-256 (hex). Outside a transaction. */
    fun download(
        version: FileVersionInfo,
        to: Path,
    ): String {
        val digest = MessageDigest.getInstance("SHA-256")
        Paths.newOutputStream(to).use { out -> DigestOutputStream(out, digest).use { contents.write(version, it as OutputStream) } }
        return HexFormat.of().formatHex(digest.digest())
    }

    /** The stored version [versionId], inside a tenant transaction. */
    fun version(versionId: UUID): FileVersionInfo? = files.version(versionId)

    /**
     * Keeps [validation] of [request]'s head at [revision] ([headSha256]) as a check asked for by [by] (null: the system),
     * its lines matched to [slots] by field; audited `signature.checked`. Inside a tenant transaction.
     */
    fun record(
        request: UUID,
        revision: Int,
        headSha256: String,
        validation: PadesValidation,
        slots: List<SlotRow>,
        by: UUID?,
    ): List<SignatureStatus> {
        val lines =
            validation.signatures.map { o ->
                CheckLine(slots.firstOrNull { it.fieldName == o.fieldName }?.id, o.fieldName, o.status.name, o.indication, o.subIndication)
            }
        val at = clock.instant().truncatedTo(ChronoUnit.MICROS)
        val check =
            NewCheck(ids.next(), request, revision, headSha256, lines, validation.documentTimestamps, validation.reportSha256, by, at)
        signing.insertCheck(check)
        audit.record(
            "signature.checked",
            SignatureRequestService.OBJECT_TYPE,
            request.toString(),
            after =
                mapOf(
                    "checkId" to check.id.toString(),
                    "revision" to revision,
                    "headSha256" to headSha256,
                    "statuses" to lines.map { mapOf("slotId" to it.slot?.toString(), "field" to it.field, "status" to it.status) },
                    "reportSha256" to validation.reportSha256,
                ),
        )
        return validation.signatures.map { it.status }
    }
}

/**
 * Checking a request's signatures (design E06 §3 `POST …/check`, §5): a reader of the document asks (10 a minute each, the
 * controller's rate limit), the `signature-check` job validates the head and keeps the check, and the request view shows
 * it as `lastCheck`. Asks while a check of the same head waits join it ([SignatureJobs.check]).
 */
@Service
class SignatureChecks(
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
    private val validation: SignatureValidation,
    private val jobs: SignatureJobs,
    private val transactions: TenantTransactions,
) {
    /** The actor asks for a check of [id]'s head: 404 unless they read its document. Inside a tenant transaction. */
    fun ask(id: UUID) {
        val row = store.find(id) ?: throw SignatureNotFoundException()
        if (!documents.of(row.subject.kind).access(row.subject).read) throw SignatureNotFoundException()
        jobs.check(id, row.headRevision, actorOrNull())
    }

    /** The `signature-check` job: the head as it is now, validated and kept. Outside a transaction. */
    fun run(
        requestId: UUID,
        requestedBy: UUID?,
    ) {
        val tenant = TenantContext.current()
        val prepared =
            transactions.readInTenant(tenant) {
                store.find(requestId)?.let { row ->
                    validation.version(row.headVersionId)?.let { v ->
                        Prepared(row, store.slots(listOf(requestId)), validation.anchors(), v)
                    }
                }
            } ?: return
        val work = Paths.createTempDirectory("signature-check-")
        try {
            val head = work.resolve("head.pdf")
            val sha = validation.download(prepared.version, head)
            val signed = prepared.slots.filter { it.state == SignatureSlotState.SIGNED }
            val result = validation.validate(head, prepared.anchors, signed)
            val row = prepared.row
            transactions.inTenant(tenant) { validation.record(row.id, row.headRevision, sha, result, signed, requestedBy) }
        } finally {
            work.toFile().deleteRecursively()
        }
    }

    private data class Prepared(
        val row: RequestRow,
        val slots: List<SlotRow>,
        val anchors: List<ValidationAnchor>,
        val version: FileVersionInfo,
    )
}
