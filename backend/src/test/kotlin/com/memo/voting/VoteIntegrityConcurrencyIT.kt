package com.memo.voting

import com.memo.forum.PassOutcome
import com.memo.meeting.internal.rsvp.RsvpAnswer
import com.memo.meeting.internal.rsvp.RsvpInput
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * One ballot per seat under concurrency (Phase 5 E05 T3; threat T1; test plan T3 `VoteIntegrityConcurrencyIT`), through the
 * ballot endpoint as clients call it, every call released at once:
 *  - 50 casts by the seven members with their own keys store exactly seven ballots; every other answer is 409
 *    `ALREADY_VOTED`;
 *  - a double submit (the same key twice at once) stores one ballot and answers both with it;
 *  - an absent member's alternate casting while the member arrives and casts stores one ballot for the seat;
 *  - a close racing the casts counts exactly the ballots that committed, and every other cast answers 409.
 */
class VoteIntegrityConcurrencyIT : VotingFixture() {
    override fun label() = "voterace"

    @Test
    fun `fifty parallel casts store one ballot per seat`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.appetite)
        val answers = race((0 until CASTS).map { i -> { castApi(voting[i % voting.size], vote.id, BallotChoice.FOR, key()) } })

        assertThat(answers.count { it == "ok" }).isEqualTo(voting.size)
        assertThat(answers.filter { it != "ok" }.toSet()).containsExactly("409 ALREADY_VOTED")
        val stored = ballotsOn(vote.id)
        assertThat(stored.map { it.userId }).containsExactlyInAnyOrderElementsOf(voting.map { it.id.value })
        assertThat(stored.map { it.seatMemberId }.toSet()).hasSize(voting.size)
    }

    @Test
    fun `a double submit stores one ballot and answers both with it`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.appetite)
        val key = key()
        val answers = race(List(2) { { castApi(others[0], vote.id, BallotChoice.AGAINST, key) } })

        assertThat(answers).containsExactly("ok", "ok")
        assertThat(ballotsOn(vote.id).map { it.userId to it.choice }).containsExactly(others[0].id.value to BallotChoice.AGAINST)
    }

    @Test
    fun `an alternate casting while the member arrives and casts stores one ballot for the seat`() {
        val d = deciding { m, _ -> answer(director, m, RsvpInput(RsvpAnswer.APOLOGIES, alternateAttends = true)) }
        arrive(d.meeting, voting - director + alternate)
        val vote = opened(d.meeting.id, d.appetite)
        val answers =
            race(
                listOf(
                    { castApi(alternate, vote.id, BallotChoice.FOR, key()) },
                    {
                        arrive(d.meeting, listOf(director))
                        castApi(director, vote.id, BallotChoice.AGAINST, key())
                    },
                ),
            )

        assertThat(answers.count { it == "ok" }).describedAs(answers.toString()).isEqualTo(1)
        assertThat(answers.filter { it != "ok" }.single()).isIn("409 ALREADY_VOTED", "403 NOT_ELIGIBLE SEAT_TAKEN")
        val seat = ballotsOn(vote.id).single()
        assertThat(seat.forUserId ?: seat.userId).isEqualTo(director.id.value)
    }

    @Test
    fun `a close racing the casts counts exactly the ballots that committed`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.appetite)
        val casts = (0 until RACING).map { i -> { castApi(voting[i % voting.size], vote.id, BallotChoice.FOR, key()) } }
        val close = { asUser(secretary) { closing.close(vote.id, vote.version) } }
        val answers = race(casts + close)

        assertThat(answers.last()).isEqualTo("ok")
        val closed = voteRow(vote.id)
        assertThat(closed.state).isEqualTo(VoteState.CLOSED)
        val stored = ballotsOn(vote.id)
        val result = checkNotNull(closed.result)
        assertThat(result.votesFor).isEqualTo(stored.size)
        assertThat(answers.dropLast(1).count { it == "ok" }).isEqualTo(stored.size)
        assertThat(answers.dropLast(1).filter { it != "ok" }.toSet()).isSubsetOf("409 ALREADY_VOTED", "409 VOTE_NOT_OPEN")
        assertThat(result.outcome).isEqualTo(if (stored.isEmpty()) PassOutcome.NOT_CARRIED else PassOutcome.CARRIED)
        // Nothing is cast after the close.
        assertThat(stored.all { it.castAt <= result.closedAt }).isTrue()
    }

    /** Runs [calls] at once, each answer as [answer] names it, in their order. */
    private fun race(calls: List<() -> Any>): List<String> {
        val pool = Executors.newFixedThreadPool(calls.size)
        val ready = CountDownLatch(calls.size)
        val start = CountDownLatch(1)
        try {
            val futures =
                calls.map { call ->
                    pool.submit(
                        Callable {
                            ready.countDown()
                            start.await()
                            answer(call)
                        },
                    )
                }
            ready.await(1, TimeUnit.MINUTES)
            start.countDown()
            return futures.map { it.get(2, TimeUnit.MINUTES) }
        } finally {
            pool.shutdownNow()
        }
    }

    private fun key() = UUID.randomUUID().toString()

    private companion object {
        const val CASTS = 50
        const val RACING = 10
    }
}
