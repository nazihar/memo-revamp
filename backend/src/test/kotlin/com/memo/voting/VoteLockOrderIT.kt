package com.memo.voting

import com.memo.common.tenant.TenantDsl
import com.memo.forum.OutcomeKind
import com.memo.meeting.internal.DeclareInput
import com.memo.minutes.internal.DecisionInput
import com.memo.testsupport.Overlap
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.CancelKind
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Duration

/**
 * The lock order of a meeting's votes (review of PR #407: CR1, CR7, CR9; design "Lock order"), each race run both ways and
 * the same way every time ([Overlap]: the first transaction holds once its work is done, until the second waits for it):
 *  - a ballot in flight when its voter declares an interest: the declaration waits for it, reads it and cancels the vote;
 *    a declaration in flight when the declarant votes: the ballot waits, reads the recusal and is refused (404);
 *  - a decision recorded by hand while the item's vote opens: whichever holds the meeting row first goes ahead, the other
 *    is refused (409 `DECIDED`, or 409 `VOTE_OPEN`); never both;
 *  - a meeting ending while a vote is prepared or opened on it: the one after reads the other's (409 `WRONG_STATE`, or
 *    409 `VOTE_OPEN`).
 */
class VoteLockOrderIT : VotingFixture() {
    override fun label() = "vote-locks"

    @Autowired lateinit var tenantDsl: TenantDsl

    @Test
    fun `a ballot in flight when its voter declares an interest is read by the declaration, which cancels the vote`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.credit)
        val voter = others[1]
        val race =
            Overlap.run(
                { hold ->
                    signedIn(voter, Duration.ZERO) {
                        asUser(voter) { ballots.cast(vote.id, BallotChoice.FOR).also { hold.here(tenantDsl) } }
                    }
                },
                { declareOn(d.meeting, d.credit, voter) },
            )

        assertThat(race.first.isSuccess).describedAs(race.first.toString()).isTrue()
        assertThat(race.second.isSuccess).describedAs(race.second.toString()).isTrue()
        assertThat(race.waited).describedAs("the declaration waits for the ballot").isTrue()
        val cancelled = voteRow(vote.id)
        assertThat(cancelled.state to cancelled.cancel?.kind).isEqualTo(VoteState.CANCELLED to CancelKind.VOTER_DECLARED)
        assertThat(cancelled.cancel?.declarant).isEqualTo(voter.id.value)
    }

    @Test
    fun `a declaration in flight when the declarant votes holds the ballot back, which then reads the recusal`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.credit)
        val voter = others[1]
        val race =
            Overlap.run(
                { hold ->
                    asUser(voter) {
                        declarations.declare(d.meeting.id, d.credit, DeclareInput("A family member is a director of the borrower"))
                        hold.here(tenantDsl)
                    }
                },
                { answer { cast(voter, vote.id, BallotChoice.FOR) } },
            )

        assertThat(race.first.isSuccess).describedAs(race.first.toString()).isTrue()
        assertThat(race.waited).describedAs("the ballot waits for the declaration").isTrue()
        assertThat(race.second.getOrThrow()).isEqualTo("404")
        assertThat(ballotsOn(vote.id)).isEmpty()
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)
    }

    @Test
    fun `a decision recorded by hand first leaves the vote prepared, refused as DECIDED`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = prepared(d.meeting.id, d.credit)
        val race =
            Overlap.run(
                { hold -> asUser(secretary) { recorder.record(d.meeting.id, d.credit, byHand(), null).also { hold.here(tenantDsl) } } },
                { answer { asUser(secretary) { votes.open(vote.id, vote.version) } } },
            )

        assertThat(race.first.isSuccess).describedAs(race.first.toString()).isTrue()
        assertThat(race.waited).describedAs("the open waits for the meeting row").isTrue()
        assertThat(race.second.getOrThrow()).isEqualTo("409 DECIDED")
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.PREPARED)
        assertThat(decisionOn(d.credit)?.entry?.voteId).isNull()
    }

    @Test
    fun `a vote opened first leaves the decision by hand refused as VOTE_OPEN`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = prepared(d.meeting.id, d.credit)
        val race =
            Overlap.run(
                { hold -> asUser(secretary) { votes.open(vote.id, vote.version).also { hold.here(tenantDsl) } } },
                { answer { record(d, d.credit, byHand(), version = null) } },
            )

        assertThat(race.first.isSuccess).describedAs(race.first.toString()).isTrue()
        assertThat(race.waited).describedAs("the decision waits for the meeting row").isTrue()
        assertThat(race.second.getOrThrow()).isEqualTo("409 VOTE_OPEN")
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)
        assertThat(decisionOn(d.credit)).isNull()
    }

    @Test
    fun `a meeting ending first refuses the vote prepared meanwhile, and a vote opened first refuses the end`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val ending =
            Overlap.run(
                { hold ->
                    asUser(secretary) { lifecycle.end(d.meeting.id, meeting(d.meeting.id).version).also { hold.here(tenantDsl) } }
                },
                { answer { prepared(d.meeting.id, d.credit) } },
            )
        assertThat(ending.first.isSuccess).describedAs(ending.first.toString()).isTrue()
        assertThat(ending.waited).describedAs("the prepare waits for the meeting row").isTrue()
        assertThat(ending.second.getOrThrow()).isEqualTo("409 WRONG_STATE")
        assertThat(transactions.readInTenant(tenant.id) { voteStore.ofMeetings(listOf(d.meeting.id)) }).isEmpty()

        val other = deciding().also { arrive(it.meeting, voting) }
        val vote = prepared(other.meeting.id, other.credit)
        val opening =
            Overlap.run(
                { hold -> asUser(secretary) { votes.open(vote.id, vote.version).also { hold.here(tenantDsl) } } },
                { answer { asUser(secretary) { lifecycle.end(other.meeting.id, meeting(other.meeting.id).version) } } },
            )
        assertThat(opening.first.isSuccess).describedAs(opening.first.toString()).isTrue()
        assertThat(opening.waited).describedAs("the end waits for the meeting row").isTrue()
        assertThat(opening.second.getOrThrow()).isEqualTo("409 VOTE_OPEN")
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)
    }

    private fun byHand() = DecisionInput(OutcomeKind.APPROVED, text = "Resolved by a show of hands")
}
