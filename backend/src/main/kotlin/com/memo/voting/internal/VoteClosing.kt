package com.memo.voting.internal

import com.memo.common.web.RefusedException
import com.memo.common.web.refuseIf
import com.memo.forum.QuorumOverride
import com.memo.forum.TieRule
import com.memo.meeting.DeclarationChanged
import com.memo.meeting.ItemElectorate
import com.memo.meeting.ItemVoters
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingItems
import com.memo.meeting.MeetingKind
import com.memo.meeting.QuorumSnapshots
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * How a vote ends (design §1.4):
 *  - the secretary closes an open vote: its ballots are counted under the rule copied at open, over the seats eligible now
 *    plus every seat that voted (design §1.2), and the result is set once and written into the decision; a tie the chair
 *    may decide waits for their casting vote ([CastingVotes]);
 *  - someone who had voted (or whose alternate voted for their seat) declares an interest in the item or its parent, or is
 *    ruled not to vote on it: the vote is cancelled in the declaring transaction and the secretaries are told (ADR-0076: the
 *    only safe answer for a secret ballot too); a circulation's vote that everyone left may vote on has now voted on
 *    closes then;
 *  - the meeting is cancelled, or ends with a vote still prepared: its active votes are cancelled with it.
 * Closing and these cancellations lock the vote row for update in [VoteLocks]' order (the item's submission, the meeting,
 * the votes), so a ballot in flight (which holds a share lock) commits before them and one after them reads the vote
 * closed, or its voter recused. Inside a tenant transaction.
 */
@Service
class VoteClosing(
    private val scenes: VoteScenes,
    private val store: VoteStore,
    private val ballots: BallotStore,
    private val voters: ItemVoters,
    private val items: MeetingItems,
    private val locks: VoteLocks,
    private val circular: CircularVotes,
    private val snapshots: QuorumSnapshots,
    private val results: VoteResults,
    private val secrets: SecretBallots,
    private val audit: VoteAudit,
    private val notifier: VoteNotifier,
    private val clock: Clock,
) {
    /**
     * Closes an open vote (409 `VOTE_NOT_OPEN` otherwise): its ballots are counted under the rule copied at open over the base
     * of design §1.2. A tie where the type gives the chair a casting vote, and the chair (or the vice-chair presiding) may
     * vote on the item, waits for it (AWAITING_CASTING_VOTE) with the item's quorum snapshot taken now; any other result is
     * set once and written into the decision ([VoteResults]). [input]'s override reason records a decision on an item not
     * quorate where the type allows it (to be ratified); without it such an item is refused (409 `NOT_QUORATE`) before anything
     * is counted, whatever the result would be, so a refused close never tells the officer how the vote stands (T5). The
     * item's submission and the meeting row are locked before the vote row ([VoteLocks]), as a cancelled meeting's are.
     */
    fun close(
        voteId: UUID,
        version: Long,
        input: CloseInput = CloseInput(),
    ): VoteRow {
        val seen = scenes.managed(voteId)
        locks.meeting(seen.vote.meetingId, listOf(seen.vote.itemId), seen.view.agenda)
        val vote = store.find(voteId, VoteLock.UPDATE) ?: throw VoteNotFoundException()
        val scene = seen.copy(vote = vote)
        // A circulation's vote closes by itself: when everyone who may vote has, or at its deadline (T7, threat T4).
        refuseIf(
            vote.kind == VoteKind.CIRCULATION,
            "CLOSES_BY_ITSELF",
        ) { "A circulation's vote closes when all have voted, or at its deadline." }
        VoteRules.next(vote.state, VoteAction.CLOSE)
        requireVersion(vote, version)
        val (reason, problem) = VoteRules.text("overrideReason", input.overrideReason, required = false)
        requireNoProblems(listOfNotNull(problem))
        val rule = checkNotNull(vote.rule) { "an open vote has its rule" }
        val cast = ballots.ofVote(voteId)
        val electorate = voters.of(vote)
        requireOverride(scene, electorate, reason)
        // A secret ballot is opened here and nowhere else; its sealed choices and key are cleared below, in this transaction.
        val (tally, passed) = VoteOutcomes.tally(rule, cast, secrets.counts(vote, cast), electorate)
        if (passed.tie && rule.tie == TieRule.CHAIR_CASTING && VoteOutcomes.presiding(electorate) != null) {
            VoteRules.next(vote.state, VoteAction.CLOSE_TIED)
            val snapshot = snapshots.take(vote.meetingId, vote.itemId, null, reason)
            secrets.destroy(vote, counted = true)
            requireUpdated(store.tie(voteId, version, tally, snapshot.id), voteId, version)
            audit.tied(vote, tally)
            return checkNotNull(store.find(voteId))
        }
        val result = VoteResult.of(passed.outcome, tally, actor(), now())
        secrets.destroy(vote, counted = true)
        return results.close(scene, result, cast, null, reason, input.returnMinutesToDraft)
    }

    /**
     * A declaration changed (in its transaction): when its declarant is now recused from the item or not voting on it, an
     * open vote on the item or on one of its sub-items in which they (or their alternate, for their seat) already voted is
     * cancelled, and the secretaries not recused from it are told. A circulation's other votes there close when everyone
     * who may still vote on them has (as after a ballot).
     *
     * The ballots are read only after the votes are locked for update, in [VoteLocks]' order (the items' submissions, the
     * meeting row, the open votes in id order): a ballot in flight holds its vote (a share lock, or for a circulation the
     * meeting row), so it commits first and is read here, and one after this transaction reads the declaration and is
     * refused. Without the locks each would miss the other: a recused member's ballot would stand.
     */
    @EventListener
    fun onDeclaration(event: DeclarationChanged) {
        if (!event.recused && !event.notVoting) return
        val agenda = items.agenda(event.meetingId)
        val under = listOf(event.itemId) + agenda.items.filter { it.parentId == event.itemId }.map { it.id }
        val meeting = locks.meeting(event.meetingId, under, agenda) ?: return
        val open = store.onItems(under, OPEN, locked = true).filter { it.meetingId == event.meetingId }
        val voted = ballots.ofVotes(open.map { it.id }).filter { it.userId == event.userId || it.forUserId == event.userId }
        val (cancelled, kept) = open.partition { vote -> voted.any { it.voteId == vote.id } }
        cancelled.forEach { vote ->
            val cancel = VoteCancel(CancelKind.VOTER_DECLARED, null, event.userId, actorOrNull(), now())
            secrets.destroy(vote, counted = false)
            requireUpdated(store.cancel(vote.id, vote.version, vote.state, cancel), vote.id, vote.version)
            audit.cancelled(vote, cancel)
            notifier.cancelledByDeclaration(vote)
        }
        if (meeting.kind == MeetingKind.CIRCULATION) kept.forEach { circular.afterBallot(it.id) }
    }

    /**
     * The meeting was cancelled, or ended (in its transaction): its prepared, open and waiting votes are cancelled with it.
     * A meeting ends only with no vote open or waiting (409 `VOTE_OPEN`), so at its end these are the votes still prepared
     * (the lead's decision on T4: "meeting ended"). The meeting's change holds its row (after its submissions' when it is
     * cancelled); its votes are locked here in id order, as [VoteLocks] says.
     */
    @EventListener
    fun onMeetingChanged(event: MeetingChanged) {
        val kind =
            when (event.change) {
                MeetingChange.CANCELLED -> CancelKind.MEETING_CANCELLED
                MeetingChange.ENDED -> CancelKind.MEETING_ENDED
                else -> return
            }
        store.ofMeetings(listOf(event.meetingId), ACTIVE, locked = true).forEach { vote ->
            val cancel = VoteCancel(kind, null, null, actorOrNull(), now())
            secrets.destroy(vote, counted = false)
            requireUpdated(store.cancel(vote.id, vote.version, vote.state, cancel), vote.id, vote.version)
            audit.cancelled(vote, cancel)
        }
    }

    /**
     * The item not quorate now: the close needs the override reason (409 `NOT_QUORATE`), where the type allows it (409
     * `OVERRIDE_NOT_ALLOWED`), checked before the count, in the order the snapshot taken with a result checks them.
     */
    private fun requireOverride(
        scene: VoteScene,
        electorate: ItemElectorate,
        reason: String?,
    ) {
        if (electorate.quorate) return
        if (reason == null) {
            throw RefusedException(
                "NOT_QUORATE",
                "The item is not quorate: ${electorate.present} of ${electorate.needed} needed. Give the reason to decide it anyway.",
                mapOf("needed" to electorate.needed, "present" to electorate.present),
            )
        }
        refuseIf(scene.policy.meetings.quorumOverride != QuorumOverride.WITH_REASON, "OVERRIDE_NOT_ALLOWED") {
            "This committee's type does not allow a decision without a quorum."
        }
    }

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    private companion object {
        val OPEN = listOf(VoteState.OPEN, VoteState.AWAITING_CASTING_VOTE)
        val ACTIVE = VoteState.entries.filter { it.active }
    }
}
