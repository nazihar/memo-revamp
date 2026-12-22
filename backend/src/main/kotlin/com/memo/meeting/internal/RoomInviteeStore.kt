package com.memo.meeting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MeetingRoomInviteeRecord
import com.memo.jooq.tables.references.MEETING
import com.memo.jooq.tables.references.MEETING_ROOM_INVITEE
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** A person invited to a review room (Phase 5 E09, design §1.1); [removedAt] when the secretary removed them. */
data class RoomInviteeRow(
    val id: UUID,
    val meetingId: UUID,
    val userId: UUID,
    val addedBy: UUID?,
    val addedAt: Instant,
    val removedBy: UUID?,
    val removedAt: Instant?,
)

/**
 * Review rooms' invitees (Phase 5 E09), inside a tenant transaction. Insert-only but for the removal columns: a removal
 * records its time and who removed them; nothing is deleted.
 */
@Repository
class RoomInviteeStore(
    private val tenantDsl: TenantDsl,
    private val clock: Clock,
) {
    /** The current invitees of [meetingId], in the order they were added. */
    fun current(meetingId: UUID): List<RoomInviteeRow> =
        tenantDsl
            .current()
            .selectFrom(MEETING_ROOM_INVITEE)
            .where(MEETING_ROOM_INVITEE.MEETING_ID.eq(meetingId), MEETING_ROOM_INVITEE.REMOVED_AT.isNull)
            .orderBy(MEETING_ROOM_INVITEE.ADDED_AT, MEETING_ROOM_INVITEE.ID)
            .fetch { it.row() }

    /** Every invitation of [meetingId], removed ones included (the tracker shows a removed invitee's sign-offs). */
    fun all(meetingId: UUID): List<RoomInviteeRow> =
        tenantDsl
            .current()
            .selectFrom(MEETING_ROOM_INVITEE)
            .where(MEETING_ROOM_INVITEE.MEETING_ID.eq(meetingId))
            .orderBy(MEETING_ROOM_INVITEE.ADDED_AT, MEETING_ROOM_INVITEE.ID)
            .fetch { it.row() }

    /** The current invitees of each of [meetingIds] (a room without any is absent), in one statement. */
    fun currentOf(meetingIds: Collection<UUID>): Map<UUID, Set<UUID>> =
        if (meetingIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(MEETING_ROOM_INVITEE.MEETING_ID, MEETING_ROOM_INVITEE.USER_ID)
                .from(MEETING_ROOM_INVITEE)
                .where(MEETING_ROOM_INVITEE.MEETING_ID.`in`(meetingIds.toSet()), MEETING_ROOM_INVITEE.REMOVED_AT.isNull)
                .fetch()
                .groupBy({ checkNotNull(it.value1()) }, { checkNotNull(it.value2()) })
                .mapValues { it.value.toSet() }
        }

    /** Whether [userId] is a current invitee of [meetingId]. */
    fun invited(
        meetingId: UUID,
        userId: UUID,
    ): Boolean =
        tenantDsl.current().fetchExists(
            MEETING_ROOM_INVITEE,
            MEETING_ROOM_INVITEE.MEETING_ID.eq(meetingId),
            MEETING_ROOM_INVITEE.USER_ID.eq(userId),
            MEETING_ROOM_INVITEE.REMOVED_AT.isNull,
        )

    /** The rooms of [status] where [userId] is a current invitee ("My review rooms"), by closing time. */
    fun roomsOf(
        userId: UUID,
        status: MeetingStatus,
    ): List<UUID> =
        tenantDsl
            .current()
            .select(MEETING.ID)
            .from(MEETING_ROOM_INVITEE)
            .join(MEETING)
            .on(MEETING.TENANT_ID.eq(MEETING_ROOM_INVITEE.TENANT_ID), MEETING.ID.eq(MEETING_ROOM_INVITEE.MEETING_ID))
            .where(
                MEETING_ROOM_INVITEE.USER_ID.eq(userId),
                MEETING_ROOM_INVITEE.REMOVED_AT.isNull,
                MEETING.KIND.eq(MeetingKind.REVIEW.name),
                MEETING.STATUS.eq(status.name),
            ).orderBy(MEETING.ENDS_AT, MEETING.ID)
            .fetch(MEETING.ID)
            .filterNotNull()

    /** Invites [userId]; false when they already are a current invitee (the unique index decides under concurrency). */
    fun add(
        id: UUID,
        meetingId: UUID,
        userId: UUID,
        by: UUID?,
    ): Boolean =
        tenantDsl
            .current()
            .insertInto(MEETING_ROOM_INVITEE)
            .set(MEETING_ROOM_INVITEE.ID, id)
            .set(MEETING_ROOM_INVITEE.TENANT_ID, tenantDsl.tenant().value)
            .set(MEETING_ROOM_INVITEE.MEETING_ID, meetingId)
            .set(MEETING_ROOM_INVITEE.USER_ID, userId)
            .set(MEETING_ROOM_INVITEE.ADDED_BY, by)
            .set(MEETING_ROOM_INVITEE.ADDED_AT, now())
            .onConflictDoNothing()
            .execute() == 1

    /** Records [userId]'s removal; false when they were not a current invitee. */
    fun remove(
        meetingId: UUID,
        userId: UUID,
        by: UUID?,
    ): Boolean =
        tenantDsl
            .current()
            .update(MEETING_ROOM_INVITEE)
            .set(MEETING_ROOM_INVITEE.REMOVED_AT, now())
            .set(MEETING_ROOM_INVITEE.REMOVED_BY, by)
            .where(
                MEETING_ROOM_INVITEE.MEETING_ID.eq(meetingId),
                MEETING_ROOM_INVITEE.USER_ID.eq(userId),
                MEETING_ROOM_INVITEE.REMOVED_AT.isNull,
            ).execute() == 1

    private fun now(): OffsetDateTime = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    private fun MeetingRoomInviteeRecord.row() =
        RoomInviteeRow(id, meetingId, userId, addedBy, addedAt.toInstant(), removedBy, removedAt?.toInstant())
}

/**
 * One invitation per person (review S5): their current one, else the latest they were removed from; in the order they were
 * added. A person removed and invited again is one row of the tracker and of the invitees' list.
 */
internal fun List<RoomInviteeRow>.perPerson(): List<RoomInviteeRow> =
    groupBy { it.userId }
        .values
        .map { rows -> rows.firstOrNull { it.removedAt == null } ?: rows.maxWith(compareBy({ it.removedAt }, { it.addedAt })) }
        .sortedWith(compareBy({ it.addedAt }, { it.id }))
