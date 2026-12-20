package com.memo.signature.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.SIGNATURE
import com.memo.jooq.tables.references.SIGNATURE_CHECK
import com.memo.jooq.tables.references.SIGNATURE_REQUEST
import org.jooq.JSONB
import org.springframework.stereotype.Repository
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.util.UUID

/** A slot's authorisation (design E06 §1.3): who signs with which certificate, when, and ADR-0051's evidence. */
data class Authorisation(
    val signerId: UUID,
    val credentialId: UUID,
    val certificateSha256: String,
    val at: Instant,
    /** The evidence as stored (canonical JSON object). */
    val evidence: String,
    val evidenceSha256: String,
)

/** What the signing job wrote: the revision, the signature's field and the stored file. */
data class SignedRevision(
    val revision: Int,
    val fieldName: String,
    val fileId: UUID,
    val fileVersionId: UUID,
    val sha256: String,
    val sizeBytes: Long,
    val signedAt: Instant,
)

/** One line of a check as stored (design E06 §1.4): the slot and field, the status and DSS's own words. */
data class CheckLine(
    val slot: UUID?,
    val field: String,
    val status: String,
    val indication: String?,
    val subIndication: String?,
)

/** A check to write (append-only). */
data class NewCheck(
    val id: UUID,
    val requestId: UUID,
    val revision: Int,
    val headSha256: String,
    val lines: List<CheckLine>,
    val documentTimestamps: Int,
    val reportSha256: String,
    val requestedBy: UUID?,
    val at: Instant,
)

/**
 * The signing writes (design E06 §1.2, §1.3, §4.3), inside a tenant transaction: each a guarded update on the version (the
 * guard triggers require version + 1), false when the row moved on since it was read.
 */
@Repository
class SigningStore(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
) {
    /** [slot] WAITING or FAILED → APPLYING by [a] (the signer set when it was open), its earlier error cleared. */
    fun authorise(
        slot: SlotRow,
        a: Authorisation,
    ): Boolean {
        check(SignatureRequestRules.slotMove(slot.state, SignatureSlotState.APPLYING)) { "slot ${slot.id} cannot move from ${slot.state}" }
        val s = SIGNATURE
        return tenantDsl
            .current()
            .update(s)
            .set(s.STATE, SignatureSlotState.APPLYING.name)
            .set(s.SIGNER_ID, a.signerId)
            .set(s.ERROR, null as String?)
            .set(s.CREDENTIAL_ID, a.credentialId)
            .set(s.CERTIFICATE_SHA256, a.certificateSha256)
            .set(s.AUTHORISED_AT, utc(a.at))
            .set(s.EVIDENCE, JSONB.valueOf(a.evidence))
            .set(s.EVIDENCE_SHA256, a.evidenceSha256)
            .set(s.PREVIOUS_EVIDENCE_SHA256, null as String?)
            .set(s.VERSION, slot.version + 1)
            .where(s.ID.eq(slot.id), s.VERSION.eq(slot.version))
            .execute() == 1
    }

    /** A WAITING [slot] named for [signerId] by a manager (E06 T4), or named again when its signer no longer reads (T5). */
    fun name(
        slot: SlotRow,
        signerId: UUID,
    ): Boolean {
        val s = SIGNATURE
        return tenantDsl
            .current()
            .update(s)
            .set(s.SIGNER_ID, signerId)
            .set(s.VERSION, slot.version + 1)
            .where(
                s.ID.eq(slot.id),
                s.VERSION.eq(slot.version),
                s.SIGNER_ID.isNotDistinctFrom(slot.signerId),
                s.STATE.eq(SignatureSlotState.WAITING.name),
            ).execute() == 1
    }

    /** [slot] APPLYING → SIGNED as [r], its evidence hash now chained to the previous revision's ([previous]). */
    fun signed(
        slot: SlotRow,
        r: SignedRevision,
        evidenceSha256: String,
        previous: String?,
    ): Boolean {
        check(SignatureRequestRules.slotMove(slot.state, SignatureSlotState.SIGNED)) { "slot ${slot.id} cannot move from ${slot.state}" }
        val s = SIGNATURE
        return tenantDsl
            .current()
            .update(s)
            .set(s.STATE, SignatureSlotState.SIGNED.name)
            .set(s.REVISION, r.revision)
            .set(s.FIELD_NAME, r.fieldName)
            .set(s.FILE_ID, r.fileId)
            .set(s.FILE_VERSION_ID, r.fileVersionId)
            .set(s.SHA256, r.sha256)
            .set(s.SIZE_BYTES, r.sizeBytes)
            .set(s.SIGNED_AT, utc(r.signedAt))
            .set(s.EVIDENCE_SHA256, evidenceSha256)
            .set(s.PREVIOUS_EVIDENCE_SHA256, previous)
            .set(s.VERSION, slot.version + 1)
            .where(s.ID.eq(slot.id), s.VERSION.eq(slot.version), s.STATE.eq(SignatureSlotState.APPLYING.name))
            .execute() == 1
    }

    /** [slot] APPLYING → FAILED with [code]. */
    fun failed(
        slot: SlotRow,
        code: String,
    ): Boolean {
        check(SignatureRequestRules.slotMove(slot.state, SignatureSlotState.FAILED)) { "slot ${slot.id} cannot move from ${slot.state}" }
        val s = SIGNATURE
        return tenantDsl
            .current()
            .update(s)
            .set(s.STATE, SignatureSlotState.FAILED.name)
            .set(s.ERROR, code)
            .set(s.VERSION, slot.version + 1)
            .where(s.ID.eq(slot.id), s.VERSION.eq(slot.version), s.STATE.eq(SignatureSlotState.APPLYING.name))
            .execute() == 1
    }

    /** [row]'s head moves to [r] (one revision forward). */
    fun moveHead(
        row: RequestRow,
        r: SignedRevision,
    ): Boolean {
        val q = SIGNATURE_REQUEST
        return tenantDsl
            .current()
            .update(q)
            .set(q.HEAD_REVISION, r.revision)
            .set(q.HEAD_FILE_ID, r.fileId)
            .set(q.HEAD_VERSION_ID, r.fileVersionId)
            .set(q.HEAD_SHA256, r.sha256)
            .set(q.HEAD_SIZE_BYTES, r.sizeBytes)
            .set(q.VERSION, row.version + 1)
            .where(q.ID.eq(row.id), q.VERSION.eq(row.version), q.STATE.eq(SignatureRequestState.OPEN.name))
            .execute() == 1
    }

    /** Appends [check]. */
    fun insertCheck(check: NewCheck) {
        val c = SIGNATURE_CHECK
        tenantDsl
            .current()
            .insertInto(c)
            .set(c.ID, check.id)
            .set(c.TENANT_ID, tenantDsl.tenant().value)
            .set(c.REQUEST_ID, check.requestId)
            .set(c.REVISION, check.revision)
            .set(c.HEAD_SHA256, check.headSha256)
            .set(c.RESULTS, JSONB.valueOf(json.writeValueAsString(check.lines)))
            .set(c.DOCUMENT_TIMESTAMPS, check.documentTimestamps)
            .set(c.REPORT_SHA256, check.reportSha256)
            .set(c.REQUESTED_BY, check.requestedBy)
            .set(c.CHECKED_AT, utc(check.at))
            .execute()
    }

    /** At most [limit] SIGNED slots after [after] by id (the weekly fixity run's pages). */
    fun signedAfter(
        after: UUID?,
        limit: Int,
    ): List<SlotRow> =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE)
            .where(
                SIGNATURE.STATE.eq(SignatureSlotState.SIGNED.name),
                after?.let { SIGNATURE.ID.gt(it) } ?: org.jooq.impl.DSL
                    .noCondition(),
            ).orderBy(SIGNATURE.ID)
            .limit(limit)
            .fetch(::toSlotRow)

    /** At most [limit] slots still APPLYING that were authorised before [before], the oldest first (the stale sweep). */
    fun applyingBefore(
        before: Instant,
        limit: Int,
    ): List<SlotRow> =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE)
            .where(SIGNATURE.STATE.eq(SignatureSlotState.APPLYING.name), SIGNATURE.AUTHORISED_AT.lt(utc(before)))
            .orderBy(SIGNATURE.AUTHORISED_AT, SIGNATURE.ID)
            .limit(limit)
            .fetch(::toSlotRow)

    /** One slot by its id. */
    fun slot(id: UUID): SlotRow? =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE)
            .where(SIGNATURE.ID.eq(id))
            .fetchOne(::toSlotRow)

    /** [slotId]'s stored evidence (canonical JSON), for the chain's recomputation. */
    fun evidence(slotId: UUID): String? =
        tenantDsl
            .current()
            .select(SIGNATURE.EVIDENCE)
            .from(SIGNATURE)
            .where(SIGNATURE.ID.eq(slotId))
            .fetchOne()
            ?.value1()
            ?.data()
}
