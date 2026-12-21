package com.memo.voting.internal

import com.memo.forum.SubmissionPlacements
import com.memo.meeting.MeetingAgendaRef
import com.memo.meeting.MeetingItems
import com.memo.meeting.MeetingRef
import com.memo.meeting.Meetings
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The one lock order of every change to a vote (design "Lock order", as built in the review of PR #407):
 *  1. the submissions of the items the change may decide, in id order (E03's order: a submission's row before its
 *     meeting's, as cancelling or rescheduling the meeting and recording a decision by hand take them);
 *  2. the meeting row;
 *  3. the votes, for update, in id order (a ballot on a meeting's vote holds its vote with a share lock instead).
 * Preparing, opening, closing (by hand, at the deadline or by the last ballot of a circulation), the casting vote, a
 * declaration that may cancel a vote, and the meeting's cancel or end all take them in this order, so none waits for
 * another in a cycle. Inside a tenant transaction.
 */
@Component
class VoteLocks(
    private val placements: SubmissionPlacements,
    private val meetings: Meetings,
    private val items: MeetingItems,
) {
    /**
     * The submissions on [itemIds] of [meetingId] (read from [agenda] when the caller has it, else the meeting's), then the
     * meeting row; the meeting as locked, null when it is gone.
     */
    fun meeting(
        meetingId: UUID,
        itemIds: Collection<UUID>,
        agenda: MeetingAgendaRef? = null,
    ): MeetingRef? {
        if (itemIds.isNotEmpty()) {
            val read = agenda ?: items.agenda(meetingId)
            val submissions = itemIds.mapNotNull { read.item(it)?.submissionId }
            if (submissions.isNotEmpty()) placements.lock(submissions)
        }
        return meetings.locked(meetingId)
    }
}
