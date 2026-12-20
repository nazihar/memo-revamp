package com.memo.voting.internal

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.forum.ForumSeat
import com.memo.meeting.Meetings
import com.memo.meeting.Recusals
import com.memo.notification.NotificationKind
import com.memo.notification.Notifications
import com.memo.notification.RecipientLookup
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Tells people about votes (design §8), in the transaction that calls it (ADR-0030): the body names the committee and the
 * meeting's date and links to the meeting, never the item, the motion or anyone's choice (threats I2, I8). Nobody recused
 * from the item is told.
 */
@Component
class VoteNotifier(
    private val meetings: Meetings,
    private val directory: ForumDirectory,
    private val recusals: Recusals,
    private val recipients: RecipientLookup,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
) {
    /** [vote] was cancelled because someone who had voted declared (ADR-0076): the secretaries not recused from its item. */
    fun cancelledByDeclaration(vote: VoteRow) =
        tell(vote, NotificationKind.VOTE_CANCELLED_BY_RECUSAL) { seats ->
            seats.filter { it.role == ForumRole.SECRETARY }.map { it.userId }.toSet()
        }

    /**
     * [vote] closed with its result (T4, VOTE_RESULT): the committee's seats in office not recused from its item, but the
     * officer who closed it (or the chair who gave the casting vote).
     */
    fun result(vote: VoteRow) =
        tell(vote, NotificationKind.VOTE_RESULT) { seats ->
            seats.map { it.userId }.toSet() - setOfNotNull(actorOrNull())
        }

    /**
     * The secretary recorded a ballot for [ballot]'s member (T4, BALLOT_RECORDED_FOR_YOU; threats S1, S2): they are told at
     * once, by email too, how it was recorded (never the choice), so they can object to one they did not give.
     */
    fun recordedFor(
        vote: VoteRow,
        ballot: BallotRow,
    ) = tell(vote, NotificationKind.BALLOT_RECORDED_FOR_YOU, mapOf("how" to ballot.how.name)) { setOf(ballot.userId) }

    /** [kind] about [vote] to those [who] picks among its committee's seats in office, less anyone recused from its item. */
    private fun tell(
        vote: VoteRow,
        kind: NotificationKind,
        extra: Map<String, String> = emptyMap(),
        who: (List<ForumSeat>) -> Set<UUID>,
    ) {
        val meeting = meetings.find(vote.meetingId)
        val forum = directory.forum(vote.forumId)
        val people = forum?.let { who(directory.membersOn(it.id)) - recusals.recusedFrom(vote.itemId) }.orEmpty()
        if (meeting == null || forum == null || people.isEmpty()) return
        val tenant = registry.current()
        val link = "/meetings/${meeting.id}"
        val params =
            mapOf(
                "committee" to forum.name,
                "date" to
                    meeting.startsAt
                        .atZone(meeting.timeZone)
                        .toLocalDate()
                        .toString(),
                "organisation" to tenant?.name.orEmpty(),
                "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + link),
            ) + extra
        recipients.recipients(people).values.forEach { recipient -> notifications.notify(recipient, kind, params, link) }
    }
}
