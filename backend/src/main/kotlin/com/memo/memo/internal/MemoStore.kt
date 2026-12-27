package com.memo.memo.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MemoRecord
import com.memo.jooq.tables.references.MEMO_PARTICIPANT
import com.memo.memo.MemoOrigin
import com.memo.workflow.ActionKind
import org.jooq.JSONB
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import tools.jackson.core.type.TypeReference
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * Where a memo is (design E01 §3). Rejected, withdrawn and cancelled memos never change again; an approved one can only be
 * closed; its initiator may bring a discarded draft back (owner's update 29).
 */
enum class MemoStatus {
    DRAFT,
    IN_REVIEW,
    RETURNED,
    APPROVED,
    REJECTED,
    WITHDRAWN,
    DISCARDED,

    /** An administrator cancelled the workflow (design E03 §4.4). */
    CANCELLED,

    /** Approved and done with: read-only for good (Phase 3 E01, design §1). */
    CLOSED,
    ;

    /** Fields, document and route may change only while the initiator holds the memo. */
    val editable: Boolean get() = this == DRAFT || this == RETURNED

    companion object {
        /** The statuses in which a memo can be before a committee for discussion. */
        val WITH_COMMITTEES = setOf(IN_REVIEW, RETURNED, APPROVED, REJECTED, CLOSED)

        /** Ended without an outcome: a meeting that has the memo on its agenda closes its papers. */
        val TAKEN_BACK = setOf(WITHDRAWN, DISCARDED, CANCELLED)
    }
}

/**
 * How a reader came to read a memo (ADR-0050), strongest first. One row per reader: a stronger way in takes over a
 * weaker one, so revoking a share never takes away an approver's or co-author's access. Stored by name.
 */
enum class ParticipantKind {
    INITIATOR,
    COAUTHOR,
    APPROVER,
    NOTIFIED,
    COPY,
    SHARED,

    /** A committee officer while the memo waits in the committee's queue (ADR-0059); the weakest kind. */
    FORUM,
    ;

    /** Lower is stronger. */
    val strength: Int get() = ordinal

    /** Who may share the memo (design E03 §7): those who take part in deciding, not copy recipients, sharees or unit readers. */
    val shares: Boolean get() = this == INITIATOR || this == COAUTHOR || this == APPROVER
}

data class Memo(
    val id: UUID,
    /** The memo's number (ADR-0044); null until it is numbered, at submit or final approval as its type says. */
    val reference: String?,
    val typeId: UUID,
    val subject: String,
    val classificationId: UUID,
    val classificationRank: Int,
    /** Who raised it; null only for an imported memo whose initiator is not linked to a user here (ADR-0055). */
    val initiatorId: UUID?,
    val originUnitId: UUID?,
    val status: MemoStatus,
    val documentFileId: UUID?,
    val workflowInstanceId: UUID?,
    val currentRound: Int,
    val createdAt: Instant,
    val updatedAt: Instant,
    val version: Long,
    /** The type version the memo was submitted under (ADR-0043); null while it is a draft. */
    val memoTypeVersionId: UUID? = null,
    /** The values of its type's fields, in stored form ([MemoMetadata]). */
    val metadata: Map<String, Any> = emptyMap(),
    /** When its approval completed; null unless approved (or closed after approval). */
    val approvedAt: Instant? = null,
    /** When it was closed; null unless closed. */
    val closedAt: Instant? = null,
    /** Raised here, or imported from a legacy system (ADR-0055). */
    val origin: MemoOrigin = MemoOrigin.NATIVE,
    /** What its initiator said when closing it (E11 decision 4); null unless closed with a remark. */
    val closingRemark: String? = null,
    /** Who closed it; null unless a person closed it (the system's auto-close leaves it null). */
    val closedBy: UUID? = null,
    /** When its details, route or interests last changed (E11 T1); null if they never did. */
    val editedAt: Instant? = null,
) {
    val imported: Boolean get() = origin == MemoOrigin.IMPORTED

    /** Something a committee can be given (ADR-0086): raised here, submitted, and not withdrawn or cancelled since. */
    val forCommittees: Boolean get() = !imported && status in MemoStatus.WITH_COMMITTEES
}

/** The fields of a new memo. */
data class NewMemo(
    val id: UUID,
    val typeId: UUID,
    val subject: String,
    val classificationId: UUID,
    val classificationRank: Int,
    val initiatorId: UUID,
    val originUnitId: UUID?,
    val metadata: Map<String, Any> = emptyMap(),
)

/** Memos and their participants (design E01 §2). Every method runs inside a tenant transaction. */
@Repository
class MemoStore(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
    private val readable: MemoReadable,
    private val changes: MemoChangeLog,
    private val watches: MemoWatchStore,
    private val news: MemoNews,
) {
    fun insert(
        memo: NewMemo,
        now: OffsetDateTime,
    ) {
        tenantDsl
            .current()
            .insertInto(MEMO)
            .set(MEMO.ID, memo.id)
            .set(MEMO.TENANT_ID, tenantDsl.tenant().value)
            .set(MEMO.MEMO_TYPE_ID, memo.typeId)
            .set(MEMO.SUBJECT, memo.subject)
            .set(MEMO.CLASSIFICATION_ID, memo.classificationId)
            .set(MEMO.CLASSIFICATION_RANK, memo.classificationRank)
            .set(MEMO.INITIATOR_ID, memo.initiatorId)
            .set(MEMO.ORIGIN_UNIT_ID, memo.originUnitId)
            .set(MEMO.METADATA, json.jsonb(memo.metadata))
            .set(MEMO.STATUS, MemoStatus.DRAFT.name)
            .set(MEMO.CREATED_AT, now)
            .set(MEMO.UPDATED_AT, now)
            .execute()
        addParticipant(memo.id, memo.initiatorId, ParticipantKind.INITIATOR, now)
        // Its initiator always follows it (2026-12-14), whatever their automatic-following setting.
        watches.add(memo.id, memo.initiatorId, WatchReason.INITIATED)
        changes.memo(memo.id)
    }

    /**
     * Makes [user] a reader of [memo] as [kind]. An existing row is taken over when it was revoked or is a weaker way in;
     * otherwise it stays as it is. [expiresAt] applies to shares only.
     */
    fun addParticipant(
        memo: UUID,
        user: UUID,
        kind: ParticipantKind,
        now: OffsetDateTime,
        grantedBy: UUID? = null,
        expiresAt: OffsetDateTime? = null,
    ) {
        val p = MEMO_PARTICIPANT
        tenantDsl
            .current()
            .insertInto(p)
            .set(p.TENANT_ID, tenantDsl.tenant().value)
            .set(p.MEMO_ID, memo)
            .set(p.USER_ID, user)
            .set(p.KIND, kind.name)
            .set(p.CREATED_AT, now)
            .set(p.GRANTED_BY, grantedBy)
            .set(p.EXPIRES_AT, expiresAt)
            .onConflict(p.TENANT_ID, p.MEMO_ID, p.USER_ID)
            .doUpdate()
            .set(p.KIND, DSL.excluded(p.KIND))
            .set(p.GRANTED_BY, DSL.excluded(p.GRANTED_BY))
            .set(p.EXPIRES_AT, DSL.excluded(p.EXPIRES_AT))
            .set(p.REVOKED_AT, null as OffsetDateTime?)
            .where(p.REVOKED_AT.isNotNull.or(strength(p.KIND).gt(kind.strength)))
            .execute()
    }

    private fun strength(kind: org.jooq.Field<String?>): org.jooq.Field<Int> =
        DSL
            .case_(kind)
            .mapValues(ParticipantKind.entries.associate { it.name to it.strength })
            .coerce(Int::class.java)

    /** The memo if [user], the actor, may read it at [clearanceRank] (ADR-0050, [MemoReadable]); else null. */
    fun visible(
        id: UUID,
        user: UUID,
        clearanceRank: Int,
    ): Memo? =
        tenantDsl
            .current()
            .selectFrom(MEMO)
            .where(MEMO.ID.eq(id))
            .and(readable.condition(user, clearanceRank))
            .fetchOne()
            ?.let(json::memo)

    /** The memo, without any visibility check (callers decide). */
    fun find(id: UUID): Memo? =
        tenantDsl
            .current()
            .selectFrom(MEMO)
            .where(MEMO.ID.eq(id))
            .fetchOne()
            ?.let(json::memo)

    /** The memo with its row locked until commit, so uploads, submits and edits of one memo are serialised. */
    fun lock(id: UUID): Memo? =
        tenantDsl
            .current()
            .selectFrom(MEMO)
            .where(MEMO.ID.eq(id))
            .forUpdate()
            .fetchOne()
            ?.let(json::memo)

    /**
     * Saves subject, type, classification and metadata, guarded on [expectedVersion]; false when the memo changed meanwhile.
     * The database refuses a change of type or metadata once the memo is pinned (`memo_pinned_guard`).
     */
    fun updateFields(
        changed: Memo,
        expectedVersion: Long,
        now: OffsetDateTime,
    ): Boolean =
        tenantDsl
            .current()
            .update(MEMO)
            .set(MEMO.SUBJECT, changed.subject)
            .set(MEMO.MEMO_TYPE_ID, changed.typeId)
            .set(MEMO.CLASSIFICATION_ID, changed.classificationId)
            .set(MEMO.CLASSIFICATION_RANK, changed.classificationRank)
            .set(MEMO.METADATA, json.jsonb(changed.metadata))
            .set(MEMO.VERSION, MEMO.VERSION.plus(1))
            .set(MEMO.UPDATED_AT, now)
            // The details changed: "changed since the return" (E11 T1).
            .set(MEMO.EDITED_AT, now)
            .where(MEMO.ID.eq(changed.id), MEMO.VERSION.eq(expectedVersion))
            .execute()
            .let { it == 1 }
            .also { if (it) changes.memo(changed.id) }

    /**
     * Pins a draft to its type version [versionId] with its final [metadata] (ADR-0043), guarded on the draft state and
     * [expectedVersion]; false when the memo changed meanwhile. The version is not bumped: the submit that pins it
     * continues in the same transaction.
     */
    fun pin(
        id: UUID,
        expectedVersion: Long,
        versionId: UUID,
        metadata: Map<String, Any>,
    ): Boolean =
        tenantDsl
            .current()
            .update(MEMO)
            .set(MEMO.MEMO_TYPE_VERSION_ID, versionId)
            .set(MEMO.METADATA, json.jsonb(metadata))
            .where(
                MEMO.ID.eq(id),
                MEMO.VERSION.eq(expectedVersion),
                MEMO.STATUS.eq(MemoStatus.DRAFT.name),
                MEMO.MEMO_TYPE_VERSION_ID.isNull,
            ).execute()
            .let { it == 1 }
            .also { if (it) changes.memo(id) }

    /** Moves the memo from [from] to [to], guarded on both; false when it is no longer in [from] at [expectedVersion]. */
    fun changeStatus(
        id: UUID,
        expectedVersion: Long,
        from: MemoStatus,
        to: MemoStatus,
        now: OffsetDateTime,
    ): Boolean =
        tenantDsl
            .current()
            .update(MEMO)
            .set(MEMO.STATUS, to.name)
            .set(MEMO.VERSION, MEMO.VERSION.plus(1))
            .set(MEMO.UPDATED_AT, now)
            .where(MEMO.ID.eq(id), MEMO.VERSION.eq(expectedVersion), MEMO.STATUS.eq(from.name))
            .execute()
            .let { it == 1 }
            .also { if (it) changes.memo(id) }

    /** Records the memo's document file (its first upload); the version is not bumped, so the client's `If-Match` stays valid. */
    fun setDocument(
        id: UUID,
        fileId: UUID,
        now: OffsetDateTime,
    ) {
        tenantDsl
            .current()
            .update(MEMO)
            .set(MEMO.DOCUMENT_FILE_ID, fileId)
            .set(MEMO.UPDATED_AT, now)
            .where(MEMO.ID.eq(id), MEMO.DOCUMENT_FILE_ID.isNull)
            .execute()
    }

    /**
     * Follows the memo's workflow (T4, T5): its instance, round and status, from [WorkflowActionTaken] in the same
     * transaction. Not guarded by version: the workflow serialises actions on its instance row. An action of [kind] that
     * readers hear of is news (ADR-0073).
     */
    fun applyWorkflow(
        id: UUID,
        instanceId: UUID,
        round: Int,
        status: MemoStatus,
        now: OffsetDateTime,
        kind: ActionKind,
    ) {
        tenantDsl
            .current()
            .update(MEMO)
            .set(MEMO.WORKFLOW_INSTANCE_ID, instanceId)
            .set(MEMO.CURRENT_ROUND, round)
            .set(MEMO.STATUS, status.name)
            .apply { if (status == MemoStatus.APPROVED) set(MEMO.APPROVED_AT, now) }
            .set(MEMO.VERSION, MEMO.VERSION.plus(1))
            .set(MEMO.UPDATED_AT, now)
            .where(MEMO.ID.eq(id))
            .execute()
        changes.memo(id)
        if (MemoNewsRule.isNews(kind)) news.touch(id)
    }
}

private fun JsonMapper.jsonb(metadata: Map<String, Any>): JSONB = JSONB.valueOf(writeValueAsString(metadata))

private fun JsonMapper.memo(r: MemoRecord): Memo =
    with(r) {
        Memo(
            id = id,
            reference = reference,
            typeId = memoTypeId,
            subject = subject,
            classificationId = classificationId,
            classificationRank = classificationRank,
            initiatorId = initiatorId,
            originUnitId = originUnitId,
            status = MemoStatus.valueOf(status),
            documentFileId = documentFileId,
            workflowInstanceId = workflowInstanceId,
            currentRound = currentRound!!,
            createdAt = createdAt.toInstant(),
            updatedAt = updatedAt.toInstant(),
            version = version!!,
            memoTypeVersionId = memoTypeVersionId,
            metadata = metadata?.let { readValue(it.data(), METADATA) } ?: emptyMap(),
            approvedAt = approvedAt?.toInstant(),
            closedAt = closedAt?.toInstant(),
            origin = MemoOrigin.valueOf(origin!!),
            closingRemark = closingRemark,
            closedBy = closedBy,
            editedAt = editedAt?.toInstant(),
        )
    }

private val METADATA = object : TypeReference<Map<String, Any>>() {}
