package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.Clearances
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.forum.ForumDirectory
import com.memo.identity.UserStatus
import com.memo.identity.UserSummaries
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import com.memo.meeting.RoomInviteesChanged
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** An invitee of a review room as the officers see them: [member] when they hold a seat on the committee today. */
data class RoomInviteeView(
    val userId: UUID,
    val name: String,
    val member: Boolean,
    val addedAt: Instant,
    val removedAt: Instant?,
)

/**
 * A review room's invitees (Phase 5 E09, design §1.2, §3): read by its officers, changed by its secretaries (or
 * `forums.manage`) while it is a draft or open. Each person must be an active user cleared for the room's level (422
 * `NOT_CLEARED`); at most [MAX_PER_CALL] at once and [MAX_INVITEES] in all (422 `TOO_MANY`). Removing ends their access at
 * once (the paper rule reads the audience). Each change recomputes the audience, is audited as `room.invitees.changed`
 * with ids only, and publishes [MeetingChange.INVITEES] and [RoomInviteesChanged] in its transaction.
 */
@Service
class RoomInvitees(
    private val store: RoomInviteeStore,
    private val meetings: MeetingStore,
    private val guard: MeetingGuard,
    private val audience: MeetingAudience,
    private val users: UserSummaries,
    private val clearances: Clearances,
    private val directory: ForumDirectory,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
    private val reminders: DeclarationReminders,
    private val declarations: DeclarationAccess,
    private val clock: Clock,
) {
    /**
     * The room's invitees, removed ones too (one row per person: their current invitation, else the latest they were removed
     * from; review S5), for its officers: 404 for those who do not see it, 403 for its invitees.
     */
    fun list(meetingId: UUID): List<RoomInviteeView> {
        val (meeting, relation) = guard.requireVisible(meetingId)
        refuseIf(meeting.kind != MeetingKind.REVIEW, "NOT_REVIEW_ROOM") { "Only a review room has invitees." }
        if (relation != MeetingRelation.OFFICER) throw ForbiddenException(Permission.FORUMS_MANAGE)
        return views(meeting, store.all(meeting.id).perPerson())
    }

    /**
     * Invites [userIds] (those already invited are left as they are); the room's invitees after it. The room's row is locked
     * first, so two at once cannot pass [MAX_INVITEES] together (review N7). A problem points at the person's index in
     * [userIds] as sent (review N8). People invited while the room is open are asked to declare their interests, as the
     * opening asks the first ones (review N9).
     */
    fun add(
        meetingId: UUID,
        userIds: List<UUID>,
    ): List<RoomInviteeView> {
        MeetingAction.INVITE.next(guard.requireManaged(meetingId))
        val meeting = meetings.lock(meetingId) ?: throw MeetingNotFoundException()
        MeetingAction.INVITE.next(meeting)
        val wanted = userIds.distinct()
        val current = store.current(meeting.id).map { it.userId }.toSet()
        val fresh = wanted.filter { it !in current }
        val found = users.of(fresh).filterValues { it.status == UserStatus.ACTIVE }
        val ranks = clearances.rankOf(fresh)
        val level = clearances.level(meeting.classificationId)?.rank ?: Int.MAX_VALUE
        // Each person once, at the index where the request first names them.
        val firsts = userIds.withIndex().distinctBy { it.value }.filter { it.value in fresh }
        requireNoProblems(
            listOfNotNull(
                FieldProblem("userIds", "REQUIRED", "Choose at least one person.").takeIf { wanted.isEmpty() },
                FieldProblem("userIds", "TOO_MANY", "At most $MAX_PER_CALL people at once and $MAX_INVITEES in all.")
                    .takeIf { wanted.size > MAX_PER_CALL || current.size + fresh.size > MAX_INVITEES },
            ) +
                firsts.mapNotNull { (i, userId) ->
                    when {
                        userId !in found -> {
                            FieldProblem("userIds/$i", "UNKNOWN", "No such active user.")
                        }

                        (ranks[userId] ?: 0) < level -> {
                            FieldProblem("userIds/$i", "NOT_CLEARED", "Not cleared for this room's classification.")
                        }

                        else -> {
                            null
                        }
                    }
                },
        )
        val actor = actorOrNull()
        val added = fresh.filter { store.add(ids.next(), meeting.id, it, actor) }
        if (added.isNotEmpty()) {
            changed(meeting, added, emptyList())
            if (meeting.status == MeetingStatus.SCHEDULED) {
                reminders.remind(meeting, declarations.agenda(meeting), clock.instant(), manual = false, only = added.toSet())
            }
        }
        return views(meeting, store.all(meeting.id).perPerson())
    }

    /** Takes [userId] off the room: 404 when they are not a current invitee. */
    fun remove(
        meetingId: UUID,
        userId: UUID,
    ): List<RoomInviteeView> {
        val meeting = guard.requireManaged(meetingId)
        MeetingAction.INVITE.next(meeting)
        if (!store.remove(meeting.id, userId, actorOrNull())) throw MeetingNotFoundException("invitee")
        changed(meeting, emptyList(), listOf(userId))
        return views(meeting, store.all(meeting.id).perPerson())
    }

    private fun changed(
        meeting: MeetingRow,
        added: List<UUID>,
        removed: List<UUID>,
    ) {
        audit.record(
            "room.invitees.changed",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            after = mapOf("added" to added.map(UUID::toString), "removed" to removed.map(UUID::toString)),
        )
        audience.recompute(meeting)
        val tenant = TenantContext.current().value
        events.publishEvent(MeetingChanged(tenant, meeting.id, MeetingChange.INVITEES))
        events.publishEvent(RoomInviteesChanged(tenant, meeting.id, added, removed))
    }

    private fun views(
        meeting: MeetingRow,
        rows: List<RoomInviteeRow>,
    ): List<RoomInviteeView> {
        val names = users.of(rows.map { it.userId }.distinct())
        val members = directory.membersOn(meeting.committee.forumId).map { it.userId }.toSet()
        return rows.map {
            RoomInviteeView(it.userId, names[it.userId]?.displayName.orEmpty(), it.userId in members, it.addedAt, it.removedAt)
        }
    }

    companion object {
        const val MAX_PER_CALL = 100

        /** A room is for a few readers, not the organisation: at most this many current invitees. */
        const val MAX_INVITEES = 100
    }
}
