package com.memo.meeting

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRef
import com.memo.forum.ForumRole
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.RevisionStore
import com.memo.meeting.internal.RoomInviteeStore
import com.memo.meeting.internal.RoomStore
import com.memo.meeting.internal.actorOrNull
import com.memo.meeting.internal.perPerson
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** A person invited to a review room (Phase 5 E09): [removedAt] when the secretary took them off. */
data class RoomInvitee(
    val userId: UUID,
    val addedAt: Instant,
    val removedAt: Instant?,
)

/**
 * Review rooms for the `room` module (Phase 5 E09, design §2): the room, its invitees, the rooms a person is invited to,
 * the committee's secretaries, and whether an invitee may sign off on a matter. Inside a tenant transaction; no access
 * decision is made here except [eligible], [seated] and [listed], which read the actor's own view and seats.
 */
@Component
@Suppress("TooManyFunctions") // The meeting module's one facade for the room module, as BookSources is for the book module.
class ReviewRooms(
    private val store: MeetingStore,
    private val rooms: RoomStore,
    private val revisions: RevisionStore,
    private val invitees: RoomInviteeStore,
    private val directory: ForumDirectory,
    private val guard: MeetingGuard,
    private val access: MeetingAccess,
    private val items: MeetingItems,
    private val clock: Clock,
) {
    /** The committee, if the actor sees it (as its meetings' lists ask); the meeting module's 404 otherwise. */
    fun requireForum(forumId: UUID): ForumRef = guard.requireForum(forumId)

    /** [meetingId] if it is a review room. */
    fun room(meetingId: UUID): MeetingRef? = store.find(meetingId)?.takeIf { it.kind == MeetingKind.REVIEW }?.ref()

    /**
     * The room read with a share lock: a sign-off is taken only while it is open, and closing it waits for the sign-off. A
     * meeting that is not a room is not locked (review N2).
     */
    fun shared(meetingId: UUID): MeetingRef? = rooms.share(meetingId)?.ref()

    /**
     * The room with its row locked to the end of the transaction (FOR NO KEY UPDATE, as its lifecycle locks it): "Remind
     * now" runs one at a time per room (review S4).
     */
    fun locked(meetingId: UUID): MeetingRef? = store.lock(meetingId)?.takeIf { it.kind == MeetingKind.REVIEW }?.ref()

    /**
     * Whether [room] is open now: SCHEDULED and its closing time not reached (review S3: from its closing time nobody signs
     * off or reads as an invitee, whether or not the close has run yet).
     */
    fun isOpen(room: MeetingRef): Boolean = room.kind == MeetingKind.REVIEW && Rooms.open(room.status, room.endsAt, clock.instant())

    /**
     * The invitees of [meetingId], in the order they were added: the current ones; with [removed], one row per person ever
     * invited (their current invitation, else the latest they were removed from; review S5).
     */
    fun invitees(
        meetingId: UUID,
        removed: Boolean = false,
    ): List<RoomInvitee> =
        (if (removed) invitees.all(meetingId).perPerson() else invitees.current(meetingId))
            .map { RoomInvitee(it.userId, it.addedAt, it.removedAt) }

    /** The current invitees of each of [meetingIds], in one statement (a room without any is absent). */
    fun inviteesOf(meetingIds: Collection<UUID>): Map<UUID, Set<UUID>> = invitees.currentOf(meetingIds)

    /** Whether [userId] is a current invitee of [meetingId]. */
    fun invited(
        meetingId: UUID,
        userId: UUID,
    ): Boolean = invitees.invited(meetingId, userId)

    /** The open rooms [userId] is a current invitee of, by closing time ("My review rooms"): their closing time not passed. */
    fun openRoomsOf(userId: UUID): List<MeetingRef> =
        store
            .findAll(invitees.roomsOf(userId, MeetingStatus.SCHEDULED))
            .map { it.ref() }
            .filter { isOpen(it) }
            .sortedWith(compareBy({ it.endsAt }, { it.id }))

    /**
     * When [meetingId] stopped being open: the time it was withdrawn (its last change, as nothing changes a withdrawn
     * room) or closed (its closing time, which a close by hand brings forward, and which ends it even before the close runs:
     * review S3); null while it is a draft or open.
     */
    fun endedAt(meetingId: UUID): Instant? =
        store.find(meetingId)?.takeIf { it.kind == MeetingKind.REVIEW }?.let {
            when (it.status) {
                MeetingStatus.CANCELLED -> it.updatedAt
                MeetingStatus.CLOSED -> it.endsAt
                MeetingStatus.SCHEDULED -> it.endsAt.takeIf { end -> !end.isAfter(clock.instant()) }
                else -> null
            }
        }

    /** For each matter of room [meetingId], the revision in which its papers last changed (or it was first published). */
    fun papersChangedIn(meetingId: UUID): Map<UUID, Int> = revisions.papersChangedIn(meetingId)

    /** Open rooms closing by [until], soonest first (the deadline reminders): at most [limit]. */
    fun openClosingBy(
        until: Instant,
        limit: Int,
    ): List<MeetingRef> = rooms.closingBy(until, limit).map { it.ref() }

    /**
     * The committee's rooms the actor may find in its list, newest first, at most [limit], chosen in one query (review S6):
     * for its officers every room in [statuses] (none: any); for anyone else the open ones they are a current invitee of.
     * The caller still applies the access rule to each (an officer's clearance, an invitee's room closing).
     */
    fun listed(
        forumId: UUID,
        statuses: Set<MeetingStatus>,
        limit: Int,
    ): List<MeetingRef> {
        val user = actorOrNull() ?: return emptyList()
        val rows =
            when {
                access.officer(forumId) -> {
                    rooms.ofForum(forumId, statuses, limit)
                }

                statuses.isEmpty() || MeetingStatus.SCHEDULED in statuses -> {
                    rooms.ofForumInvited(
                        forumId,
                        user,
                        MeetingStatus.SCHEDULED,
                        limit,
                    )
                }

                else -> {
                    emptyList()
                }
            }
        return rows.map { it.ref() }
    }

    /** The room's matters in its latest revision (its published items but standing ones), in agenda order. */
    fun matters(meetingId: UUID): List<UUID> =
        items
            .agenda(meetingId)
            .items
            .filter { it.published && it.kind != AgendaItemKind.STANDING }
            .map { it.id }

    /** The committee's secretaries in office today: they run its rooms and are told of sign-offs. */
    fun secretaries(forumId: UUID): Set<UUID> =
        directory
            .membersOn(forumId)
            .filter { it.role == ForumRole.SECRETARY }
            .map { it.userId }
            .toSet()

    /**
     * Whether the actor holds a seat in office on the committee that reads others' sign-offs (the owner's decision of
     * 2026-12-22, review S9): a secretary, or the chair (the vice-chair when there is no chair). `forums.manage` alone runs
     * a room but does not read its sign-offs.
     */
    fun seated(forumId: UUID): Boolean = access.role(forumId) == ForumRole.SECRETARY || access.chairs(forumId)

    /**
     * Whether the person [view] is about may sign off on [itemId] now (design §1.2 invariant 3): the room is open, they are
     * a current invitee ([invited], read once by the caller: review S6), and they see the matter in full and are not
     * recused from it.
     */
    fun eligible(
        view: MeetingView,
        itemId: UUID,
        invited: Boolean,
    ): Boolean = invited && isOpen(view.meeting) && view.seesItem(itemId) && itemId !in view.recused
}

/** When a review room is open (Phase 5 E09, review S3): SCHEDULED, and [now] before its closing time. */
object Rooms {
    fun open(
        status: MeetingStatus,
        endsAt: Instant,
        now: Instant,
    ): Boolean = status == MeetingStatus.SCHEDULED && now.isBefore(endsAt)
}
