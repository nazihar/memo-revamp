package com.memo.voting

import com.memo.forum.ForumRole
import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.forum.PassRule
import com.memo.forum.QuorumOverride
import com.memo.forum.TieRule
import com.memo.identity.UserAccount
import com.memo.minutes.CastingVote
import com.memo.minutes.internal.VoteMode
import com.memo.testsupport.Audit
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.CloseInput
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.NotCarried
import com.memo.voting.internal.VoteRow
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID

/**
 * The chair's casting vote (Phase 5 E05 T4; ADR-0076, L3; model articles art 13; test plan T4 `CastingVoteIT`), the
 * committee's type saying `tie: CHAIR_CASTING`, on the BRC meeting in progress with the director recused from the credit
 * proposal:
 *  - closed at 3–3 the vote waits for the casting vote (AWAITING_CASTING_VOTE), its tally and quorum snapshot kept and no
 *    decision written; the chair, and only the chair, is asked for it;
 *  - only the chair gives it (403 `NOT_CHAIR`), with a fresh second factor, FOR or AGAINST (422), at the vote's version
 *    (412); FOR carries the motion and writes the decision with the casting vote beside the counts, which it does not change;
 *  - AGAINST leaves it not carried, writing a rejection only when the motion says REJECT; the officer may cancel instead;
 *  - a chair recused from the item has no casting vote (no vice-chair here): the tie closes not carried at once.
 */
class CastingVoteIT : VotingFixture() {
    override fun label() = "casting-vote"

    // The type also allows the quorum override: with the chair recused, the item is not quorate here. Abstentions count in
    // the base, so equal votes with many abstaining fall more than one vote short (no tie: review of PR #407, CR2).
    @BeforeEach
    fun chairCasts() =
        publishType {
            it.copy(
                voting = it.voting.copy(meeting = PassRule(abstentionsInBase = true, tie = TieRule.CHAIR_CASTING)),
                meetings = it.meetings.copy(quorumOverride = QuorumOverride.WITH_REASON),
            )
        }

    /** chair, director2, others: FOR, AGAINST, FOR, AGAINST, FOR, AGAINST. */
    private val threeThree = List(6) { if (it % 2 == 0) BallotChoice.FOR else BallotChoice.AGAINST }

    private fun tied(notCarried: NotCarried = NotCarried.NO_DECISION): Pair<Deciding, VoteRow> {
        val d =
            deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }
                .also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.credit, MotionInput(MOTION, OutcomeKind.APPROVED, notCarried = notCarried))
        castAll(vote.id, voting - director, threeThree)
        return d to closeVote(vote.id)
    }

    private fun casting(
        by: UserAccount,
        voteId: UUID,
        choice: BallotChoice,
        version: Long = voteRow(voteId).version,
        proven: Duration? = Duration.ZERO,
    ): String = answer { signedIn(by, proven) { asUser(by) { castingVotes.cast(voteId, version, choice) } } }

    @Test
    fun `a tie waits for the chair, whose casting vote for the motion carries it`() {
        val (d, waiting) = tied()
        assertThat(waiting.state).isEqualTo(VoteState.AWAITING_CASTING_VOTE)
        assertThat(waiting.tally?.let { listOf(it.votesFor, it.votesAgainst, it.votesAbstain) }).containsExactly(3, 3, 0)
        assertThat(waiting.tally?.tie).isTrue()
        assertThat(waiting.snapshotId).isNotNull()
        assertThat(waiting.result to waiting.decisionId).isEqualTo(null to null)
        assertThat(decisionOn(d.credit)).isNull()
        Audit.assertAudited(tenant.id, "vote.awaiting_casting_vote", waiting.id.toString(), secretary.id.value.toString())
        val asChair = voteAs(chair, waiting.id)
        assertThat(asChair.me.casting).isTrue()
        assertThat(asChair.tie?.chairId to asChair.tie?.chairRole).isEqualTo(chair.id.value to ForumRole.CHAIR)
        assertThat(asChair.tie?.let { it.votesFor to it.votesAgainst }).isEqualTo(3 to 3)
        assertThat(voteAs(others[0], waiting.id).me.casting).isFalse()
        // No more ballots, and the secretary cannot close it again.
        assertThat(answer { cast(others[0], waiting.id, BallotChoice.FOR) }).isEqualTo("409 VOTE_NOT_OPEN")
        assertThat(answer { closeVote(waiting.id) }).isEqualTo("409 VOTE_NOT_OPEN")

        assertThat(casting(others[0], waiting.id, BallotChoice.FOR)).isEqualTo("403 NOT_CHAIR")
        assertThat(casting(secretary, waiting.id, BallotChoice.FOR)).isEqualTo("403 NOT_CHAIR")
        assertThat(casting(director, waiting.id, BallotChoice.FOR)).isEqualTo("404")
        assertThat(casting(chair, waiting.id, BallotChoice.FOR, proven = null)).isEqualTo("step-up")
        assertThat(casting(chair, waiting.id, BallotChoice.FOR, proven = Duration.ofMinutes(31))).isEqualTo("step-up")
        assertThat(casting(chair, waiting.id, BallotChoice.ABSTAIN)).isEqualTo("422 choice:FORMAT")
        assertThat(casting(chair, waiting.id, BallotChoice.FOR, version = waiting.version + 1)).isEqualTo("412")
        assertThat(casting(chair, waiting.id, BallotChoice.FOR)).isEqualTo("ok")

        val closed = voteRow(waiting.id)
        assertThat(closed.state).isEqualTo(VoteState.CLOSED)
        assertThat(closed.result?.outcome to closed.result?.casting).isEqualTo(PassOutcome.CARRIED to BallotChoice.FOR)
        assertThat(closed.snapshotId).isEqualTo(waiting.snapshotId)
        val entry = checkNotNull(decisionOn(d.credit)).entry
        assertThat(entry.outcomeKind to entry.voteMode).isEqualTo(OutcomeKind.APPROVED to VoteMode.ELECTRONIC)
        assertThat(entry.casting).isEqualTo(CastingVote.FOR)
        // The casting vote stands beside the counts, never in them.
        assertThat(listOf(entry.votesFor, entry.votesAgainst, entry.votesAbstain)).containsExactly(3, 3, 0)
        assertThat(entry.dissent.map { it.userId })
            .containsExactlyInAnyOrder(director2.id.value, others[1].id.value, others[3].id.value)
        assertThat(entry.snapshotId).isEqualTo(waiting.snapshotId)
        assertThat(voteAs(others[0], waiting.id).result?.casting).isEqualTo(BallotChoice.FOR)
        Audit.assertAudited(tenant.id, "vote.casting_cast", waiting.id.toString(), chair.id.value.toString())
        Audit.assertAudited(tenant.id, "vote.closed", waiting.id.toString(), chair.id.value.toString())
        assertThat(casting(chair, waiting.id, BallotChoice.AGAINST)).isEqualTo("409 WRONG_STATE")
    }

    @Test
    fun `a casting vote against leaves the motion not carried, rejected only when the motion says so`() {
        val (d, waiting) = tied(NotCarried.REJECT)
        assertThat(casting(chair, waiting.id, BallotChoice.AGAINST)).isEqualTo("ok")
        assertThat(voteRow(waiting.id).result?.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        val entry = checkNotNull(decisionOn(d.credit)).entry
        assertThat(entry.outcomeKind to entry.casting).isEqualTo(OutcomeKind.REJECTED to CastingVote.AGAINST)

        val (other, undecided) = tied()
        assertThat(casting(chair, undecided.id, BallotChoice.AGAINST)).isEqualTo("ok")
        assertThat(voteRow(undecided.id).let { it.state to it.decisionId }).isEqualTo(VoteState.CLOSED to null)
        assertThat(decisionOn(other.credit)).isNull()
    }

    @Test
    fun `the officer may cancel a vote waiting for the casting vote`() {
        val (d, waiting) = tied()
        val cancelled = asUser(secretary) { votes.cancel(waiting.id, waiting.version, "The chair had to leave") }
        assertThat(cancelled.state).isEqualTo(VoteState.CANCELLED)
        assertThat(casting(chair, waiting.id, BallotChoice.FOR)).isEqualTo("409 WRONG_STATE")
        assertThat(opened(d.meeting.id, d.credit).state).isEqualTo(VoteState.OPEN)
    }

    @Test
    fun `a chair recused from the item has no casting vote and the tie is not carried`() {
        val d =
            deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), chair) }
                .also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.credit, MotionInput(MOTION, OutcomeKind.APPROVED, notCarried = NotCarried.REJECT))
        castAll(vote.id, voting - chair, threeThree)
        val closed = closeVote(vote.id, CloseInput(overrideReason = "The facility lapses tomorrow"))
        assertThat(closed.state to closed.result?.outcome).isEqualTo(VoteState.CLOSED to PassOutcome.NOT_CARRIED)
        assertThat(closed.result?.tie).isTrue()
        assertThat(checkNotNull(decisionOn(d.credit)).entry.let { it.outcomeKind to it.casting }).isEqualTo(OutcomeKind.REJECTED to null)
    }

    @Test
    fun `equal votes one casting vote could not carry close not carried at once, without asking the chair`() {
        val d =
            deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }
                .also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.credit)
        // 1-1 with four abstaining: six in the base, four needed; the chair's vote would make two.
        val choices = listOf(BallotChoice.FOR, BallotChoice.AGAINST) + List(4) { BallotChoice.ABSTAIN }
        castAll(vote.id, voting - director, choices)
        val closed = closeVote(vote.id)
        assertThat(closed.state to closed.result?.outcome).isEqualTo(VoteState.CLOSED to PassOutcome.NOT_CARRIED)
        assertThat(closed.result?.let { listOf(it.base, it.needed) }).containsExactly(6, 4)
        assertThat(closed.result?.tie).isFalse()
        assertThat(voteAs(chair, vote.id).me.casting).isFalse()
    }
}
