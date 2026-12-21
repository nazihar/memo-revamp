package com.memo.voting

import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.minutes.internal.DecisionInput
import com.memo.minutes.internal.Dissent
import com.memo.minutes.internal.VoteMode
import com.memo.testsupport.Audit
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.BallotHow
import com.memo.voting.internal.CancelKind
import com.memo.voting.internal.CloseInput
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.NotCarried
import com.memo.voting.internal.OnBehalfInput
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Duration

/**
 * A closed vote writes the item's decision (Phase 5 E05 T4; ADR-0065 amended for ADR-0076; test plan T4 `VoteDecisionIT`)
 * on the BRC meeting in progress, the director recused from the credit proposal:
 *  - an open ballot closed 4–1–1 on "approve with conditions" writes APPROVED_WITH_CONDITIONS, ELECTRONIC, with the counts,
 *    director2 named dissenting, the abstainer named, the director taking no part, and the quorum snapshot the vote
 *    keeps; the committee is told the result, the recused director not;
 *  - a correction changing the result is refused (409 `VOTE_RESULT`) and one adding a reason for the dissent is kept; a
 *    decision by hand never claims to be electronic (422 `VOTE_MODE`);
 *  - not carried, a motion saying REJECT writes REJECTED and one saying NO_DECISION writes nothing, so another vote follows;
 *  - an item not quorate closes only with the officer's override reason, and its decision is to be ratified;
 *  - the meeting does not end while a vote is open (409 `VOTE_OPEN`, the lead's decision on T3);
 *  - a vote still prepared when the meeting ends is cancelled with it, "meeting ended" (the lead's decision on T4);
 *  - a ballot the secretary records for a member tells that member at once.
 */
class VoteDecisionIT : VotingFixture() {
    override fun label() = "vote-decision"

    private fun recusedDirector() =
        deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }
            .also { arrive(it.meeting, voting) }

    private val withConditions =
        MotionInput(MOTION, OutcomeKind.APPROVED_WITH_CONDITIONS, conditions = listOf("A first charge over the plant"))

    /** chair, director2, others: FOR, AGAINST, FOR, FOR, FOR, ABSTAIN. */
    private val fourOneOne =
        listOf(BallotChoice.FOR, BallotChoice.AGAINST, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.ABSTAIN)

    @Test
    fun `an open ballot closed four to one with one abstention writes the decision with its names`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, withConditions)
        castAll(vote.id, voting - director, fourOneOne)

        val closed = closeVote(vote.id)
        assertThat(closed.state).isEqualTo(VoteState.CLOSED)
        val decision = checkNotNull(decisionOn(d.credit))
        val entry = decision.entry
        assertThat(closed.decisionId).isEqualTo(decision.decision.id)
        assertThat(entry.outcomeKind).isEqualTo(OutcomeKind.APPROVED_WITH_CONDITIONS)
        assertThat(entry.text to entry.conditions).isEqualTo(MOTION to listOf("A first charge over the plant"))
        assertThat(entry.voteMode to entry.voteId).isEqualTo(VoteMode.ELECTRONIC to vote.id)
        assertThat(listOf(entry.votesFor, entry.votesAgainst, entry.votesAbstain)).containsExactly(4, 1, 1)
        assertThat(entry.dissent.map { it.userId }).containsExactly(director2.id.value)
        assertThat(entry.abstentions).containsExactly(others[3].id.value)
        assertThat(entry.tookNoPart).containsExactly(director.id.value)
        assertThat(entry.snapshotId).isEqualTo(closed.snapshotId)
        assertThat(entry.ratificationRequired to entry.secretBallot).isEqualTo(false to false)
        assertThat(entry.casting).isNull()
        assertThat(voteAs(others[0], vote.id).result?.decisionId).isEqualTo(decision.decision.id)

        val recorded =
            Audit.entries(tenant.id).single { it.action == "minutes.decision.recorded" && it.objectId == d.meeting.id.toString() }
        assertThat(recorded.canonical).contains("VOTE", vote.id.toString(), decision.decision.id.toString())
        // The committee is told the result; the recused director and the secretary who closed it are not.
        assertThat(notified(others[0], "VOTE_RESULT")).isEqualTo(1)
        assertThat(notified(chair, "VOTE_RESULT")).isEqualTo(1)
        assertThat(notified(director, "VOTE_RESULT")).isZero()
        assertThat(notified(secretary, "VOTE_RESULT")).isZero()
        // The item is decided: no other vote, no decision by hand as if it were new.
        assertThat(answer { prepared(d.meeting.id, d.credit) }).isEqualTo("409 DECIDED")
    }

    @Test
    fun `a correction keeps the result and may add a reason for the dissent`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, withConditions)
        castAll(vote.id, voting - director, fourOneOne)
        closeVote(vote.id)
        val same =
            DecisionInput(
                OutcomeKind.APPROVED_WITH_CONDITIONS,
                text = MOTION,
                conditions = listOf("A first charge over the plant"),
                voteMode = VoteMode.ELECTRONIC,
                votesFor = 4,
                votesAgainst = 1,
                votesAbstain = 1,
                dissent = listOf(Dissent(director2.id.value)),
                abstentions = listOf(others[3].id.value),
                reason = "Adds the dissent's reason",
            )
        val changes =
            listOf(
                same.copy(outcome = OutcomeKind.APPROVED, conditions = emptyList()),
                same.copy(votesFor = 5),
                same.copy(voteMode = VoteMode.VOTE),
                same.copy(dissent = emptyList()),
                same.copy(abstentions = emptyList()),
                same.copy(recheckQuorum = true),
            )
        changes.forEach { assertThat(refused { record(d, d.credit, it) }).describedAs(it.toString()).isEqualTo("VOTE_RESULT") }

        val corrected = record(d, d.credit, same.copy(dissent = listOf(Dissent(director2.id.value, "The sector's outlook is weak"))))
        assertThat(corrected.entry.seq).isEqualTo(2)
        assertThat(
            corrected.entry.dissent
                .single()
                .reason,
        ).isEqualTo("The sector's outlook is weak")
        assertThat(corrected.entry.voteId to corrected.entry.voteMode).isEqualTo(vote.id to VoteMode.ELECTRONIC)
        assertThat(corrected.entry.tookNoPart).containsExactly(director.id.value)
        // A decision by hand never claims to be an electronic vote's.
        val byHand =
            DecisionInput(
                OutcomeKind.APPROVED,
                text = "Resolved",
                voteMode = VoteMode.ELECTRONIC,
                votesFor = 6,
                votesAgainst = 0,
                votesAbstain = 0,
            )
        assertThat(rejected { record(d, d.appetite, byHand) }).containsExactly("VOTE_MODE")
    }

    @Test
    fun `not carried, REJECT writes the rejection and NO_DECISION writes nothing`() {
        val d = recusedDirector()
        val against =
            listOf(
                BallotChoice.FOR,
                BallotChoice.AGAINST,
                BallotChoice.AGAINST,
                BallotChoice.AGAINST,
                BallotChoice.FOR,
                BallotChoice.ABSTAIN,
            )
        val rejecting = opened(d.meeting.id, d.credit, MotionInput(MOTION, OutcomeKind.APPROVED, notCarried = NotCarried.REJECT))
        castAll(rejecting.id, voting - director, against)
        val rejection = closeVote(rejecting.id)
        assertThat(rejection.result?.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        val entry = checkNotNull(decisionOn(d.credit)).entry
        assertThat(entry.outcomeKind to entry.text).isEqualTo(OutcomeKind.REJECTED to MOTION)
        assertThat(listOf(entry.votesFor, entry.votesAgainst, entry.votesAbstain)).containsExactly(2, 3, 1)
        assertThat(entry.dissent.map { it.userId }).containsExactlyInAnyOrder(director2.id.value, others[0].id.value, others[1].id.value)

        val undecided = opened(d.meeting.id, d.appetite, MotionInput("That the appetite be raised.", OutcomeKind.APPROVED))
        castAll(undecided.id, voting, listOf(BallotChoice.AGAINST, BallotChoice.FOR) + against.drop(1))
        val nothing = closeVote(undecided.id)
        assertThat(nothing.state to nothing.result?.outcome).isEqualTo(VoteState.CLOSED to PassOutcome.NOT_CARRIED)
        assertThat(nothing.decisionId to nothing.snapshotId).isEqualTo(null to null)
        assertThat(decisionOn(d.appetite)).isNull()
        // Another motion on the item.
        assertThat(opened(d.meeting.id, d.appetite).state).isEqualTo(VoteState.OPEN)
    }

    @Test
    fun `an item not quorate closes only with the override reason and its decision is to be ratified`() {
        allowOverrides()
        val d = deciding()
        arrive(d.meeting, listOf(chair, director2, others[0]))
        val vote = opened(d.meeting.id, d.appetite)
        castAll(vote.id, listOf(chair, director2, others[0]), List(3) { BallotChoice.FOR })
        assertThat(answer { closeVote(vote.id) }).isEqualTo("409 NOT_QUORATE")
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)

        val closed = closeVote(vote.id, CloseInput(overrideReason = "The facility lapses tomorrow"))
        val entry = checkNotNull(decisionOn(d.appetite)).entry
        assertThat(entry.ratificationRequired).isTrue()
        assertThat(entry.snapshotId).isEqualTo(closed.snapshotId)
        assertThat(asUser(secretary) { minutesAccess.toBeRatified(brc) }.map { it.decisionId }).contains(closed.decisionId)
    }

    @Test
    fun `the meeting does not end while a vote is open`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit)
        val end = { asUser(secretary) { meeting(d.meeting.id).let { lifecycle.end(it.id, it.version) } } }
        assertThat(answer(end)).isEqualTo("409 VOTE_OPEN")
        asUser(secretary) { votes.cancel(vote.id, vote.version, "Taken at the next meeting") }
        assertThat(answer(end)).isEqualTo("ok")
    }

    @Test
    fun `a vote still prepared when the meeting ends is cancelled with it`() {
        val d = recusedDirector()
        val vote = prepared(d.meeting.id, d.appetite)
        asUser(secretary) { meeting(d.meeting.id).let { lifecycle.end(it.id, it.version) } }
        val ended = voteRow(vote.id)
        assertThat(ended.state to ended.cancel?.kind).isEqualTo(VoteState.CANCELLED to CancelKind.MEETING_ENDED)
        assertThat(ended.cancel?.by).isEqualTo(secretary.id.value)
        assertThat(voteAs(others[0], vote.id).cancelled?.kind).isEqualTo(CancelKind.MEETING_ENDED)
        val cancelled = Audit.entries(tenant.id).single { it.action == "vote.cancelled" && it.objectId == vote.id.toString() }
        assertThat(cancelled.canonical).contains("\"kind\":\"MEETING_ENDED\"", "\"from\":\"PREPARED\"")
        assertThat(cancelled.actorId).isEqualTo(secretary.id.value.toString())
    }

    @Test
    fun `a ballot the secretary records for a member tells that member at once`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit)
        val input = OnBehalfInput(others[3].id.value, BallotChoice.FOR, BallotHow.PHONE, "Called in")
        signedIn(secretary, Duration.ZERO) { asUser(secretary) { ballots.onBehalf(vote.id, input) } }
        assertThat(notified(others[3], "BALLOT_RECORDED_FOR_YOU")).isEqualTo(1)
        assertThat(notified(others[2], "BALLOT_RECORDED_FOR_YOU")).isZero()
        // Their own ballot in the app tells nobody.
        cast(others[2], vote.id, BallotChoice.FOR)
        assertThat(notified(others[2], "BALLOT_RECORDED_FOR_YOU")).isZero()
    }
}
