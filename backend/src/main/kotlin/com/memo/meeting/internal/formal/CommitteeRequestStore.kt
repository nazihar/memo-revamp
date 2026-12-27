package com.memo.meeting.internal.formal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MeetingCommitteeRequestRecord
import com.memo.jooq.tables.references.MEETING_COMMITTEE_REQUEST
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** What a committee is asked: to hold the meeting itself (before its invitation), or a new one that carries on from it. */
enum class CommitteeRequestKind { BECOME, CONTINUE }

enum class CommitteeRequestStatus { PENDING, ACCEPTED, DECLINED, WITHDRAWN }

/** An organiser's request that a committee holds their meeting (ADR-0088), and its answer. */
data class CommitteeRequestRow(
    val id: UUID,
    val meetingId: UUID,
    val forumId: UUID,
    val kind: CommitteeRequestKind,
    val message: String?,
    /** What goes along ([CommitteeRequestKind.CONTINUE]): items of the first meeting. */
    val itemIds: List<UUID>,
    val askedBy: UUID,
    val askedAt: Instant,
    val status: CommitteeRequestStatus = CommitteeRequestStatus.PENDING,
    val answeredBy: UUID? = null,
    val reason: String? = null,
    /** The committee's meeting: the same one, or the new one. */
    val resultMeetingId: UUID? = null,
    val version: Long = 0,
)

/** Requests to make a meeting formal, inside a tenant transaction. An answer is written once, on a pending request only. */
@Repository
class CommitteeRequestStore(
    private val tenantDsl: TenantDsl,
    private val clock: Clock,
) {
    private val now: OffsetDateTime get() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    fun insert(row: CommitteeRequestRow) {
        val r = MEETING_COMMITTEE_REQUEST
        tenantDsl
            .current()
            .insertInto(r)
            .set(r.ID, row.id)
            .set(r.TENANT_ID, tenantDsl.tenant().value)
            .set(r.MEETING_ID, row.meetingId)
            .set(r.FORUM_ID, row.forumId)
            .set(r.KIND, row.kind.name)
            .set(r.MESSAGE, row.message)
            .set(r.ITEM_IDS, row.itemIds.toTypedArray<UUID?>())
            .set(r.ASKED_BY, row.askedBy)
            .set(r.ASKED_AT, now)
            .set(r.STATUS, CommitteeRequestStatus.PENDING.name)
            .execute()
    }

    fun find(id: UUID): CommitteeRequestRow? =
        tenantDsl
            .current()
            .selectFrom(MEETING_COMMITTEE_REQUEST)
            .where(MEETING_COMMITTEE_REQUEST.ID.eq(id))
            .fetchOne { it.row() }

    /** The requests of [meetingId], the latest first. */
    fun of(meetingId: UUID): List<CommitteeRequestRow> =
        tenantDsl
            .current()
            .selectFrom(MEETING_COMMITTEE_REQUEST)
            .where(MEETING_COMMITTEE_REQUEST.MEETING_ID.eq(meetingId))
            .orderBy(MEETING_COMMITTEE_REQUEST.ASKED_AT.desc(), MEETING_COMMITTEE_REQUEST.ID.desc())
            .fetch { it.row() }

    /** What waits for an answer of the committees [forumIds], the oldest first. */
    fun pending(forumIds: Collection<UUID>): List<CommitteeRequestRow> =
        if (forumIds.isEmpty()) {
            emptyList()
        } else {
            tenantDsl
                .current()
                .selectFrom(MEETING_COMMITTEE_REQUEST)
                .where(
                    MEETING_COMMITTEE_REQUEST.FORUM_ID.`in`(forumIds),
                    MEETING_COMMITTEE_REQUEST.STATUS.eq(CommitteeRequestStatus.PENDING.name),
                ).orderBy(MEETING_COMMITTEE_REQUEST.ASKED_AT, MEETING_COMMITTEE_REQUEST.ID)
                .limit(MAX_PENDING)
                .fetch { it.row() }
        }

    /** The request [resultMeetingId], a committee's meeting that carries on from another, came from; null for any other. */
    fun continuedBy(resultMeetingId: UUID): CommitteeRequestRow? =
        tenantDsl
            .current()
            .selectFrom(MEETING_COMMITTEE_REQUEST)
            .where(
                MEETING_COMMITTEE_REQUEST.RESULT_MEETING_ID.eq(resultMeetingId),
                MEETING_COMMITTEE_REQUEST.KIND.eq(CommitteeRequestKind.CONTINUE.name),
            ).fetchOne { it.row() }

    /** Writes [answer]'s status, answerer, reason and meeting on the pending request; false when it was answered meanwhile. */
    fun answer(answer: CommitteeRequestRow): Boolean {
        val r = MEETING_COMMITTEE_REQUEST
        return tenantDsl
            .current()
            .update(r)
            .set(r.STATUS, answer.status.name)
            .set(r.ANSWERED_BY, answer.answeredBy)
            .set(r.ANSWERED_AT, now)
            .set(r.REASON, answer.reason)
            .set(r.RESULT_MEETING_ID, answer.resultMeetingId)
            .set(r.VERSION, r.VERSION.plus(1))
            .where(r.ID.eq(answer.id), r.VERSION.eq(answer.version), r.STATUS.eq(CommitteeRequestStatus.PENDING.name))
            .execute() == 1
    }

    private fun MeetingCommitteeRequestRecord.row() =
        CommitteeRequestRow(
            id = id,
            meetingId = meetingId,
            forumId = forumId,
            kind = CommitteeRequestKind.valueOf(kind),
            message = message,
            itemIds = itemIds?.filterNotNull().orEmpty(),
            askedBy = askedBy,
            askedAt = askedAt.toInstant(),
            status = CommitteeRequestStatus.valueOf(status),
            answeredBy = answeredBy,
            reason = reason,
            resultMeetingId = resultMeetingId,
            version = version ?: 0,
        )

    private companion object {
        const val MAX_PENDING = 100
    }
}
