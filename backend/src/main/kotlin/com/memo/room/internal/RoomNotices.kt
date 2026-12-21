package com.memo.room.internal

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRef
import com.memo.identity.UserSummaries
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingItems
import com.memo.meeting.MeetingRef
import com.memo.meeting.MeetingStatus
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
        val people = rooms.secretaries(room.forumId) - recusals.recusedFrom(event.itemId) - event.userId
        val extra =
            mapOf(
                "person" to users.of(event.userId)?.displayName.orEmpty(),
                "item" to item.orEmpty(),
                "choice" to row.choice.name,
            )
        tell(room, people, NotificationKind.MEETING_ROOM_SIGNED_OFF, extra)
    }

    @EventListener
    fun onClosed(event: RoomClosed) {
        val room = rooms.room(event.meetingId) ?: return
        val current = rooms.invitees(room.id).map { it.userId }.toSet()
        val latest = latestOf(store.ofRoom(room.id)).filterKeys { (_, user) -> user in current }
        val by = latest.values.groupingBy { it.choice.name }.eachCount()
        val matters = rooms.matters(room.id)
        val recused = recusals.ofMeeting(room.id)
        val pending =
            matters.sumOf { item -> current.count { user -> latest[item to user] == null && user !in recused[item].orEmpty() } }
        val counts =
            mapOf(
                "approve" to (by["APPROVE"] ?: 0).toString(),
                "comment" to (by["COMMENT"] ?: 0).toString(),
                "decline" to (by["DECLINE"] ?: 0).toString(),
                "pending" to pending.toString(),
            )
        tell(room, rooms.secretaries(room.forumId), NotificationKind.MEETING_ROOM_CLOSED, counts)
    }

    /** [kind] about [room] to [people], but the actor. */
    fun tell(
        room: MeetingRef,
        people: Set<UUID>,
        kind: NotificationKind,
        extra: Map<String, String> = emptyMap(),
    ) {
        val forum = directory.forum(room.forumId) ?: return
        val told = people - setOfNotNull(actorOrNull())
        if (told.isEmpty()) return
        val params = params(room, forum) + extra
        val link = "/meetings/${room.id}"
        recipients.recipients(told).values.forEach { notifications.notify(it, kind, params, link) }
    }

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
