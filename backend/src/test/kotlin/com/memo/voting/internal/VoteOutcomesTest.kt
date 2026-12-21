package com.memo.voting.internal

import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.meeting.QuorumSnapshot
import com.memo.minutes.CastingVote
import io.mockk.mockk
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** From a vote's result to its decision (design §2; ADR-0065 amended; test plan T4, the result→decision mapping). */
class VoteOutcomesTest {
    private val at = Instant.parse("2026-12-20T10:00:00Z")
    private val snapshot = mockk<QuorumSnapshot>()
    private val people = List(6) { UUID.randomUUID() }

    private fun motion(
        outcome: OutcomeKind = OutcomeKind.APPROVED_WITH_CONDITIONS,
        notCarried: NotCarried = NotCarried.NO_DECISION,
        secret: Boolean = false,
    ) = Motion("That the facility be approved.", outcome, listOf("A first charge"), LocalDate.of(2027, 12, 31), notCarried, secret)

    private fun vote(motion: Motion) =
        VoteRow(
            UUID.randomUUID(),
            VoteKind.MEETING,
            VoteForm.MOTION,
            UUID.randomUUID(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            VoteState.OPEN,
            motion,
            null,
            null,
            null,
            people[0],
            at,
            people[0],
            at,
            null,
            1,
        )

    private fun ballot(
        who: UUID,
        choice: BallotChoice,
    ) = BallotRow(UUID.randomUUID(), UUID.randomUUID(), who, null, choice, at, BallotHow.IN_APP, null, null, at)

    private val ballots =
        listOf(BallotChoice.FOR, BallotChoice.AGAINST, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.ABSTAIN)
            .mapIndexed { i, choice -> ballot(people[i], choice) }

    private fun result(
        outcome: PassOutcome,
        casting: BallotChoice? = null,
    ) = VoteResult.of(outcome, VoteTally(4, 1, 1, 5, 3, false, people), people[0], at, casting)

    @Test
    fun `a carried motion decides its outcome, a rejecting one REJECTED, and NO_DECISION nothing`() {
        assertThat(VoteOutcomes.decides(motion(), PassOutcome.CARRIED)).isEqualTo(OutcomeKind.APPROVED_WITH_CONDITIONS)
        assertThat(VoteOutcomes.decides(motion(OutcomeKind.NOTED), PassOutcome.CARRIED)).isEqualTo(OutcomeKind.NOTED)
        assertThat(VoteOutcomes.decides(motion(notCarried = NotCarried.REJECT), PassOutcome.NOT_CARRIED)).isEqualTo(OutcomeKind.REJECTED)
        assertThat(VoteOutcomes.decides(motion(notCarried = NotCarried.REJECT), PassOutcome.CARRIED))
            .isEqualTo(OutcomeKind.APPROVED_WITH_CONDITIONS)
        assertThat(VoteOutcomes.decides(motion(), PassOutcome.NOT_CARRIED)).isNull()
        // A meeting's vote never has NO_QUORUM; were it given, nothing is decided.
        assertThat(VoteOutcomes.decides(motion(notCarried = NotCarried.REJECT), PassOutcome.NO_QUORUM)).isNull()
    }

    @Test
    fun `an open ballot names those against and abstaining, with the motion's conditions when carried`() {
        val vote = vote(motion())
        val decision =
            VoteOutcomes.decision(
                vote,
                OutcomeKind.APPROVED_WITH_CONDITIONS,
                result(PassOutcome.CARRIED),
                ballots,
                snapshot,
                false,
            )
        assertThat(decision.voteId to decision.itemId).isEqualTo(vote.id to vote.itemId)
        assertThat(listOf(decision.votesFor, decision.votesAgainst, decision.votesAbstain)).containsExactly(4, 1, 1)
        assertThat(decision.against).containsExactly(people[1])
        assertThat(decision.abstaining).containsExactly(people[5])
        assertThat(decision.voters).containsExactlyInAnyOrderElementsOf(people)
        assertThat(decision.conditions to decision.validUntil).isEqualTo(listOf("A first charge") to LocalDate.of(2027, 12, 31))
        assertThat(decision.text).isEqualTo("That the facility be approved.")
        assertThat(decision.secret to decision.casting).isEqualTo(false to null)
        assertThat(decision.snapshot).isSameAs(snapshot)
    }

    @Test
    fun `a rejection carries no conditions, a secret ballot names nobody, and the casting vote is kept`() {
        val rejected =
            VoteOutcomes.decision(
                vote(motion(notCarried = NotCarried.REJECT)),
                OutcomeKind.REJECTED,
                result(PassOutcome.NOT_CARRIED, BallotChoice.AGAINST),
                ballots,
                snapshot,
                true,
            )
        assertThat(rejected.outcome).isEqualTo(OutcomeKind.REJECTED)
        assertThat(rejected.conditions to rejected.validUntil).isEqualTo(emptyList<String>() to null)
        assertThat(rejected.casting).isEqualTo(CastingVote.AGAINST)
        assertThat(rejected.returnMinutesToDraft).isTrue()

        val secret =
            VoteOutcomes.decision(vote(motion(secret = true)), OutcomeKind.APPROVED, result(PassOutcome.CARRIED), ballots, snapshot, false)
        assertThat(secret.against + secret.abstaining).isEmpty()
        assertThat(secret.secret).isTrue()
        // The voters still took part: none of them is listed as taking no part.
        assertThat(secret.voters).containsExactlyInAnyOrderElementsOf(people)
    }
}
