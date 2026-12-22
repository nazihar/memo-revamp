package com.memo.voting

import com.memo.forum.OutcomeKind
import com.memo.forum.PassBase
import com.memo.forum.PassOutcome
import com.memo.meeting.DeclarationIntent
import com.memo.meeting.RulingOutcome
import com.memo.meeting.internal.DeclarationRulings
import com.memo.meeting.internal.DeclareInput
import com.memo.meeting.internal.RulingInput
import com.memo.meeting.internal.rsvp.RsvpAnswer
import com.memo.meeting.internal.rsvp.RsvpInput
import com.memo.minutes.internal.DecisionInput
import com.memo.notification.NotificationsChanged
import com.memo.testsupport.Audit
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.BallotHow
import com.memo.voting.internal.CancelKind
import com.memo.voting.internal.Ineligible
import com.memo.voting.internal.OnBehalfInput
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.event.ApplicationEvents
import org.springframework.test.context.event.RecordApplicationEvents
import java.time.Duration
import java.util.UUID

/**
 * Votes in the meeting with open ballots (Phase 5 E05 T3; ADR-0076; test plan T3 `VotesIT`) on the BRC meeting in progress,
 * the director recused from the credit proposal:
 *  - six members may vote; the recused director learns nothing of the vote (404 on reading it, casting, and in the list);
 *  - a member ruled to stay without a vote reads the vote and is refused a ballot (403 `NOT_ELIGIBLE` NOT_VOTING);
 *  - a ballot needs a second factor proven within the approval window; a repeat with the same key replays; a ballot is
 *    final once cast (409 `ALREADY_VOTED`, a new key or the seat's other person);
 *  - the alternate of an absent member votes for the seat once, and the member arriving afterwards does not vote again;
 *  - closing at 4–1–1 carries the motion over a base of 5, needing 3, audited without any ballot's choice;
 *  - a voter who then declares an interest cancels the vote and the secretaries are told; a member who had not voted
 *    declaring leaves it open; the meeting cancelled cancels its prepared votes;
 *  - a manual decision on the item, or removing it from the agenda, answers 409 `VOTE_OPEN` while the vote is open.
 */
@RecordApplicationEvents
class VotesIT : VotingFixture() {
    @Autowired lateinit var rulings: DeclarationRulings

    @Autowired lateinit var events: ApplicationEvents

    /** The users told "your votes waiting changed" (review S5: `user.notifications`, no notification row). */
    private fun hinted() = events.stream(NotificationsChanged::class.java).map { it.userId }.toList()

    override fun label() = "votes"

    /** The meeting in progress, the director recused from the credit proposal, the seven members and secretary present. */
    private fun recusedDirector() =
        deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }
            .also { arrive(it.meeting, voting) }

    @Test
    fun `six members may vote and the recused director learns nothing of the vote`() {
        val d = recusedDirector()
        events.clear()
        val vote = opened(d.meeting.id, d.credit)
        // Opening tells the six who may vote that their "Votes waiting" changed; never the recused director.
        assertThat(hinted().toSet()).isEqualTo((voting - director).map { it.id.value }.toSet())

        val asSecretary = voteAs(secretary, vote.id)
        assertThat(asSecretary.state).isEqualTo(VoteState.OPEN)
        assertThat(asSecretary.rule?.base).isEqualTo(PassBase.VOTES_CAST)
        assertThat(asSecretary.progress?.voted to asSecretary.progress?.of).isEqualTo(0 to 6)
        assertThat(asSecretary.progress?.voters?.map { it.userId })
            .containsExactlyInAnyOrderElementsOf((voting - director).map { it.id.value })
        assertThat(asSecretary.progress?.excluded?.map { it.userId to it.reason })
            .containsExactly(director.id.value to Ineligible.RECUSED)
        (voting - director).forEach { assertThat(voteAs(it, vote.id).me.eligible).describedAs(it.email).isTrue() }
        // A member sees the count, never the names of the others nor anyone's choice.
        val asMember = voteAs(others[0], vote.id)
        assertThat(asMember.progress?.voters).isNull()
        assertThat(asMember.progress?.excluded).isNull()
        assertThat(asMember.motionText).isEqualTo(MOTION)

        assertThat(answer { voteAs(director, vote.id) }).isEqualTo("404")
        assertThat(answer { cast(director, vote.id, BallotChoice.FOR) }).isEqualTo("404")
        assertThat(asUser(director) { voteReads.meetingVotes(d.meeting.id) }.votes).isEmpty()
        assertThat(asUser(others[0]) { voteReads.meetingVotes(d.meeting.id) }.votes.map { it.id }).containsExactly(vote.id)
        // Someone who does not see the meeting learns nothing either; the secretary sees it but holds no voting seat.
        assertThat(answer { cast(reader, vote.id, BallotChoice.FOR) }).isEqualTo("404")
        assertThat(answer { cast(secretary, vote.id, BallotChoice.FOR) }).startsWith("403 NOT_ELIGIBLE")
        // "Votes waiting for you" lists it for a member until they vote; never for the director.
        assertThat(asUser(others[0]) { voteReads.mine(null, 50) }.items.map { it.voteId }).containsExactly(vote.id)
        assertThat(asUser(director) { voteReads.mine(null, 50) }.items).isEmpty()
    }

    @Test
    fun `a member staying without a vote reads the vote and may not cast`() {
        val d =
            deciding { m, items ->
                val asked =
                    asUser(director2) {
                        declarations.declare(m.id, items.getValue(CREDIT), DeclareInput(NATURE, DeclarationIntent.STAY_NO_VOTE))
                    }
                asUser(chair) { rulings.rule(m.id, asked.id, asked.version, RulingInput(RulingOutcome.STAY_NO_VOTE)) }
            }
        arrive(d.meeting, voting)
        val vote = opened(d.meeting.id, d.credit)
        val mine = voteAs(director2, vote.id).me
        assertThat(mine.eligible to mine.reason).isEqualTo(false to Ineligible.NOT_VOTING)
        assertThat(answer { cast(director2, vote.id, BallotChoice.FOR) }).isEqualTo("403 NOT_ELIGIBLE NOT_VOTING")
        val progress = checkNotNull(voteAs(secretary, vote.id).progress)
        assertThat(progress.of).isEqualTo(6)
        assertThat(progress.excluded?.map { it.userId to it.reason }).containsExactly(director2.id.value to Ineligible.NOT_VOTING)
    }

    @Test
    fun `a ballot needs a fresh second factor, replays its key, and is final once cast`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit)
        val key = UUID.randomUUID().toString()

        assertThat(answer { castApi(others[0], vote.id, BallotChoice.FOR, key, proven = null) }).isEqualTo("step-up")
        assertThat(answer { castApi(others[0], vote.id, BallotChoice.FOR, key, proven = Duration.ofMinutes(31)) }).isEqualTo("step-up")
        val first = castApi(others[0], vote.id, BallotChoice.FOR, key, proven = Duration.ofMinutes(29))
        assertThat(first.cast to first.choice).isEqualTo(true to BallotChoice.FOR)
        // The same key again (a double tap, a retry): the first answer, nothing written.
        assertThat(castApi(others[0], vote.id, BallotChoice.FOR, key)).isEqualTo(first)
        assertThat(answer { castApi(others[0], vote.id, BallotChoice.AGAINST, UUID.randomUUID().toString()) })
            .isEqualTo("409 ALREADY_VOTED")
        assertThat(answer { castApi(others[0], vote.id, BallotChoice.AGAINST, key) }).isEqualTo("422 Idempotency-Key reused")
        assertThat(ballotsOn(vote.id).map { it.userId to it.choice }).containsExactly(others[0].id.value to BallotChoice.FOR)
        assertThat(ballotsOn(vote.id).single().stepUpAt).isNotNull()
        Audit.assertAudited(tenant.id, "ballot.cast", vote.id.toString(), others[0].id.value.toString())

        val mine = voteAs(others[0], vote.id).me
        assertThat(mine.eligible to mine.seatVoted).isEqualTo(false to true)
        assertThat(mine.ballot?.choice).isEqualTo(BallotChoice.FOR)
        assertThat(asUser(others[0]) { voteReads.mine(null, 50) }.items).isEmpty()
        assertThat(voteAs(secretary, vote.id).progress?.voted).isEqualTo(1)
    }

    @Test
    fun `the alternate of an absent member votes for that seat once`() {
        val d = deciding { m, _ -> answer(director, m, RsvpInput(RsvpAnswer.APOLOGIES, alternateAttends = true)) }
        arrive(d.meeting, voting - director + alternate)
        val vote = opened(d.meeting.id, d.appetite)
        assertThat(answer { cast(director, vote.id, BallotChoice.FOR) }).isEqualTo("403 NOT_ELIGIBLE NOT_PRESENT")

        val ballot = cast(alternate, vote.id, BallotChoice.AGAINST)
        assertThat(ballot.forUserId).isEqualTo(director.id.value)
        assertThat(answer { cast(alternate, vote.id, BallotChoice.FOR) }).isEqualTo("409 ALREADY_VOTED")
        // The director arrives: their seat has voted, and the alternate no longer stands in.
        arrive(d.meeting, listOf(director))
        assertThat(voteAs(director, vote.id).me.seatVoted).isTrue()
        assertThat(answer { cast(director, vote.id, BallotChoice.FOR) }).isEqualTo("409 ALREADY_VOTED")
        assertThat(voteAs(alternate, vote.id).me.let { it.eligible to it.reason }).isEqualTo(false to Ineligible.SEAT_TAKEN)
        assertThat(ballotsOn(vote.id)).hasSize(1)
    }

    @Test
    fun `the secretary records a ballot given by a show of hands, with their own fresh factor`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit)
        val input = OnBehalfInput(others[3].id.value, BallotChoice.ABSTAIN, BallotHow.SHOW_OF_HANDS, "Raised a hand")
        assertThat(answer { asUser(secretary) { ballots.onBehalf(vote.id, input) } }).isEqualTo("step-up")
        assertThat(answer { signedIn(others[0], Duration.ZERO) { asUser(others[0]) { ballots.onBehalf(vote.id, input) } } })
            .isEqualTo("403")
        assertThat(
            answer {
                signedIn(
                    secretary,
                    Duration.ZERO,
                ) { asUser(secretary) { ballots.onBehalf(vote.id, input.copy(userId = director.id.value)) } }
            },
        ).isEqualTo("403 NOT_ELIGIBLE RECUSED")
        assertThat(
            answer {
                signedIn(secretary, Duration.ZERO) { asUser(secretary) { ballots.onBehalf(vote.id, input.copy(how = BallotHow.IN_APP)) } }
            },
        ).isEqualTo("422 how:FORMAT")
        val recorded = signedIn(secretary, Duration.ZERO) { asUser(secretary) { ballots.onBehalf(vote.id, input) } }
        assertThat(recorded.recordedBy).isEqualTo(secretary.id.value)
        assertThat(voteAs(others[3], vote.id).me.ballot?.recordedBy).isEqualTo(secretary.id.value)
        assertThat(answer { cast(others[3], vote.id, BallotChoice.FOR) }).isEqualTo("409 ALREADY_VOTED")
        Audit.assertAudited(tenant.id, "ballot.recorded_on_behalf", vote.id.toString(), secretary.id.value.toString())
    }

    @Test
    fun `closing at four to one with one abstention carries over a base of five, audited without any choice`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit)
        val choices =
            listOf(BallotChoice.FOR, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.AGAINST, BallotChoice.ABSTAIN)
        (voting - director).zip(choices).forEach { (member, choice) -> cast(member, vote.id, choice) }
        assertThat(answer { asUser(others[0]) { closing.close(vote.id, voteRow(vote.id).version) } }).startsWith("403")

        val closed = asUser(secretary) { closing.close(vote.id, voteRow(vote.id).version) }
        assertThat(closed.state).isEqualTo(VoteState.CLOSED)
        val result = checkNotNull(voteAs(others[0], vote.id).result)
        assertThat(result.outcome).isEqualTo(PassOutcome.CARRIED)
        assertThat(listOf(result.votesFor, result.votesAgainst, result.votesAbstain, result.base, result.needed))
            .containsExactly(4, 1, 1, 5, 3)
        assertThat(result.eligible).isEqualTo(6)
        // An open ballot: the readers of the result see who voted how.
        assertThat(result.ballots?.map { it.userId to it.choice }).contains(others[3].id.value to BallotChoice.ABSTAIN)
        assertThat(answer { cast(others[0], vote.id, BallotChoice.FOR) }).isEqualTo("409 VOTE_NOT_OPEN")
        assertThat(answer { asUser(secretary) { closing.close(vote.id, closed.version) } }).isEqualTo("409 VOTE_NOT_OPEN")

        Audit.assertAudited(tenant.id, "vote.closed", vote.id.toString(), secretary.id.value.toString())
        val rows = Audit.entries(tenant.id).filter { it.objectId == vote.id.toString() }
        assertThat(rows.map { it.action }).contains("vote.prepared", "vote.opened", "ballot.cast", "vote.closed")
        rows.forEach { row ->
            assertThat(row.canonical).describedAs(row.action).doesNotContain("\"FOR\"", "\"AGAINST\"", "\"ABSTAIN\"", "choice", MOTION)
        }
    }

    @Test
    fun `a voter who declares an interest cancels the vote and the secretaries are told`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit)
        cast(others[1], vote.id, BallotChoice.FOR)
        // A member who has not voted declaring leaves the vote open.
        declareOn(d.meeting, d.credit, others[2])
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)
        assertThat(answer { cast(others[2], vote.id, BallotChoice.FOR) }).isEqualTo("404")

        declareOn(d.meeting, d.credit, others[1])
        val cancelled = voteRow(vote.id)
        assertThat(cancelled.state).isEqualTo(VoteState.CANCELLED)
        assertThat(cancelled.cancel?.kind to cancelled.cancel?.declarant).isEqualTo(CancelKind.VOTER_DECLARED to others[1].id.value)
        assertThat(notified(secretary, "VOTE_CANCELLED_BY_RECUSAL")).isEqualTo(1)
        assertThat(voteAs(secretary, vote.id).cancelled?.declarant).isEqualTo(others[1].id.value)
        assertThat(voteAs(others[0], vote.id).cancelled?.declarant).isNull()
        Audit.assertAudited(tenant.id, "vote.cancelled", vote.id.toString())
        // The item may have a new vote.
        assertThat(opened(d.meeting.id, d.credit).state).isEqualTo(VoteState.OPEN)
    }

    @Test
    fun `an item with an open vote is not decided by hand nor removed, and the officer cancels with a reason`() {
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit)
        assertThat(
            answer { record(d, d.credit, DecisionInput(OutcomeKind.APPROVED, text = "Resolved by hand")) },
        ).isEqualTo("409 VOTE_OPEN")
        assertThat(answer { prepared(d.meeting.id, d.credit) }).isEqualTo("409 VOTE_OPEN")
        assertThat(answer { asUser(secretary) { votes.cancel(vote.id, vote.version + 1, "Wrong item") } }).isEqualTo("412")
        assertThat(answer { asUser(secretary) { votes.cancel(vote.id, vote.version, " ") } }).isEqualTo("422 reason:REQUIRED")
        events.clear()
        val cancelled = asUser(secretary) { votes.cancel(vote.id, vote.version, "The motion was worded wrongly") }
        assertThat(hinted().toSet()).describedAs("the voters' lists refetch").isEqualTo((voting - director).map { it.id.value }.toSet())
        assertThat(cancelled.cancel?.kind).isEqualTo(CancelKind.BY_OFFICER)
        assertThat(answer { asUser(secretary) { votes.cancel(vote.id, cancelled.version, "Again") } }).isEqualTo("409 WRONG_STATE")
        // The decision is the secretary's again.
        assertThat(record(d, d.credit, DecisionInput(OutcomeKind.APPROVED, text = "Resolved by hand")).decision.itemId).isEqualTo(d.credit)
        assertThat(answer { prepared(d.meeting.id, d.credit) }).isEqualTo("409 DECIDED")
    }

    @Test
    fun `a prepared motion changes until it opens, and the meeting cancelled cancels its votes`() {
        val (scheduled, items) = published()
        val item = items.getValue(CREDIT)
        val vote = prepared(scheduled.id, item)
        assertThat(answer { asUser(secretary) { votes.open(vote.id, vote.version) } }).isEqualTo("409 WRONG_STATE")
        val edited = asUser(secretary) { votes.edit(vote.id, vote.version, motion("That the facility be approved for one year.")) }
        assertThat(edited.motion.text to edited.version).isEqualTo("That the facility be approved for one year." to 1L)
        val changed = Audit.assertAudited(tenant.id, "vote.motion_changed", vote.id.toString(), secretary.id.value.toString())
        assertThat(changed.canonical).contains("previousMotionSha256")
        assertThat(answer { asUser(secretary) { votes.edit(vote.id, vote.version, motion()) } }).isEqualTo("412")
        assertThat(answer { asUser(secretary) { votes.edit(vote.id, edited.version, motion().copy(secret = true)) } })
            .isEqualTo("422 secret:SECRET_NOT_ALLOWED")
        assertThat(answer { asUser(director) { votes.edit(vote.id, edited.version, motion()) } }).startsWith("403")
        // The item stays on the agenda while its vote is prepared.
        assertThat(answer { asUser(secretary) { agendaItems.remove(scheduled.id, item, drafts.draft(scheduled.id).version) } })
            .isEqualTo("409 VOTE_OPEN")

        val now = meeting(scheduled.id)
        asUser(secretary) { lifecycle.cancel(now.id, now.version, "The quorum cannot be met") }
        val cancelled = voteRow(vote.id)
        assertThat(cancelled.state to cancelled.cancel?.kind).isEqualTo(VoteState.CANCELLED to CancelKind.MEETING_CANCELLED)
    }

    private companion object {
        const val NATURE = "My brother is the borrower's auditor"
    }
}
