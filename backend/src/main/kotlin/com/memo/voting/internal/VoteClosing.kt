package com.memo.voting.internal

import com.memo.forum.PassRules
import com.memo.forum.Tally
import com.memo.meeting.DeclarationChanged
import com.memo.meeting.ItemVoters
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingItems
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * How a vote ends (design §1.4):
 *  - the secretary closes an open vote: its ballots are counted under the rule copied at open, over the seats eligible now
 *    plus every seat that voted (design §1.2), and the result is set once (T4 writes the decision and adds the chair's
 *    casting vote on a tie);
 *  - someone who had voted (or whose alternate voted for their seat) declares an interest in the item or its parent, or is
 *    ruled not to vote on it: the vote is cancelled in the declaring transaction and the secretaries are told (ADR-0076: the
 *    only safe answer for a secret ballot too);
 *  - the meeting is cancelled: its active votes are cancelled with it.
 * Closing and these cancellations lock the vote row, so a ballot in flight (which holds a share lock) commits before them
 * and one after them reads the vote closed. Inside a tenant transaction.
 */
@Service
class VoteClosing(
    private val scenes: VoteScenes,
    private val store: VoteStore,
    private val ballots: BallotStore,
    private val voters: ItemVoters,
    private val items: MeetingItems,
    private val audit: VoteAudit,
    private val notifier: VoteNotifier,
    private val clock: Clock,
) {
    /** Closes an open vote with its result (409 `VOTE_NOT_OPEN` otherwise). */
    fun close(
        voteId: UUID,
        version: Long,
    ): VoteRow {
        val scene = scenes.managed(voteId, VoteLock.UPDATE)
        val vote = scene.vote
        VoteRules.next(vote.state, VoteAction.CLOSE)
        requireVersion(vote, version)
        val rule = checkNotNull(vote.rule) { "an open vote has its rule" }
        val cast = ballots.ofVote(voteId)
        val electorate = voters.of(vote)
        val eligible = Eligibility.base(rule.base, electorate, cast.map { it.seatMemberId }.toSet())
        val tally =
            Tally(
                votesFor = cast.count { it.choice == BallotChoice.FOR },
                votesAgainst = cast.count { it.choice == BallotChoice.AGAINST },
                votesAbstain = cast.count { it.choice == BallotChoice.ABSTAIN },
            )
        val passed = PassRules.evaluate(rule, tally, eligible.size)
        val result =
            VoteResult(
                outcome = passed.outcome,
                votesFor = tally.votesFor,
                votesAgainst = tally.votesAgainst,
                votesAbstain = tally.votesAbstain,
                base = passed.base,
                needed = passed.needed,
                tie = passed.tie,
                eligible = eligible.sortedBy { it.toString() },
                closedBy = actor(),
                closedAt = now(),
            )
        requireUpdated(store.close(voteId, version, result), voteId, version)
        audit.closed(vote, result)
        return checkNotNull(store.find(voteId))
    }

    /**
     * A declaration changed (in its transaction): when its declarant is now recused from the item or not voting on it, an
     * open vote on the item or on one of its sub-items in which they (or their alternate, for their seat) already voted is
     * cancelled, and the secretaries not recused from it are told.
     */
    @EventListener
    fun onDeclaration(event: DeclarationChanged) {
        if (!event.recused && !event.notVoting) return
        val open = openUnder(event.meetingId, event.itemId)
        val voted = ballots.ofVotes(open.map { it.id }).filter { it.userId == event.userId || it.forUserId == event.userId }
        open.filter { vote -> voted.any { it.voteId == vote.id } }.forEach { found ->
            val vote = store.find(found.id, VoteLock.UPDATE)?.takeIf { it.state.open } ?: return@forEach
            val cancel = VoteCancel(CancelKind.VOTER_DECLARED, null, event.userId, actorOrNull(), now())
            requireUpdated(store.cancel(vote.id, vote.version, vote.state, cancel), vote.id, vote.version)
            audit.cancelled(vote, cancel)
            notifier.cancelledByDeclaration(vote)
        }
    }

    /** The meeting was cancelled (in its transaction): its prepared, open and waiting votes are cancelled with it. */
    @EventListener
    fun onMeetingChanged(event: MeetingChanged) {
        if (event.change != MeetingChange.CANCELLED) return
        store.ofMeetings(listOf(event.meetingId), ACTIVE).forEach { found ->
            val vote = store.find(found.id, VoteLock.UPDATE)?.takeIf { it.state.active } ?: return@forEach
            val cancel = VoteCancel(CancelKind.MEETING_CANCELLED, null, null, actorOrNull(), now())
            requireUpdated(store.cancel(vote.id, vote.version, vote.state, cancel), vote.id, vote.version)
            audit.cancelled(vote, cancel)
        }
    }

    /** The open votes of [meetingId] on [itemId] or one of its sub-items. */
    private fun openUnder(
        meetingId: UUID,
        itemId: UUID,
    ): List<VoteRow> {
        val inMeeting = store.ofMeetings(listOf(meetingId), OPEN)
        if (inMeeting.isEmpty()) return inMeeting
        val subItems =
            items
                .agenda(meetingId)
                .items
                .filter { it.parentId == itemId }
                .map { it.id }
        return inMeeting.filter { it.itemId == itemId || it.itemId in subItems }
    }

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    private companion object {
        val OPEN = listOf(VoteState.OPEN, VoteState.AWAITING_CASTING_VOTE)
        val ACTIVE = VoteState.entries.filter { it.active }
    }
}
