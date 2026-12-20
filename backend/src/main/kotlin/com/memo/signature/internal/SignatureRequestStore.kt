package com.memo.signature.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.SignatureRecord
import com.memo.jooq.tables.records.SignatureRequestRecord
import com.memo.jooq.tables.references.SIGNATURE
import com.memo.jooq.tables.references.SIGNATURE_CHECK
import com.memo.jooq.tables.references.SIGNATURE_REQUEST
import com.memo.signature.SignatureLevel
import com.memo.signature.SignatureRole
import com.memo.signature.SignatureStatus
import com.memo.signature.SignatureSubject
import com.memo.signature.SignatureSubjectKind
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** One signature request as stored (design E06 §1.1, §4.3). */
data class RequestRow(
    val id: UUID,
    val subject: SignatureSubject,
    val forumId: UUID,
    val level: SignatureLevel,
    val sourceFileId: UUID,
    val sourceVersionId: UUID,
    val sourceSha256: String,
    val pages: Int,
    val lockUntil: Instant?,
    val state: SignatureRequestState,
    val headRevision: Int,
    val headFileId: UUID,
    val headVersionId: UUID,
    val headSha256: String,
    val headSizeBytes: Long,
    val openedBy: UUID?,
    val openedAt: Instant,
    val closedAt: Instant?,
    val closedBy: UUID?,
    val cancelReason: String?,
    val supersededBy: UUID?,
    val version: Long,
)

/** One slot of a request as stored (design E06 §1.1, §4.3). */
data class SlotRow(
    val id: UUID,
    val requestId: UUID,
    val ordinal: Int,
    val role: SignatureRole,
    val signerId: UUID?,
    val state: SignatureSlotState,
    val error: String?,
    val credentialId: UUID?,
    val certificateSha256: String?,
    val authorisedAt: Instant?,
    val revision: Int?,
    val fieldName: String?,
    val signedAt: Instant?,
    val createdAt: Instant,
    val version: Long,
    val evidenceSha256: String? = null,
    val previousEvidenceSha256: String? = null,
    val fileId: UUID? = null,
    val fileVersionId: UUID? = null,
    val sha256: String? = null,
    val sizeBytes: Long? = null,
)

/** One signature's line of a check (design E06 §1.4). */
data class CheckResult(
    val slot: UUID?,
    val field: String?,
    val status: SignatureStatus,
)

/** The latest check of a request's head. */
data class CheckRow(
    val revision: Int,
    val checkedAt: Instant,
    val results: List<CheckResult>,
)

/** A waiting slot of a signer with its request (`/me/signatures`). */
data class WaitingSlot(
    val slot: SlotRow,
    val request: RequestRow,
)

/**
 * The requests and their slots (design E06 §4.3), inside a tenant transaction. Every change is a guarded update on the
 * version, as the guard triggers require (version + 1); a request changes only while OPEN.
 */
@Repository
class SignatureRequestStore(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
) {
    /** Writes [row] with its [slots]; false (nothing written) when the subject has a live (OPEN or COMPLETE) request. */
    fun insert(
        row: RequestRow,
        slots: List<SlotRow>,
    ): Boolean {
        val r = SIGNATURE_REQUEST
        val dsl = tenantDsl.current()
        val written =
            dsl
                .insertInto(r)
                .set(r.ID, row.id)
                .set(r.TENANT_ID, tenantDsl.tenant().value)
                .set(r.SUBJECT_KIND, row.subject.kind.name)
                .set(r.SUBJECT_ID, row.subject.id)
                .set(r.FORUM_ID, row.forumId)
                .set(r.LEVEL, row.level.name)
                .set(r.SOURCE_FILE_ID, row.sourceFileId)
                .set(r.SOURCE_VERSION_ID, row.sourceVersionId)
                .set(r.SOURCE_SHA256, row.sourceSha256)
                .set(r.PAGES, row.pages)
                .set(r.LOCK_UNTIL, row.lockUntil?.let(::utc))
                .set(r.HEAD_FILE_ID, row.headFileId)
                .set(r.HEAD_VERSION_ID, row.headVersionId)
                .set(r.HEAD_SHA256, row.headSha256)
                .set(r.HEAD_SIZE_BYTES, row.headSizeBytes)
                .set(r.OPENED_BY, row.openedBy)
                .set(r.OPENED_AT, utc(row.openedAt))
                .onConflictDoNothing()
                .execute() == 1
        if (!written) return false
        slots.forEach { s ->
            dsl
                .insertInto(SIGNATURE)
                .set(SIGNATURE.ID, s.id)
                .set(SIGNATURE.TENANT_ID, tenantDsl.tenant().value)
                .set(SIGNATURE.REQUEST_ID, row.id)
                .set(SIGNATURE.ORDINAL, s.ordinal)
                .set(SIGNATURE.ROLE, s.role.name)
                .set(SIGNATURE.SIGNER_ID, s.signerId)
                .set(SIGNATURE.CREATED_AT, utc(s.createdAt))
                .execute()
        }
        return true
    }

    fun find(id: UUID): RequestRow? =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE_REQUEST)
            .where(SIGNATURE_REQUEST.ID.eq(id))
            .fetchOne(::toRequestRow)

    /** [id], locked to the end of the transaction. */
    fun lock(id: UUID): RequestRow? =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE_REQUEST)
            .where(SIGNATURE_REQUEST.ID.eq(id))
            .forUpdate()
            .fetchOne(::toRequestRow)

    /** [subject]'s requests, the newest first (the history across cancels and record versions is one per subject). */
    fun ofSubject(subject: SignatureSubject): List<RequestRow> =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE_REQUEST)
            .where(SIGNATURE_REQUEST.SUBJECT_KIND.eq(subject.kind.name), SIGNATURE_REQUEST.SUBJECT_ID.eq(subject.id))
            .orderBy(SIGNATURE_REQUEST.OPENED_AT.desc(), SIGNATURE_REQUEST.ID.desc())
            .fetch(::toRequestRow)

    /** [subject]'s OPEN request, locked; null when it has none. */
    fun lockOpen(subject: SignatureSubject): RequestRow? =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE_REQUEST)
            .where(
                SIGNATURE_REQUEST.SUBJECT_KIND.eq(subject.kind.name),
                SIGNATURE_REQUEST.SUBJECT_ID.eq(subject.id),
                SIGNATURE_REQUEST.STATE.eq(SignatureRequestState.OPEN.name),
            ).forUpdate()
            .fetchOne(::toRequestRow)

    /** The slots of [requestIds], in order. */
    fun slots(requestIds: Collection<UUID>): List<SlotRow> =
        if (requestIds.isEmpty()) {
            emptyList()
        } else {
            tenantDsl
                .current()
                .selectFrom(SIGNATURE)
                .where(SIGNATURE.REQUEST_ID.`in`(requestIds))
                .orderBy(SIGNATURE.REQUEST_ID, SIGNATURE.ORDINAL)
                .fetch(::toSlotRow)
        }

    /** Closes [row] as [state] (version + 1); false when it moved on since it was read. */
    fun close(
        row: RequestRow,
        state: SignatureRequestState,
        at: Instant,
        by: UUID?,
        cancelReason: String? = null,
        supersededBy: UUID? = null,
    ): Boolean {
        val r = SIGNATURE_REQUEST
        return tenantDsl
            .current()
            .update(r)
            .set(r.STATE, state.name)
            .set(r.CLOSED_AT, utc(at))
            .set(r.CLOSED_BY, by)
            .set(r.CANCEL_REASON, cancelReason)
            .set(r.SUPERSEDED_BY, supersededBy)
            .set(r.VERSION, row.version + 1)
            .where(r.ID.eq(row.id), r.VERSION.eq(row.version), r.STATE.eq(SignatureRequestState.OPEN.name))
            .execute() == 1
    }

    /** Voids [requestId]'s WAITING and FAILED slots (design E06 §1.2); returns how many. */
    fun voidWaiting(requestId: UUID): Int =
        tenantDsl
            .current()
            .update(SIGNATURE)
            .set(SIGNATURE.STATE, SignatureSlotState.VOID.name)
            .set(SIGNATURE.ERROR, null as String?)
            .set(SIGNATURE.VERSION, SIGNATURE.VERSION.plus(1))
            .where(
                SIGNATURE.REQUEST_ID.eq(requestId),
                SIGNATURE.STATE.`in`(SignatureSlotState.WAITING.name, SignatureSlotState.FAILED.name),
            ).execute()

    /**
     * [signerId]'s slots in [state] of OPEN requests, oldest first, after the keyset position [after] (the slot's creation,
     * which is its request's opening, then its id), at most [limit]. The partial index on WAITING slots serves the default.
     */
    fun mine(
        signerId: UUID,
        state: SignatureSlotState,
        after: Pair<Instant, UUID>?,
        limit: Int,
    ): List<WaitingSlot> {
        val s = SIGNATURE
        val r = SIGNATURE_REQUEST
        val position =
            after?.let { (at, id) -> DSL.row(s.CREATED_AT, s.ID).gt(DSL.row(DSL.value(utc(at)), DSL.value(id))) } ?: DSL.noCondition()
        return tenantDsl
            .current()
            .select(s.asterisk(), r.asterisk())
            .from(s)
            .join(r)
            .on(r.TENANT_ID.eq(s.TENANT_ID), r.ID.eq(s.REQUEST_ID))
            .where(s.SIGNER_ID.eq(signerId), s.STATE.eq(state.name), r.STATE.eq(SignatureRequestState.OPEN.name), position)
            .orderBy(s.CREATED_AT, s.ID)
            .limit(limit)
            .fetch { WaitingSlot(toSlotRow(it.into(s)), toRequestRow(it.into(r))) }
    }

    /** [requestId]'s latest check, or null before the first. */
    fun latestCheck(requestId: UUID): CheckRow? =
        tenantDsl
            .current()
            .selectFrom(SIGNATURE_CHECK)
            .where(SIGNATURE_CHECK.REQUEST_ID.eq(requestId))
            .orderBy(SIGNATURE_CHECK.CHECKED_AT.desc(), SIGNATURE_CHECK.ID.desc())
            .limit(1)
            .fetchOne { c ->
                val results =
                    json.readTree(checkNotNull(c.results).data()).let { all -> (0 until all.size()).map(all::get) }.map { line ->
                        CheckResult(
                            slot = line.get("slot")?.takeIf { it.isString }?.let { UUID.fromString(it.asString()) },
                            field = line.get("field")?.takeIf { it.isString }?.asString(),
                            status = SignatureStatus.valueOf(line.get("status").asString()),
                        )
                    }
                CheckRow(checkNotNull(c.revision), checkNotNull(c.checkedAt).toInstant(), results)
            }
}

internal fun toRequestRow(r: SignatureRequestRecord): RequestRow =
    RequestRow(
        id = checkNotNull(r.id),
        subject = SignatureSubject(SignatureSubjectKind.valueOf(checkNotNull(r.subjectKind)), checkNotNull(r.subjectId)),
        forumId = checkNotNull(r.forumId),
        level = SignatureLevel.valueOf(checkNotNull(r.level)),
        sourceFileId = checkNotNull(r.sourceFileId),
        sourceVersionId = checkNotNull(r.sourceVersionId),
        sourceSha256 = checkNotNull(r.sourceSha256),
        pages = checkNotNull(r.pages),
        lockUntil = r.lockUntil?.toInstant(),
        state = SignatureRequestState.valueOf(checkNotNull(r.state)),
        headRevision = checkNotNull(r.headRevision),
        headFileId = checkNotNull(r.headFileId),
        headVersionId = checkNotNull(r.headVersionId),
        headSha256 = checkNotNull(r.headSha256),
        headSizeBytes = checkNotNull(r.headSizeBytes),
        openedBy = r.openedBy,
        openedAt = checkNotNull(r.openedAt).toInstant(),
        closedAt = r.closedAt?.toInstant(),
        closedBy = r.closedBy,
        cancelReason = r.cancelReason,
        supersededBy = r.supersededBy,
        version = checkNotNull(r.version),
    )

internal fun toSlotRow(s: SignatureRecord): SlotRow =
    SlotRow(
        id = checkNotNull(s.id),
        requestId = checkNotNull(s.requestId),
        ordinal = checkNotNull(s.ordinal),
        role = SignatureRole.valueOf(checkNotNull(s.role)),
        signerId = s.signerId,
        state = SignatureSlotState.valueOf(checkNotNull(s.state)),
        error = s.error,
        credentialId = s.credentialId,
        certificateSha256 = s.certificateSha256,
        authorisedAt = s.authorisedAt?.toInstant(),
        revision = s.revision,
        fieldName = s.fieldName,
        signedAt = s.signedAt?.toInstant(),
        createdAt = checkNotNull(s.createdAt).toInstant(),
        version = checkNotNull(s.version),
        evidenceSha256 = s.evidenceSha256,
        previousEvidenceSha256 = s.previousEvidenceSha256,
        fileId = s.fileId,
        fileVersionId = s.fileVersionId,
        sha256 = s.sha256,
        sizeBytes = s.sizeBytes,
    )

internal fun utc(at: Instant): OffsetDateTime = at.atOffset(ZoneOffset.UTC)
