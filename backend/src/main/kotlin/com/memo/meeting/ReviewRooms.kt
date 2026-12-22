package com.memo.meeting

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRef
import com.memo.forum.ForumRole
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.RoomInviteeStore
import com.memo.meeting.internal.RoomStore
import org.springframework.stereotype.Component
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
 * decision is made here except [eligible], which reads the actor's own [MeetingView].
 */
@Component
class ReviewRooms(
    private val store: MeetingStore,
    private val rooms: RoomStore,
    private val invitees: RoomInviteeStore,
    private val directory: ForumDirectory,
    private val guard: MeetingGuard,
    private val items: MeetingItems,
) {
    /** The committee, if the actor sees it (as its meetings' lists ask); the meeting module's 404 otherwise. */
    fun requireForum(forumId: UUID): ForumRef = guard.requireForum(forumId)

    /** [meetingId] if it is a review room. */
    fun room(meetingId: UUID): MeetingRef? = store.find(meetingId)?.takeIf { it.kind == MeetingKind.REVIEW }?.ref()

    /** The room read with a share lock: a sign-off is taken only while it is open, and closing it waits for the sign-off. */
    fun shared(meetingId: UUID): MeetingRef? = rooms.share(meetingId)?.takeIf { it.kind == MeetingKind.REVIEW }?.ref()

    /** The current invitees of [meetingId], in the order they were added; with [removed], those taken off too. */
    fun invitees(
        meetingId: UUID,
        removed: Boolean = false,
    ): List<RoomInvitee> =
        (if (removed) invitees.all(meetingId) else invitees.current(meetingId)).map { RoomInvitee(it.userId, it.addedAt, it.removedAt) }

    /** Whether [userId] is a current invitee of [meetingId]. */
    fun invited(
        meetingId: UUID,
        userId: UUID,
    ): Boolean = invitees.invited(meetingId, userId)

    /** The open rooms [userId] is a current invitee of, by closing time ("My review rooms"). */
    fun openRoomsOf(userId: UUID): List<MeetingRef> =
        store
            .findAll(invitees.roomsOf(userId, MeetingStatus.SCHEDULED))
            .filter { it.kind == MeetingKind.REVIEW && it.status == MeetingStatus.SCHEDULED }
            .sortedWith(compareBy({ it.endsAt }, { it.id }))
            .map { it.ref() }

    /**
     * When [meetingId] stopped being open: the time it was withdrawn (its last change, as nothing changes a withdrawn
     * room) or closed (its closing time, which a close by hand brings forward); null while it is a draft or open.
     */
    fun endedAt(meetingId: UUID): Instant? =
        store.find(meetingId)?.takeIf { it.kind == MeetingKind.REVIEW }?.let {
            when (it.status) {
                MeetingStatus.CANCELLED -> it.updatedAt
                MeetingStatus.CLOSED -> it.endsAt
                else -> null
            }
        }

    /** Open rooms closing by [until], soonest first (the deadline reminders): at most [limit]. */
    fun openClosingBy(
        until: Instant,
        limit: Int,
    ): List<MeetingRef> = rooms.closingBy(until, limit).map { it.ref() }

    /** The committee's rooms, newest first. */
    fun ofForum(forumId: UUID): List<MeetingRef> =
        store
            .ofForum(forumId)
            .filter { it.kind == MeetingKind.REVIEW }
            .sortedByDescending { it.createdAt }
            .map { it.ref() }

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
     * Whether the person [view] is about may sign off on [itemId] now (design §1.2 invariant 3): the room is open, they are
     * a current invitee, and they see the matter in full and are not recused from it.
     */
    fun eligible(
        view: MeetingView,
        itemId: UUID,
    ): Boolean =
        view.meeting.kind == MeetingKind.REVIEW &&
            view.meeting.status == MeetingStatus.SCHEDULED &&
            invitees.invited(view.meeting.id, view.userId) &&
            view.seesItem(itemId) &&
            itemId !in view.recused
}
