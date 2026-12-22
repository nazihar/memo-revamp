package com.memo.meeting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEETING
import com.memo.jooq.tables.references.MEETING_REVISION
import com.memo.jooq.tables.references.MEETING_REVISION_ITEM
import com.memo.jooq.tables.references.MEETING_ROOM_INVITEE
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import org.jooq.impl.DSL
import org.jooq.impl.SQLDataType
import org.springframework.stereotype.Repository
import java.time.Instant
import java.util.UUID

/** A revision item's changes that change its papers (`meeting_revision_item.changes`). */
private val PAPER_CHANGES = listOf("ADDED", "PAPER_ADDED", "PAPER_REPLACED", "PAPER_REMOVED")

/** Review rooms' own reads of the meeting table (Phase 5 E09), inside a tenant transaction. */
@Repository
class RoomStore(
    private val tenantDsl: TenantDsl,
) {
    /**
     * The room read with a share lock: a sign-off holds it while it writes, so closing the room waits for it. Only a review
     * room is locked (review N2: a sign-off sent to any other meeting's id locks nothing).
     */
    fun share(id: UUID): MeetingRow? =
        tenantDsl
            .current()
            .selectFrom(MEETING)
            .where(MEETING.ID.eq(id), MEETING.KIND.eq(MeetingKind.REVIEW.name))
            .forShare()
            .fetchOne { it.row() }

    /**
     * For each matter of room [meetingId], the number of the revision in which its papers last changed (a paper added,
     * replaced or removed), or else the first revision it was published in: a sign-off on an earlier revision was given on
     * other papers (web review S5). One statement over the room's published revisions.
     */
    fun papersChangedIn(meetingId: UUID): Map<UUID, Int> {
        val ri = MEETING_REVISION_ITEM
        val r = MEETING_REVISION
        val changed =
            DSL.max(r.NUMBER).filterWhere(
                DSL.condition("{0} && {1}::text[]", ri.CHANGES, DSL.inline(PAPER_CHANGES.toTypedArray(), SQLDataType.CLOB.array())),
            )
        val first = DSL.min(r.NUMBER)
        return tenantDsl
            .current()
            .select(ri.ITEM_ID, DSL.coalesce(changed, first))
            .from(ri)
            .join(r)
            .on(r.TENANT_ID.eq(ri.TENANT_ID), r.ID.eq(ri.REVISION_ID))
            .where(r.MEETING_ID.eq(meetingId))
            .groupBy(ri.ITEM_ID)
            .fetch()
            .associate { checkNotNull(it.value1()) to checkNotNull(it.value2()) }
    }

    /** Open review rooms whose closing time is at or before [at], soonest first: at most [limit]. */
    fun closingBy(
        at: Instant,
        limit: Int,
    ): List<MeetingRow> =
        tenantDsl
            .current()
            .selectFrom(MEETING)
            .where(
                MEETING.KIND.eq(MeetingKind.REVIEW.name),
                MEETING.STATUS.eq(MeetingStatus.SCHEDULED.name),
                MEETING.ENDS_AT.le(MeetingStore.utc(at)),
            ).orderBy(MEETING.ENDS_AT, MEETING.ID)
            .limit(limit)
            .fetch { it.row() }

    /**
     * [forumId]'s review rooms in [statuses] (none: any), newest first, at most [limit] (review S6: chosen in the query,
     * among the committee's meetings by `(tenant_id, forum_id, …)`, before any access rule runs on them).
     */
    fun ofForum(
        forumId: UUID,
        statuses: Set<MeetingStatus>,
        limit: Int,
    ): List<MeetingRow> =
        tenantDsl
            .current()
            .selectFrom(MEETING)
            .where(
                MEETING.FORUM_ID.eq(forumId),
                MEETING.KIND.eq(MeetingKind.REVIEW.name),
                if (statuses.isEmpty()) MEETING.STATUS.isNotNull else MEETING.STATUS.`in`(statuses.map { it.name }),
            ).orderBy(MEETING.CREATED_AT.desc(), MEETING.ID.desc())
            .limit(limit)
            .fetch { it.row() }

    /** [forumId]'s rooms in [status] where [userId] is a current invitee, newest first, at most [limit]. */
    fun ofForumInvited(
        forumId: UUID,
        userId: UUID,
        status: MeetingStatus,
        limit: Int,
    ): List<MeetingRow> =
        tenantDsl
            .current()
            .select(MEETING.asterisk())
            .from(MEETING_ROOM_INVITEE)
            .join(MEETING)
            .on(MEETING.TENANT_ID.eq(MEETING_ROOM_INVITEE.TENANT_ID), MEETING.ID.eq(MEETING_ROOM_INVITEE.MEETING_ID))
            .where(
                MEETING_ROOM_INVITEE.USER_ID.eq(userId),
                MEETING_ROOM_INVITEE.REMOVED_AT.isNull,
                MEETING.FORUM_ID.eq(forumId),
                MEETING.KIND.eq(MeetingKind.REVIEW.name),
                MEETING.STATUS.eq(status.name),
            ).orderBy(MEETING.CREATED_AT.desc(), MEETING.ID.desc())
            .limit(limit)
            .fetch { it.into(MEETING).row() }
}
