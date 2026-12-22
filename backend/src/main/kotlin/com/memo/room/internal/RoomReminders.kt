package com.memo.room.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.common.tenant.TenantDsl
import com.memo.common.web.refuseIf
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.RoomPolicy
import com.memo.jooq.tables.references.ROOM_REMINDER
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingRef
import com.memo.meeting.MeetingSweepStep
import com.memo.meeting.MeetingView
import com.memo.meeting.MeetingViewers
import com.memo.meeting.ReviewRooms
import com.memo.notification.NotificationKind
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID

/** How a person was reminded (design §1.4): before the close, once per room; or by the secretary's "Remind now". */
enum class RoomReminderKind { DEADLINE, BY_HAND }

/** What "Remind now" did: how many people it reminded, and when. */
data class Reminded(
    val reminded: Int,
    val at: Instant,
)

/** The reminders review rooms sent (T5), inside a tenant transaction: insert-only. */
@Repository
class RoomReminderStore(
    private val tenantDsl: TenantDsl,
) {
    /** Records [kind] to [userId] at [at]; false when a DEADLINE one was already sent to them for [meetingId]. */
    fun sent(
        meetingId: UUID,
        userId: UUID,
        kind: RoomReminderKind,
        at: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .insertInto(ROOM_REMINDER)
            .set(ROOM_REMINDER.TENANT_ID, tenantDsl.tenant().value)
            .set(ROOM_REMINDER.MEETING_ID, meetingId)
            .set(ROOM_REMINDER.USER_ID, userId)
            .set(ROOM_REMINDER.KIND, kind.name)
            .set(ROOM_REMINDER.SENT_AT, at.atOffset(ZoneOffset.UTC))
            .onConflictDoNothing()
            .execute() == 1

    /** The last "Remind now" on [meetingId]: when, and how many people it reminded; null when never. */
    fun lastReminded(meetingId: UUID): Reminded? =
        lastByHand(meetingId)?.let { at ->
            Reminded(
                tenantDsl.current().fetchCount(
                    ROOM_REMINDER,
                    ROOM_REMINDER.MEETING_ID.eq(meetingId),
                    ROOM_REMINDER.KIND.eq(RoomReminderKind.BY_HAND.name),
                    ROOM_REMINDER.SENT_AT.eq(at.atOffset(ZoneOffset.UTC)),
                ),
                at,
            )
        }

    /** When [meetingId]'s invitees were last reminded by hand; null when never. */
    fun lastByHand(meetingId: UUID): Instant? =
        tenantDsl
            .current()
            .select(ROOM_REMINDER.SENT_AT)
            .from(ROOM_REMINDER)
            .where(ROOM_REMINDER.MEETING_ID.eq(meetingId), ROOM_REMINDER.KIND.eq(RoomReminderKind.BY_HAND.name))
            .orderBy(ROOM_REMINDER.SENT_AT.desc())
            .limit(1)
            .fetchOne(ROOM_REMINDER.SENT_AT)
            ?.toInstant()
}

/**
 * A review room's reminders (Phase 5 E09 design §3.3, T5), to its current invitees with a matter they may review and have
 * not signed off on (never one recused from it):
 *  - before the close ([sweep], hourly with the meeting sweep): the pinned type version's `rooms.reminderHours` before it
 *    (0: none), once per room and person;
 *  - "Remind now" ([remind]): a secretary of the committee or `forums.manage`, at most once an hour per room; matters the
 *    secretary is recused from are left out.
 * Each is audited as `room.reminded` with the kind and how many, never who.
 */
@Component
class RoomReminders(
    private val rooms: ReviewRooms,
    private val viewers: MeetingViewers,
    private val store: RoomReminderStore,
    private val signOffs: SignOffStore,
    private val notices: RoomNotices,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val audit: AuditLog,
    private val clock: Clock,
) : MeetingSweepStep {
    /** Sends the deadline reminders due at [now]; how many rooms had any sent. */
    override fun sweep(now: Instant): Int =
        rooms.openClosingBy(now.plus(MAX_AHEAD), BATCH).count { room ->
            val hours = policy(room).reminderHours
            if (hours == 0 || !room.endsAt.isAfter(now) || room.endsAt.minus(Duration.ofHours(hours.toLong())).isAfter(now)) {
                return@count false
            }
            val reminded = pending(room, rooms.matters(room.id)).filter { store.sent(room.id, it, RoomReminderKind.DEADLINE, now) }.toSet()
            tell(room, reminded, RoomReminderKind.DEADLINE)
        }

    /**
     * "Remind now" on [meetingId]: 404 unseen, 403 for anyone who does not run it, 409 `NOT_REVIEW_ROOM` on a meeting that
     * is not a room (review N3), 409 `WRONG_STATE` unless it is open (its closing time not passed), 409
     * `REMINDED_RECENTLY` within an hour of the last one. The room's row is locked first, so two at once remind once
     * (review S4: the second waits, then finds the first one's time).
     */
    fun remind(meetingId: UUID): Reminded {
        val view = managed(meetingId)
        refuseIf(view.meeting.kind != MeetingKind.REVIEW, "NOT_REVIEW_ROOM") { "Only a review room has reviewers to remind." }
        val room = rooms.locked(meetingId) ?: throw RoomNotFoundException()
        refuseIf(!rooms.isOpen(room), "WRONG_STATE") { "The review room is not open." }
        val at = now()
        val last = store.lastByHand(meetingId)
        refuseIf(last != null && last.plus(BY_HAND_EVERY).isAfter(at), "REMINDED_RECENTLY") {
            "The invitees were reminded less than an hour ago."
        }
        // A secretary recused from a matter learns nothing of it: nobody is reminded of it by this one.
        val matters = rooms.matters(meetingId).filter { it !in view.recused }
        val reminded = pending(room, matters).filter { store.sent(meetingId, it, RoomReminderKind.BY_HAND, at) }.toSet()
        tell(room, reminded, RoomReminderKind.BY_HAND)
        return Reminded(reminded.size, at)
    }

    /** [meetingId] as its manager sees it: 404 unseen, 403 for anyone who does not run it. */
    private fun managed(meetingId: UUID): MeetingView {
        val view = viewers.find(meetingId) ?: throw RoomNotFoundException()
        if (!view.manages) throw ForbiddenException(Permission.FORUMS_MANAGE)
        return view
    }

    /** The current invitees with one of [matters] they may review (seen in full, not recused) and no sign-off on it. */
    private fun pending(
        room: MeetingRef,
        matters: List<UUID>,
    ): Set<UUID> {
        val invitees = rooms.invitees(room.id).map { it.userId }
        if (invitees.isEmpty() || matters.isEmpty()) return emptySet()
        val latest = latestOf(signOffs.ofRoom(room.id))
        val views = viewers.ofUsers(room.id, invitees.associateWith { false })
        return invitees
            .filter { user ->
                val view = views[user] ?: return@filter false
                matters.any { item -> view.seesItem(item) && item !in view.recused && latest[item to user] == null }
            }.toSet()
    }

    private fun tell(
        room: MeetingRef,
        people: Set<UUID>,
        kind: RoomReminderKind,
    ): Boolean {
        if (people.isEmpty()) return false
        notices.tell(room, people, NotificationKind.MEETING_ROOM_REMINDER)
        audit.record("room.reminded", "meeting", room.id.toString(), after = mapOf("kind" to kind.name, "count" to people.size))
        return true
    }

    private fun policy(room: MeetingRef): RoomPolicy =
        directory.forum(room.forumId)?.let { policies.version(it.typeId, room.typeVersion) }?.rooms ?: RoomPolicy()

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    companion object {
        /** The longest `reminderHours` (a week): rooms closing later are not looked at. */
        val MAX_AHEAD: Duration = Duration.ofHours(RoomPolicy.MAX_REMINDER_HOURS.toLong())

        /** "Remind now" at most once an hour per room. */
        val BY_HAND_EVERY: Duration = Duration.ofHours(1)

        const val BATCH = 500
    }
}
