package com.memo.room.internal

import com.memo.common.authz.Clearances
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRef
import com.memo.identity.UserSummaries
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingItems
import com.memo.meeting.MeetingRef
import com.memo.meeting.MeetingStatus
import com.memo.meeting.MeetingView
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Recusals
import com.memo.meeting.ReviewRooms
import com.memo.meeting.RoomClosed
import com.memo.meeting.RoomInviteesChanged
import com.memo.notification.NotificationKind
import com.memo.notification.Notifications
import com.memo.notification.RecipientLookup
import com.memo.room.RoomSignedOff
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Tells people about review rooms (Phase 5 E09 design §3.3), in the transaction of the change (ADR-0030: the notification
 * and its email are written in the same commit, so a rolled-back change tells nobody): the invitees when a room opens, is
 * extended or withdrawn after it opened, and a person invited while it is open; the secretaries in office not recused
 * from the matter when someone signs off (never the signer), and the secretaries when it closes, with the counts. The
 * body names the committee, the room's number and closing time and links to the room; never a title, a matter, a paper,
 * a comment or a reason. The actor is never told about their own change.
 */
@Component
class RoomNotices(
    private val rooms: ReviewRooms,
    private val items: MeetingItems,
    private val store: SignOffStore,
    private val recusals: Recusals,
    private val viewers: MeetingViewers,
    private val clearances: Clearances,
    private val directory: ForumDirectory,
    private val users: UserSummaries,
    private val recipients: RecipientLookup,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
) {
    @EventListener
    fun onChanged(event: MeetingChanged) {
        val kind = NOTICES[event.change] ?: return
        val room = rooms.room(event.meetingId)
        // A draft withdrawn was never shown to its invitees: only a room that opened (and took its number) tells them.
        val shown = room != null && (kind != NotificationKind.MEETING_ROOM_WITHDRAWN || room.label != null)
        if (shown) tell(checkNotNull(room), rooms.invitees(room.id).map { it.userId }.toSet(), kind)
    }

    /** A person invited while the room is open gets the opening notice. */
    @EventListener
    fun onInvitees(event: RoomInviteesChanged) {
        val room = rooms.room(event.meetingId)?.takeIf { it.status == MeetingStatus.SCHEDULED } ?: return
        tell(room, event.added.toSet(), NotificationKind.MEETING_ROOM_OPENED)
    }

    @EventListener
    fun onSignedOff(event: RoomSignedOff) {
        val room = rooms.room(event.meetingId) ?: return
        val row = store.find(event.signOffId) ?: return
        val item = items.agenda(room.id).item(event.itemId)?.number
        // The secretaries who see the matter in full and are not recused from it (review S2, N14), never the signer.
        val people =
            readers(room, rooms.secretaries(room.forumId) - event.userId)
                .filterValues { it.seesItem(event.itemId) && event.itemId !in it.recused }
                .keys - recusals.recusedFrom(event.itemId)
        val extra =
            mapOf(
                "person" to users.of(event.userId)?.displayName.orEmpty(),
                "item" to item.orEmpty(),
                "choice" to row.choice.name,
            )
        tell(room, people, NotificationKind.MEETING_ROOM_SIGNED_OFF, extra)
    }

    /**
     * The secretaries are told the room closed, each with the counts of the matters they see in full and are not recused
     * from (review S1: a secretary recused from a matter learns nothing of its sign-offs), pending counted as the tracker
     * counts it (an invitee who sees the matter in full and is not recused from it; review N4).
     */
    @EventListener
    fun onClosed(event: RoomClosed) {
        val room = rooms.room(event.meetingId) ?: return
        val current = rooms.invitees(room.id).map { it.userId }
        val latest = latestOf(store.ofRoom(room.id)).filterKeys { (_, user) -> user in current }
        val matters = rooms.matters(room.id)
        val reviewers = readers(room, current.toSet(), asInvitees = true)
        val recused = recusals.ofMeeting(room.id)
        val reviewable = { item: UUID, user: UUID ->
            user !in recused[item].orEmpty() && reviewers[user]?.let { it.seesItem(item) && item !in it.recused } == true
        }
        readers(room, rooms.secretaries(room.forumId)).forEach { (secretary, view) ->
            val seen = matters.filter { view.seesItem(it) && it !in view.recused && secretary !in recused[it].orEmpty() }.toSet()
            val by =
                latest
                    .filterKeys { (item, _) -> item in seen }
                    .values
                    .groupingBy { it.choice.name }
                    .eachCount()
            val pending = seen.sumOf { item -> current.count { user -> latest[item to user] == null && reviewable(item, user) } }
            val counts =
                mapOf(
                    "approve" to (by["APPROVE"] ?: 0).toString(),
                    "comment" to (by["COMMENT"] ?: 0).toString(),
                    "decline" to (by["DECLINE"] ?: 0).toString(),
                    "pending" to pending.toString(),
                )
            tell(room, setOf(secretary), NotificationKind.MEETING_ROOM_CLOSED, counts)
        }
    }

    /**
     * [kind] about [room] to [people], but the actor and anyone whose clearance does not reach the room's level (review S2:
     * a secretary below a room classified above the committee, or an invitee whose clearance was lowered, is told nothing).
     */
    fun tell(
        room: MeetingRef,
        people: Set<UUID>,
        kind: NotificationKind,
        extra: Map<String, String> = emptyMap(),
    ) {
        val forum = directory.forum(room.forumId)
        val candidates = people - setOfNotNull(actorOrNull())
        if (forum == null || candidates.isEmpty()) return
        val level = clearances.level(room.classificationId)?.rank ?: Int.MAX_VALUE
        val ranks = clearances.rankOf(candidates)
        val told = candidates.filter { (ranks[it] ?: 0) >= level }.toSet()
        val params = params(room, forum) + extra
        val link = "/meetings/${room.id}"
        if (told.isNotEmpty()) recipients.recipients(told).values.forEach { notifications.notify(it, kind, params, link) }
    }

    /**
     * [people] on [room] as the paper rule sees each (their seats and clearance), in one statement per fifty; [asInvitees]:
     * as invitees reading the room while it was open (the closing counts, after the close).
     */
    private fun readers(
        room: MeetingRef,
        people: Set<UUID>,
        asInvitees: Boolean = false,
    ): Map<UUID, MeetingView> = if (people.isEmpty()) emptyMap() else viewers.ofUsers(room.id, people.associateWith { false }, asInvitees)

    private fun params(
        room: MeetingRef,
        forum: ForumRef,
    ): Map<String, String> {
        val tenant = registry.current()
        val closes = room.endsAt.atZone(room.timeZone)
        return mapOf(
            "committee" to forum.name,
            "room" to room.label.orEmpty(),
            "closes" to "${closes.toLocalDate()} ${closes.toLocalTime().truncatedTo(ChronoUnit.MINUTES)} ${room.timeZone.id}",
            "closesAt" to room.endsAt.toString(),
            "organisation" to tenant?.name.orEmpty(),
            "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + "/meetings/${room.id}"),
        )
    }

    private companion object {
        /** The meeting changes the invitees hear of. */
        val NOTICES =
            mapOf(
                MeetingChange.ROOM_OPENED to NotificationKind.MEETING_ROOM_OPENED,
                MeetingChange.ROOM_EXTENDED to NotificationKind.MEETING_ROOM_EXTENDED,
                MeetingChange.CANCELLED to NotificationKind.MEETING_ROOM_WITHDRAWN,
            )
    }
}
