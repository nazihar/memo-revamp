package com.memo.meeting.internal

import com.memo.forum.ForumChanged
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.meeting.MeetingKind
import com.memo.meeting.internal.invite.MeetingInvitations
import com.memo.meeting.internal.rsvp.Alternates
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Who a meeting is for (design E03 §1.6), materialised and recomputed in the transaction of every change that affects it:
 *  - MEMBER: every roster seat in office on the meeting's date, position seats resolved to their holders; members-only
 *    sections are for the chair, vice-chair, members and secretaries; [AudienceRow.until] is the seat's last day;
 *  - GUEST: each current guest;
 *  - ALTERNATE: a seat's alternate standing in for a member who sent apologies (design E05 §1.5), written by the reply
 *    and released here when the roster no longer allows it.
 * Item attendees (ATTENDEE) are the agenda's (T2). Officers are not audience rows: [MeetingAccess] checks them.
 */
@Component
class MeetingAudience(
    private val store: AudienceStore,
    private val meetings: MeetingStore,
    private val directory: ForumDirectory,
    private val invitations: MeetingInvitations,
    private val alternates: Alternates,
    private val invitees: RoomInviteeStore,
    private val itemMemos: ItemMemoAccess,
    private val agendas: AgendaStore,
) {
    fun recompute(meeting: MeetingRow) {
        if (meeting.kind == MeetingKind.REVIEW) return room(meeting)
        if (meeting.open) return organised(meeting)
        val roster = directory.membersOn(meeting.committee.forumId, meeting.date)
        val members =
            roster
                .groupBy { it.userId }
                .map { (user, seats) ->
                    AudienceRow(
                        meetingId = meeting.id,
                        userId = user,
                        source = AudienceSource.MEMBER,
                        membersOnly = seats.any { it.role in MEMBERS_ONLY },
                        until = if (seats.any { it.until == null }) null else seats.mapNotNull { it.until }.max(),
                    )
                }
        val guests =
            store.guests(meeting.id).map {
                AudienceRow(meeting.id, it.userId, AudienceSource.GUEST, membersOnly = false, until = null)
            }
        val before = invited(store.audience(meeting.id))
        store.replace(meeting.id, AudienceSource.MEMBER, members)
        store.replace(meeting.id, AudienceSource.GUEST, guests)
        // Newcomers are invited and leavers uninvited (design E05 §1.1), at the same sequence.
        if (invited(members + guests) != before) invitations.audienceChanged(meeting)
        // An alternate stands in only while their member holds the seat and they hold none (design E05 §1.5).
        alternates.reconcile(meeting, roster)
    }

    /**
     * A review room's audience is its invitees, never the roster (Phase 5 E09, design §1.2 invariant 1): no member, guest
     * or alternate rows, no invitation.
     */
    private fun room(meeting: MeetingRow) {
        val invited =
            invitees.current(meeting.id).map {
                AudienceRow(meeting.id, it.userId, AudienceSource.INVITEE, membersOnly = false, until = null)
            }
        store.replace(meeting.id, AudienceSource.MEMBER, emptyList())
        store.replace(meeting.id, AudienceSource.GUEST, emptyList())
        store.replace(meeting.id, AudienceSource.INVITEE, invited)
    }

    /**
     * Without a committee (ADR-0085) a meeting is for its organiser and the people invited, its guests: no roster, no
     * alternates. The organiser holds the calendar event too, and is not asked for an answer.
     */
    private fun organised(meeting: MeetingRow) {
        val organiser = listOf(AudienceRow(meeting.id, checkNotNull(meeting.organiserId), AudienceSource.ORGANISER, false, null))
        val guests = store.guests(meeting.id).map { AudienceRow(meeting.id, it.userId, AudienceSource.GUEST, false, null) }
        val before = invited(store.audience(meeting.id))
        store.replace(meeting.id, AudienceSource.ORGANISER, organiser)
        store.replace(meeting.id, AudienceSource.GUEST, guests)
        // Someone invited after a memo was put on the agenda is asked for on their own (ADR-0086).
        // Under the agenda's lock, so a memo being added now and this person do not miss each other.
        agendas.lock(meeting.id)
        val new = guests.map { it.userId } - before.map { it.first }.toSet()
        itemMemos.follow(meeting, invited = new.toSet())
        if (invited(organiser + guests) != before) invitations.audienceChanged(meeting)
    }

    /**
     * The draft [meeting] without a committee was discarded: nobody was invited yet, so the people on its list leave it, and
     * it stays its organiser's alone (a cancelled meeting is otherwise read by those invited).
     */
    fun discarded(meeting: MeetingRow) {
        if (!meeting.open) return
        store.guests(meeting.id).forEach { store.removeGuest(meeting.id, it.userId, actorOrNull()) }
        recompute(meeting)
    }

    /** The people an invitation goes to, by source (design E05 §1.1): members and guests, or an organiser and those invited. */
    private fun invited(rows: List<AudienceRow>): Set<Pair<UUID, AudienceSource>> =
        rows.filter { it.source in INVITED }.map { it.userId to it.source }.toSet()

    /** A roster change reaches the forum's meetings that are not held, cancelled or later, in the changing transaction. */
    @EventListener
    fun onForumChanged(event: ForumChanged) {
        meetings.openOfForum(event.forumId).forEach(::recompute)
    }

    companion object {
        private val INVITED = setOf(AudienceSource.MEMBER, AudienceSource.GUEST, AudienceSource.ORGANISER)

        /** The roles that sit in members-only (in camera) sections. */
        val MEMBERS_ONLY = setOf(ForumRole.CHAIR, ForumRole.VICE_CHAIR, ForumRole.MEMBER, ForumRole.SECRETARY)
    }
}
