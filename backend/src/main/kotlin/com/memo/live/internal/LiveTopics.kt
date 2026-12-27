package com.memo.live.internal

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.live.LiveTopic
import com.memo.meeting.MeetingViewers
import com.memo.meeting.OpenMeetings
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The topics a stream opens on (design E07 §1.1, §4), fixed for its lifetime; reconnecting checks them again:
 *  - always the user's own;
 *  - with a meeting: its audience's topic if the viewer may read the meeting ([MeetingViewers], the meeting module's 404
 *    otherwise, before any byte of the stream), and its officers' topic (the notes per item) if they keep its notes (a
 *    secretary or `forums.manage`) and are recused from none of its items: a hint names the item whose notes changed, and a
 *    recused person may learn when things changed, never which item (ADR-0079, threat I3).
 *  - with a meeting without a committee (ADR-0085): its topic if the viewer organises it or was invited; there are no notes.
 * One read-only tenant transaction; no connection is held afterwards.
 */
@Component
internal class LiveTopics(
    private val viewers: MeetingViewers,
    private val openMeetings: OpenMeetings,
    private val transactions: TenantTransactions,
) {
    fun of(
        userId: UUID,
        meetingId: UUID?,
    ): List<LiveTopic> {
        val own = LiveTopic.user(userId)
        if (meetingId == null) return listOf(own)
        val officers =
            transactions.readInTenant(TenantContext.current()) {
                if (openMeetings.find(meetingId) != null) {
                    openMeetings.requireSeen(meetingId)
                    false
                } else {
                    viewers.of(meetingId).let { it.manages && it.recused.isEmpty() }
                }
            }
        return listOfNotNull(own, LiveTopic.meeting(meetingId), LiveTopic.officers(meetingId).takeIf { officers })
    }
}
