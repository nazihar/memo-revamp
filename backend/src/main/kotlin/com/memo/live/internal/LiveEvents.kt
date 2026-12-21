package com.memo.live.internal

import com.memo.common.events.TenantScopedEvent
import com.memo.common.tenant.TenantId
import com.memo.identity.SessionEnded
import com.memo.live.Live
import com.memo.live.LiveKind
import com.memo.live.LiveMessage
import com.memo.live.LiveTopic
import com.memo.meeting.AgendaPublished
import com.memo.meeting.AttendanceChanged
import com.memo.meeting.DeclarationChanged
import com.memo.meeting.ItemProgressed
import com.memo.meeting.MeetingChanged
import com.memo.minutes.DecisionRecorded
import com.memo.minutes.ItemNotesSaved
import com.memo.notification.NotificationsChanged
import com.memo.voting.BallotCast
import com.memo.voting.VoteCancelled
import com.memo.voting.VoteClosed
import com.memo.voting.VoteOpened
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The domain events that become hints (design E07 §1.2, ADR-0079): each maps to one kind on the meeting's topic (the notes
 * on its officers' topic) with only the fields the kind carries. Never the user, the vote, the seat or the declaration's
 * item: of items, only the current one (`meeting.progress`) and, for the officers, the one whose notes changed. A user's
 * notifications are `user.notifications` on their own topic (no body); an ended session is `session.ended` on its internal
 * topic, which closes its streams and is never written to a browser.
 *
 * Synchronous listeners, inside the changing transaction: [Live.publish] queues the hint when it commits (never when it
 * rolls back), or at once outside a transaction (a sign-out). Not `@TransactionalEventListener`, which would write a
 * Modulith publication row for every hint.
 */
@Component
internal class LiveEvents(
    private val live: Live,
) {
    /** The bell, the Inbox summary and "votes waiting" refetch: never what the notification says, nor how many. */
    @EventListener
    fun notificationsChanged(event: NotificationsChanged) =
        live.publish(LiveMessage(TenantId(event.tenantId), LiveTopic.user(event.userId), LiveKind.USER_NOTIFICATIONS))

    /** The session's streams close on every node (`bye SESSION_ENDED`); the key names the session, never its id. */
    @EventListener
    fun sessionEnded(event: SessionEnded) =
        live.publish(LiveMessage(TenantId(event.tenantId), LiveTopic.session(event.sessionKey), LiveKind.SESSION_ENDED))

    @EventListener
    fun meetingChanged(event: MeetingChanged) = meeting(event.tenantId, event.meetingId, LiveKind.MEETING_STATE)

    @EventListener
    fun agendaPublished(event: AgendaPublished) =
        meeting(event.tenantId, event.meetingId, LiveKind.MEETING_AGENDA, n = event.revision.toLong())

    @EventListener
    fun attendanceChanged(event: AttendanceChanged) = meeting(event.tenantId, event.meetingId, LiveKind.MEETING_ATTENDANCE)

    @EventListener
    fun itemProgressed(event: ItemProgressed) =
        meeting(event.tenantId, event.meetingId, LiveKind.MEETING_PROGRESS, event.itemId, event.seq.toLong())

    /** The meeting only: never who declared, on which item, or whether they are recused. */
    @EventListener
    fun declarationChanged(event: DeclarationChanged) = meeting(event.tenantId, event.meetingId, LiveKind.MEETING_DECLARATIONS)

    /** Votes opened, cast on, closed or cancelled: the meeting only, never the vote, its item or the seat. */
    @EventListener(VoteOpened::class, BallotCast::class, VoteClosed::class, VoteCancelled::class)
    fun votes(event: TenantScopedEvent) {
        val meetingId =
            when (event) {
                is VoteOpened -> event.meetingId
                is BallotCast -> event.meetingId
                is VoteClosed -> event.meetingId
                is VoteCancelled -> event.meetingId
                else -> return
            }
        meeting(event.tenantId, meetingId, LiveKind.MEETING_VOTES)
    }

    @EventListener
    fun decisionRecorded(event: DecisionRecorded) = meeting(event.tenantId, event.meetingId, LiveKind.MEETING_DECISIONS)

    /** To the officers who keep the notes only: the item and the version's number, never the text or who saved it. */
    @EventListener
    fun notesSaved(event: ItemNotesSaved) =
        live.publish(
            LiveMessage(
                TenantId(event.tenantId),
                LiveTopic.officers(event.meetingId),
                LiveKind.MEETING_NOTES,
                event.itemId,
                event.seq.toLong(),
            ),
        )

    private fun meeting(
        tenant: UUID,
        meetingId: UUID,
        kind: LiveKind,
        itemId: UUID? = null,
        n: Long? = null,
    ) = live.publish(LiveMessage(TenantId(tenant), LiveTopic.meeting(meetingId), kind, itemId, n))
}
