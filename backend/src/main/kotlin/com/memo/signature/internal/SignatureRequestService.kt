package com.memo.signature.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.RefusedException
import com.memo.common.web.refuseIf
import com.memo.signature.SignableDocuments
import com.memo.signature.SignableSource
import com.memo.signature.SignatureLevel
import com.memo.signature.SignatureRequestOpened
import com.memo.signature.SignatureRequests
import com.memo.signature.SignatureSubject
import com.memo.signature.SignerCredentials
import com.memo.signature.SlotPlan
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Service
import java.security.MessageDigest
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.HexFormat
import java.util.UUID

/** Not there, or not the actor's to see: the same 404 either way (design E06 §3). */
class SignatureNotFoundException : RuntimeException("Signatures not found")

/**
 * Opening, superseding and cancelling requests (design E06 §1.2, §3), inside the caller's tenant transaction. A request
 * opens on a READY subject whose committee's policy lists roles, while signing is on: by the system when the subject
 * becomes READY, or by one of its managers (a record or extract made before signing was switched on, or after a cancel).
 * Its slots are named where the subject's module knows the signer; the signers are told. Audited.
 */
@Service
class SignatureRequestService(
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
    private val credentials: SignerCredentials,
    private val notifier: SignatureNotifier,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
    private val clock: Clock,
) : SignatureRequests {
    override fun open(subject: SignatureSubject): UUID? {
        val docs = documents.of(subject.kind)
        val source = if (credentials.enabled) docs.source(subject)?.takeIf { it.ready && it.file != null } else null
        val plans = source?.let { docs.slots(subject) }.orEmpty()
        return if (source == null || plans.isEmpty()) null else create(subject, source, plans)?.id
    }

    /**
     * A manager opens a request on [subject] (`POST /signatures/requests`): 404 for someone who may not read it, 403 for a
     * reader who does not manage it, 409 `SIGNING_OFF`, `NOT_READY`, `NOTHING_TO_SIGN`, `ALREADY_OPEN`.
     */
    fun openByHand(subject: SignatureSubject): RequestRow {
        val docs = documents.of(subject.kind)
        requireManager(docs, subject)
        refuseIf(!credentials.enabled, SIGNING_OFF) { "Signing is switched off on this installation." }
        val source = docs.source(subject) ?: throw SignatureNotFoundException()
        refuseIf(
            !source.ready || source.file == null,
            NOT_READY,
        ) { "Only a made document, and the current version of a record, can be signed." }
        val plans = docs.slots(subject)
        refuseIf(plans.isEmpty(), NOTHING_TO_SIGN) { "The committee type lists nobody to sign this kind of document." }
        return create(subject, source, plans) ?: throw RefusedException(ALREADY_OPEN, "This document already has signatures.")
    }

    override fun supersede(
        previous: SignatureSubject,
        by: UUID?,
    ) {
        val row = store.lockOpen(previous) ?: return
        val next = SignatureRequestRules.supersede(row.state) ?: return
        check(store.close(row, next, now(), actorOrNull(), supersededBy = by)) { "the locked request moved on" }
        val voided = store.voidWaiting(row.id)
        audit.record(
            "signature.request.superseded",
            OBJECT_TYPE,
            row.id.toString(),
            after = subjectOf(row) + mapOf("by" to by?.toString(), "voidedSlots" to voided),
        )
    }

    /**
     * A manager cancels [id] with [reason] at [expectedVersion] (`POST …/cancel`): 404, 403 as [openByHand]; 409 `NOT_OPEN`,
     * `BUSY`; 412 when it moved on. Its waiting slots are void. Audited with the reason's SHA-256, never the reason.
     */
    fun cancel(
        id: UUID,
        reason: String,
        expectedVersion: Long,
    ): RequestRow {
        val row = store.lock(id) ?: throw SignatureNotFoundException()
        requireManager(documents.of(row.subject.kind), row.subject)
        val slots = store.slots(listOf(id))
        val next = SignatureRequestRules.cancel(row.state, slots.map { SlotFacts(it.id, it.signerId, it.state) })
        if (row.version != expectedVersion) throw ConcurrentModificationException("signature request $id", expectedVersion)
        check(store.close(row, next, now(), actorOrNull(), cancelReason = reason)) { "the locked request moved on" }
        val voided = store.voidWaiting(id)
        audit.record(
            "signature.request.cancelled",
            OBJECT_TYPE,
            id.toString(),
            after = subjectOf(row) + mapOf("reasonSha256" to sha256(reason), "voidedSlots" to voided),
        )
        return checkNotNull(store.find(id))
    }

    override fun fullySigned(subject: SignatureSubject): Boolean =
        store.ofSubject(subject).any { it.state == SignatureRequestState.COMPLETE }

    private fun requireManager(
        docs: SignableDocuments,
        subject: SignatureSubject,
    ) {
        val access = docs.access(subject)
        if (!access.read) throw SignatureNotFoundException()
        if (!access.manage) {
            throw ForbiddenException(null, "NOT_A_MANAGER", "Only a secretary of the committee asks for and cancels signatures.")
        }
    }

    /** Writes the request and its slots (a person named once; a repeat is left open); null when a live one exists. */
    private fun create(
        subject: SignatureSubject,
        source: SignableSource,
        plans: List<SlotPlan>,
    ): RequestRow? {
        val file = checkNotNull(source.file)
        val at = now()
        val by = actorOrNull()
        val row =
            RequestRow(
                id = ids.next(),
                subject = subject,
                forumId = source.forumId,
                level = SignatureLevel.PADES_B_B,
                sourceFileId = file.fileId,
                sourceVersionId = file.fileVersionId,
                sourceSha256 = file.sha256.lowercase(),
                pages = file.pages,
                lockUntil = file.lockUntil,
                state = SignatureRequestState.OPEN,
                headRevision = 0,
                headFileId = file.fileId,
                headVersionId = file.fileVersionId,
                headSha256 = file.sha256.lowercase(),
                headSizeBytes = file.sizeBytes,
                openedBy = by,
                openedAt = at,
                closedAt = null,
                closedBy = null,
                cancelReason = null,
                supersededBy = null,
                version = 0,
            )
        val named = mutableSetOf<UUID>()
        val slots =
            plans.mapIndexed { i, plan ->
                val signer = plan.signerId?.takeIf(named::add)
                SlotRow(
                    ids.next(),
                    row.id,
                    i + 1,
                    plan.role,
                    signer,
                    SignatureSlotState.WAITING,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    at,
                    0,
                )
            }
        if (!store.insert(row, slots)) return null
        auditOpened(row, slots)
        notifier.requested(row, slots, source, except = by)
        events.publishEvent(SignatureRequestOpened(TenantContext.current().value, row.id, subject.kind, subject.id))
        return row
    }

    private fun auditOpened(
        row: RequestRow,
        slots: List<SlotRow>,
    ) = audit.record(
        "signature.request.opened",
        OBJECT_TYPE,
        row.id.toString(),
        after =
            subjectOf(row) +
                mapOf(
                    "sourceSha256" to row.sourceSha256,
                    "pages" to row.pages,
                    "level" to row.level.name,
                    "slots" to slots.map { mapOf("role" to it.role.name, "signerId" to it.signerId?.toString()) },
                ),
    )

    private fun subjectOf(row: RequestRow): Map<String, Any?> =
        mapOf("subjectKind" to row.subject.kind.name, "subjectId" to row.subject.id.toString(), "forumId" to row.forumId.toString())

    private fun now() = clock.instant().truncatedTo(ChronoUnit.MICROS)

    companion object {
        const val OBJECT_TYPE = "signature_request"
        const val SIGNING_OFF = "SIGNING_OFF"
        const val NOT_READY = "NOT_READY"
        const val NOTHING_TO_SIGN = "NOTHING_TO_SIGN"
        const val ALREADY_OPEN = "ALREADY_OPEN"
    }
}

/** A text's SHA-256 in lower-case hex (a cancel's reason is audited by it). */
private fun sha256(text: String): String =
    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)))
