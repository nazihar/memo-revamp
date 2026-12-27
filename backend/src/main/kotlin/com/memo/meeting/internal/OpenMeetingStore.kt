package com.memo.meeting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEETING
import com.memo.jooq.tables.references.MEETING_AUDIENCE
import com.memo.jooq.tables.references.MEETING_ORGANISER_CHANGE
import com.memo.jooq.tables.references.MEETING_RSVP
import com.memo.meeting.MeetingStatus
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** What only meetings without a committee have (ADR-0085): a new organiser, answers counted for them, what was agreed shared. */
@Repository
class OpenMeetingStore(
    private val tenantDsl: TenantDsl,
    private val clock: Clock,
) {
    private val now: OffsetDateTime get() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    /** Whether [id] is a meeting without a committee. */
    fun isOpen(id: UUID): Boolean = tenantDsl.current().fetchExists(MEETING, MEETING.ID.eq(id), MEETING.ORGANISER_ID.isNotNull)

    /** For each of [meetingIds] with someone invited: how many of them answered for its current times, and how many they are. */
    fun tallies(meetingIds: Collection<UUID>): Map<UUID, Pair<Int, Int>> {
        if (meetingIds.isEmpty()) return emptyMap()
        val answered = DSL.count(MEETING_RSVP.USER_ID)
        val invited = DSL.count()
        return tenantDsl
            .current()
            .select(MEETING.ID, answered, invited)
            .from(MEETING)
            .join(MEETING_AUDIENCE)
            .on(MEETING_AUDIENCE.TENANT_ID.eq(MEETING.TENANT_ID), MEETING_AUDIENCE.MEETING_ID.eq(MEETING.ID))
            .leftJoin(MEETING_RSVP)
            .on(
                MEETING_RSVP.TENANT_ID.eq(MEETING.TENANT_ID),
                MEETING_RSVP.MEETING_ID.eq(MEETING.ID),
                MEETING_RSVP.USER_ID.eq(MEETING_AUDIENCE.USER_ID),
                MEETING_RSVP.FOR_STARTS_AT.eq(MEETING.STARTS_AT),
                MEETING_RSVP.FOR_ENDS_AT.eq(MEETING.ENDS_AT),
            ).where(
                MEETING.ID.`in`(meetingIds),
                MEETING_AUDIENCE.SOURCE.eq(AudienceSource.GUEST.name),
                MEETING_AUDIENCE.REMOVED_AT.isNull,
            ).groupBy(MEETING.ID)
            .fetch()
            .associate { checkNotNull(it[MEETING.ID]) to (it[answered] to it[invited]) }
    }

    /** Gives the meeting without a committee [id] to the organiser [to], if [from] still organises it. */
    fun handOver(
        id: UUID,
        from: UUID,
        to: UUID,
    ): Boolean =
        tenantDsl
            .current()
            .update(MEETING)
            .set(MEETING.ORGANISER_ID, to)
            .set(MEETING.UPDATED_AT, now)
            .set(MEETING.VERSION, MEETING.VERSION.plus(1))
            .where(MEETING.ID.eq(id), MEETING.ORGANISER_ID.eq(from))
            .execute() == 1

    /**
     * Makes the draft [id] a meeting of the committee [forumId] under version [typeVersion] of its type, at [level]
     * (ADR-0088): from now on nobody organises it. False when it is no such draft any more.
     */
    fun becomeCommittees(
        id: UUID,
        forumId: UUID,
        typeVersion: Int,
        level: UUID,
    ): Boolean =
        tenantDsl
            .current()
            .update(MEETING)
            .set(MEETING.FORUM_ID, forumId)
            .set(MEETING.FORUM_TYPE_VERSION, typeVersion)
            .setNull(MEETING.ORGANISER_ID)
            .set(MEETING.CLASSIFICATION_ID, level)
            .set(MEETING.UPDATED_AT, now)
            .set(MEETING.VERSION, MEETING.VERSION.plus(1))
            .where(MEETING.ID.eq(id), MEETING.ORGANISER_ID.isNotNull, MEETING.STATUS.eq(MeetingStatus.DRAFT.name))
            .execute() == 1

    /** Records that [from] handed [meetingId] to [to] (append-only): [by] whom and [how]. */
    @Suppress("LongParameterList")
    fun changed(
        id: UUID,
        meetingId: UUID,
        from: UUID,
        to: UUID,
        by: UUID,
        how: HandOverBy,
    ) {
        val c = MEETING_ORGANISER_CHANGE
        tenantDsl
            .current()
            .insertInto(c)
            .set(c.ID, id)
            .set(c.TENANT_ID, tenantDsl.tenant().value)
            .set(c.MEETING_ID, meetingId)
            .set(c.FROM_USER_ID, from)
            .set(c.TO_USER_ID, to)
            .set(c.CHANGED_BY, by)
            .set(c.HOW, how.name)
            .set(c.CHANGED_AT, now)
            .execute()
    }

    /** The meetings [userId] organises, past ones and drafts too, by start. */
    fun organisedBy(userId: UUID): List<MeetingRow> =
        tenantDsl
            .current()
            .selectFrom(MEETING)
            .where(MEETING.ORGANISER_ID.eq(userId))
            .orderBy(MEETING.STARTS_AT, MEETING.ID)
            .fetch { it.row() }

    /** Marks what was agreed at [id] as shared now, once. */
    fun shareAgreed(id: UUID): Boolean =
        tenantDsl
            .current()
            .update(MEETING)
            .set(MEETING.AGREED_SHARED_AT, now)
            .set(MEETING.UPDATED_AT, now)
            .set(MEETING.VERSION, MEETING.VERSION.plus(1))
            .where(MEETING.ID.eq(id), MEETING.ORGANISER_ID.isNotNull, MEETING.AGREED_SHARED_AT.isNull)
            .execute() == 1
}
