package com.memo.voting

import com.memo.common.authz.ForbiddenException
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.web.RefusedException
import com.memo.forum.OutcomeKind
import com.memo.forum.PassBase
import com.memo.forum.PassOutcome
import com.memo.forum.PassRule
import com.memo.forum.PassThreshold
import com.memo.forum.PassThresholdKind
import com.memo.forum.VotingPolicy
import com.memo.meeting.CirculationFixture
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.MeetingRow
import com.memo.minutes.internal.DecisionInput
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.CirculationSweep
import com.memo.voting.internal.CloseInput
import com.memo.voting.internal.NotEligibleException
import com.memo.voting.internal.VoteClosing
import com.memo.voting.internal.VoteForm
import com.memo.voting.internal.VoteKind
import com.memo.voting.internal.VoteNotFoundException
import com.memo.voting.internal.VoteReads
import com.memo.voting.internal.VoteRejectedException
import com.memo.voting.internal.VoteRow
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/**
 * A circulation's votes (Phase 5 E05 T7, design §1.2–§1.4, §8): circulating opens a vote per motion with the deadline and
 * the circular rule (or written consent's), refused without a motion or a quorum among those who may vote; a vote closes
 * by itself, at the last eligible ballot or by the sweep at its deadline, and never by hand; its result is the item's
 * decision, a vote that decided nothing defers the item to the next meeting; the last close ends the circulation, whose
 * resolutions the release job numbers. Leak probes: a recused member learns nothing of the vote.
 */
class CircularVotesIT : CirculationFixture() {
    @Autowired lateinit var closing: VoteClosing

    @Autowired lateinit var voteReads: VoteReads

    @Autowired lateinit var sweep: CirculationSweep

    @Test
    fun `circulating opens a vote per motion, asks each voter once, and the last ballot closes it at once, and the last close ends it`() {
        val (draft, placed) = circulation(CREDIT, LIQUIDITY)
        assertThat(circulate(draft)).hasStatusOk()
        val c = row(draft.id)
        val (credit, liquidity) = placed
        val vote = voteOn(c, credit)
        assertThat(
            listOf(vote.kind, vote.form, vote.state),
        ).containsExactly(VoteKind.CIRCULATION, VoteForm.CIRCULAR_RESOLUTION, VoteState.OPEN)
        assertThat(vote.deadlineAt).isEqualTo(c.endsAt)
        assertThat(vote.rule).isEqualTo(VotingPolicy.DEFAULT_CIRCULAR)
        assertThat(voters().map { notified(it, "VOTE_TO_CAST") }).containsOnly(1L)
        assertThat(notified(secretary, "VOTE_TO_CAST")).isZero()
        val waiting = asUser(director.account) { voteReads.mine(null, 10) }.items
        assertThat(waiting.map { it.voteId to it.deadlineAt }).containsExactlyInAnyOrder(
            vote.id to c.endsAt,
            voteOn(c, liquidity).id to c.endsAt,
        )

        // Never by hand: neither opened, closed, cancelled nor decided by an officer.
        assertThat(
            answer { asUser(secretary.account) { closing.close(vote.id, vote.version, CloseInput()) } },
        ).isEqualTo("409 CLOSES_BY_ITSELF")
        assertThat(answer { asUser(secretary.account) { votes.cancel(vote.id, vote.version, "No") } }).isEqualTo("409 CIRCULATION")
        assertThat(answer { asUser(secretary.account) { recorder.record(c.id, credit.item, DecisionInput(OutcomeKind.APPROVED), null) } })
            .isEqualTo("409 CIRCULATION")

        voters().dropLast(1).forEach { ballot(it, vote.id) }
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)
        ballot(voters().last(), vote.id, BallotChoice.AGAINST)
        val closed = voteRow(vote.id)
        assertThat(closed.state).isEqualTo(VoteState.CLOSED)
        assertThat(closed.result?.outcome).isEqualTo(PassOutcome.CARRIED)
        val decided = decision(credit.item).entry
        assertThat(
            listOf(decided.outcomeKind, decided.resolution, decided.votesFor, decided.votesAgainst, decided.snapshotId, decided.voteId),
        ).containsExactly(OutcomeKind.APPROVED, true, 3, 1, null, vote.id)
        assertThat(decided.recordedBy).isEqualTo(secretary.id)
        assertThat(row(c.id).status).describedAs("one vote still open").isEqualTo(MeetingStatus.SCHEDULED)
        assertThat(asUser(director.account) { voteReads.mine(null, 10) }.items.map { it.voteId }).containsExactly(voteOn(c, liquidity).id)

        decide(c, liquidity)
        assertThat(row(c.id).status).isEqualTo(MeetingStatus.HELD)
        Audit.assertAudited(tenant.id, "vote.closed", vote.id.toString(), null)
    }

    @Test
    fun `a board circular resolution to seven closes CARRIED at its deadline with four for and is numbered, late ballots refused`() {
        val more = (1..3).map { independent() }
        val (draft, placed) = circulation(CREDIT, days = 3)
        assertThat(circulate(draft)).hasStatusOk()
        val c = row(draft.id)
        val vote = voteOn(c, placed.single())
        listOf(chair, vice, director, more[0]).forEach { ballot(it, vote.id) }
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)

        pastDeadline(vote.id)
        assertThat(answer { ballot(colleague, vote.id) }).isEqualTo("409 VOTE_NOT_OPEN")
        assertThat(asUser(colleague.account) { voteReads.mine(null, 10) }.items).isEmpty()

        val pass = sweepNow()
        assertThat(pass.closed).isEqualTo(1)
        val closed = voteRow(vote.id)
        assertThat(closed.result?.outcome).isEqualTo(PassOutcome.CARRIED)
        assertThat(closed.result?.let { listOf(it.base, it.needed, it.votesFor) }).containsExactly(7, 4, 4)
        assertThat(row(c.id).status).isEqualTo(MeetingStatus.HELD)
        assertThat(sweepNow().closed).describedAs("a re-run closes nothing").isZero()

        val released = ended(c)
        assertThat(released.numbered).hasSize(1)
        assertThat(numberOf(placed.single().item)).describedAs("the default format").isEqualTo("BRC/${c.date.year}/001")
    }

    @Test
    fun `short of the quorum of votes it closes NO_QUORUM and the item is deferred to the next meeting`() {
        val (draft, placed) = circulation(CREDIT)
        assertThat(circulate(draft)).hasStatusOk()
        val vote = voteOn(row(draft.id), placed.single())
        ballot(chair, vote.id)
        ballot(vice, vote.id)

        pastDeadline(vote.id)
        sweepNow()

        val closed = voteRow(vote.id)
        assertThat(closed.result?.outcome).isEqualTo(PassOutcome.NO_QUORUM)
        val deferred = decision(placed.single().item).entry
        assertThat(listOf(deferred.outcomeKind, deferred.resolution, deferred.deferTo?.next))
            .containsExactly(OutcomeKind.DEFERRED, false, true)
        assertThat(row(draft.id).status).isEqualTo(MeetingStatus.HELD)
    }

    @Test
    fun `a written consent to five stays open after a refusal until all have answered, has no abstention, and ends NOT_CARRIED`() {
        publishVoting { it.copy(writtenConsent = true) }
        val fifth = independent()
        val (draft, placed) = circulation(CREDIT, form = "WRITTEN_CONSENT")
        assertThat(circulate(draft)).hasStatusOk()
        val vote = voteOn(row(draft.id), placed.single())
        assertThat(vote.form).isEqualTo(VoteForm.WRITTEN_CONSENT)
        assertThat(vote.rule).isEqualTo(PassRule(PassThreshold(PassThresholdKind.UNANIMITY), PassBase.ELIGIBLE_IN_OFFICE))

        assertThat(answer { ballot(chair, vote.id, BallotChoice.ABSTAIN) }).isEqualTo("422 choice:FORMAT")
        ballot(chair, vote.id, BallotChoice.AGAINST)
        listOf(vice, director, colleague).forEach { ballot(it, vote.id) }
        assertThat(voteRow(vote.id).state).describedAs("one has not answered").isEqualTo(VoteState.OPEN)
        ballot(fifth, vote.id)

        val closed = voteRow(vote.id)
        assertThat(closed.result?.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        assertThat(decision(placed.single().item).entry.outcomeKind).isEqualTo(OutcomeKind.DEFERRED)
        assertThat(row(draft.id).status).isEqualTo(MeetingStatus.HELD)
    }

    @Test
    fun `circulating is refused without a motion on every item for decision, or a quorum among those who may vote`() {
        val (bare, _) = circulation(CREDIT, motions = false)
        assertThat(circulate(bare).reason()).isEqualTo("NO_MOTION")
        assertThat(row(bare.id).status to row(bare.id).label).isEqualTo(MeetingStatus.DRAFT to null)

        publishSettings { it.copy(quorum = it.quorum.copy(minimum = 5)) }
        val (draft, placed) = circulation(LIQUIDITY)
        val refused = circulate(draft)
        assertThat(refused.reason()).isEqualTo("NOT_QUORATE_ELIGIBLE")
        assertThat(refused.json()["itemId"].asString()).isEqualTo(placed.single().item.toString())
        val prepared = voteOn(row(draft.id), placed.single())
        assertThat(prepared.state).isEqualTo(VoteState.PREPARED)
        assertThat(answer { asUser(secretary.account) { votes.open(prepared.id, prepared.version) } }).isEqualTo("409 CIRCULATION")
    }

    @Test
    fun `withdrawn once out, its votes are cancelled and the members it went to are told`() {
        val (draft, placed) = circulation(CREDIT)
        assertThat(circulate(draft)).hasStatusOk()
        assertThat(withdraw(row(draft.id))).hasStatusOk()

        assertThat(voteOn(row(draft.id), placed.single()).state).isEqualTo(VoteState.CANCELLED)
        assertThat(voters().map { notified(it, "CIRCULATION_WITHDRAWN") }).containsOnly(1L)
        assertThat(notified(secretary, "CIRCULATION_WITHDRAWN")).describedAs("not the one withdrawing it").isZero()
        Audit.assertAudited(tenant.id, "circulation.withdrawal_notified", draft.id.toString(), secretary.id.toString())

        // A draft withdrawn went to nobody.
        val (unsent, _) = circulation(LIQUIDITY)
        assertThat(withdraw(unsent)).hasStatusOk()
        assertThat(voters().map { notified(it, "CIRCULATION_WITHDRAWN") }).containsOnly(1L)
    }

    @Test
    fun `a member recused from the item learns nothing of its vote, and the others decide it without them`() {
        val (draft, placed) = circulation(CANARY)
        assertThat(circulate(draft)).hasStatusOk()
        val c = row(draft.id)
        val item = placed.single().item
        declare(director, c, item)
        val vote = voteOn(c, placed.single())

        assertThat(asUser(director.account) { voteReads.mine(null, 10) }.items).isEmpty()
        assertThat(answer { asUser(director.account) { voteReads.vote(vote.id) } }).isEqualTo("404")
        assertThat(answer { ballot(director, vote.id) }).isEqualTo("404")
        listOf(chair, vice, colleague).forEach { ballot(it, vote.id) }

        val closed = voteRow(vote.id)
        assertThat(closed.result?.outcome).describedAs("closed at the last eligible ballot").isEqualTo(PassOutcome.CARRIED)
        assertThat(decision(item).entry.tookNoPart).containsExactly(director.id)
        val texts =
            AppRoleJdbc.inTransaction(tenant.id) { conn ->
                conn.prepareStatement("select kind || ' ' || params::text from notification_item where user_id = ?").use { st ->
                    st.setObject(1, director.id)
                    st.executeQuery().use { rs -> generateSequence { if (rs.next()) rs.getString(1) else null }.toList() }
                }
            }
        assertThat(texts.filter { it.startsWith("VOTE") || it.startsWith("CIRCULATION") }).isNotEmpty().noneMatch { it.contains("CANARY") }
    }

    private fun voteOn(
        c: MeetingRow,
        item: UUID,
    ): VoteRow = transactions.readInTenant(tenant.id) { voteStore.ofMeetings(listOf(c.id)).single { it.itemId == item } }

    private fun voteRow(id: UUID): VoteRow = transactions.readInTenant(tenant.id) { checkNotNull(voteStore.find(id)) }

    private fun sweepNow() = TenantContext.call(tenant.id) { ActorContext.asSystem("voting-circulation-sweep") { sweep.sweep() } }

    /** What [block] answered as the client sees it: "404", "403 <reason>", "409 <reason>", "422 <field:code>". */
    private fun answer(block: () -> Any): String =
        when (val e = runCatching(block).exceptionOrNull()) {
            null -> "ok"
            is VoteNotFoundException -> "404"
            is NotEligibleException -> "403 NOT_ELIGIBLE ${e.why}"
            is ForbiddenException -> "403 ${e.reason.orEmpty()}".trim()
            is RefusedException -> "409 ${e.reason}"
            is VoteRejectedException -> "422 ${e.problems.joinToString(",") { "${it.field}:${it.code}" }}"
            else -> if (e.javaClass.simpleName.endsWith("NotFoundException")) "404" else throw AssertionError("unexpected", e)
        }

    private companion object {
        const val CANARY = "CANARY acquisition of Beta Bank"
    }
}
