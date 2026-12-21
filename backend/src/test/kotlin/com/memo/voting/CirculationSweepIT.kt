package com.memo.voting

import com.memo.common.context.ActorContext
import com.memo.common.tenant.MissingTenantContextException
import com.memo.common.tenant.TenantContext
import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.forum.SecretBallot
import com.memo.meeting.CirculationFixture
import com.memo.meeting.MeetingStatus
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.TestDatabase
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.CirculationSweep
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.SweepPass
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.sql.DriverManager
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * `voting-circulation-sweep` (Phase 5 E05 T7, design §8) on a given time: each due vote closes in a transaction of its own
 * (one whose seals do not open stays open and raises the security event, the next closes all the same), a re-run closes
 * nothing, and it needs the tenant context; the deadline reminder goes once per person and circulation, the
 * `reminderHours` before the deadline; "Remind now" at most once an hour, for the officers.
 */
class CirculationSweepIT : CirculationFixture() {
    @Autowired lateinit var sweep: CirculationSweep

    @Test
    fun `each due vote closes in its own transaction, a broken seal keeps only its vote open, and a re-run closes nothing`() {
        publishVoting { it.copy(secretBallot = SecretBallot.ALLOWED) }
        val (draft, placed) = circulation(CREDIT, LIQUIDITY, motions = false)
        val (credit, liquidity) = placed
        asUser(secretary.account) {
            votes.prepare(draft.id, credit.item, MotionInput("That the facility be approved.", OutcomeKind.APPROVED, secret = true))
        }
        prepare(draft.id, liquidity)
        assertThat(circulate(row(draft.id))).hasStatusOk()
        val c = row(draft.id)
        val secret = voteOn(c, credit)
        val open = voteOn(c, liquidity)
        listOf(chair, vice).forEach { ballot(it, secret.id) }
        listOf(chair, vice, director).forEach { ballot(it, open.id) }
        tamper(secret.id, from = vice.id, to = chair.id)
        pastDeadline(secret.id)
        pastDeadline(open.id)

        assertThat(sweepAt(Instant.now())).isEqualTo(SweepPass(closed = 1, failed = 1, reminded = 0))
        assertThat(state(secret.id)).isEqualTo(VoteState.OPEN)
        assertThat(state(open.id)).isEqualTo(VoteState.CLOSED)
        assertThat(decision(liquidity.item).entry.outcomeKind).isEqualTo(OutcomeKind.APPROVED)
        Audit.assertAudited(tenant.id, "vote.ballot_seal_broken", secret.id.toString())
        assertThat(row(c.id).status).describedAs("a vote is still open").isEqualTo(MeetingStatus.SCHEDULED)

        val again = sweepAt(Instant.now())
        assertThat(again.closed).describedAs("the closed one is not closed again").isZero()
        assertThat(again.failed).describedAs("the broken one is tried again").isEqualTo(1)
        assertThat(Audit.entries(tenant.id).count { it.action == "vote.ballot_seal_broken" && it.objectId == secret.id.toString() })
            .describedAs("the alarm is audited once per vote, not on every pass")
            .isEqualTo(1)
        assertThat(transactions.readInTenant(tenant.id) { voteStore.find(open.id) }?.result?.outcome).isEqualTo(PassOutcome.CARRIED)
    }

    @Test
    fun `the sweep needs the tenant context`() {
        assertThatThrownBy { ActorContext.asSystem("voting-circulation-sweep") { sweep.sweep(Instant.now()) } }
            .isInstanceOf(MissingTenantContextException::class.java)
    }

    @Test
    fun `those who have not voted are reminded once, 24 hours before the deadline, one notice per circulation`() {
        val (draft, placed) = circulation(CREDIT, LIQUIDITY)
        assertThat(circulate(draft)).hasStatusOk()
        val c = row(draft.id)
        val (credit, liquidity) = placed
        ballot(chair, voteOn(c, credit).id)
        listOf(chair, vice, director, colleague).forEach { ballot(it, voteOn(c, liquidity).id) }
        val deadline = c.endsAt

        assertThat(sweepAt(deadline.minus(Duration.ofHours(25))).reminded).isZero()
        assertThat(sweepAt(deadline.minus(Duration.ofHours(23))).reminded).isEqualTo(1)
        assertThat(sweepAt(deadline.minus(Duration.ofHours(22))).reminded).describedAs("once").isZero()

        assertThat(listOf(vice, director, colleague).map { notified(it, "VOTE_REMINDER") }).containsOnly(1L)
        assertThat(listOf(chair, secretary).map { notified(it, "VOTE_REMINDER") }).describedAs("voted, or no vote").containsOnly(0L)
        assertThat(reminders(c.id, "DEADLINE")).isEqualTo(3)
        Audit.assertAudited(tenant.id, "circulation.reminded", c.id.toString())
    }

    @Test
    fun `remind now reminds those who have not voted, at most once an hour, for the officers of a circulation out`() {
        val (draft, placed) = circulation(CREDIT)
        assertThat(remind(draft.id).reason()).isEqualTo("WRONG_STATE")
        assertThat(circulate(draft)).hasStatusOk()
        ballot(chair, voteOn(row(draft.id), placed.single()).id, BallotChoice.AGAINST)

        assertThat(remind(draft.id, by = director)).hasStatus(HttpStatus.FORBIDDEN)
        val reminded = remind(draft.id)
        assertThat(reminded).hasStatusOk()
        assertThat(reminded.json()["reminded"].asInt()).isEqualTo(3)
        assertThat(listOf(vice, director, colleague).map { notified(it, "VOTE_REMINDER") }).containsOnly(1L)
        assertThat(notified(chair, "VOTE_REMINDER")).isZero()
        Audit.assertAudited(tenant.id, "circulation.reminded", draft.id.toString(), secretary.id.toString())

        assertThat(remind(draft.id).reason()).isEqualTo("REMINDED_RECENTLY")
        assertThat(remind(meeting().id).reason()).isEqualTo("NOT_CIRCULATION")
        assertThat(reminders(draft.id, "NUDGE")).isEqualTo(3)
    }

    @Test
    fun `remind now leaves out the votes on items the secretary is recused from, and does not count them`() {
        val (draft, placed) = circulation(CREDIT, LIQUIDITY)
        assertThat(circulate(draft)).hasStatusOk()
        val c = row(draft.id)
        val (credit, liquidity) = placed
        listOf(chair, vice, director).forEach { ballot(it, voteOn(c, credit).id) }
        declare(secretary, c, liquidity.item)

        val reminded = remind(c.id)
        assertThat(reminded).hasStatusOk()
        assertThat(reminded.json()["reminded"].asInt()).describedAs("only the credit vote's last voter").isEqualTo(1)
        assertThat(notified(colleague, "VOTE_REMINDER")).isEqualTo(1)
        assertThat(listOf(chair, vice, director).map { notified(it, "VOTE_REMINDER") }).containsOnly(0L)
        assertThat(reminders(c.id, "NUDGE")).isEqualTo(1)
    }

    private fun sweepAt(now: Instant): SweepPass =
        TenantContext.call(tenant.id) { ActorContext.asSystem("voting-circulation-sweep") { sweep.sweep(now) } }

    private fun state(voteId: UUID): VoteState? = transactions.readInTenant(tenant.id) { voteStore.find(voteId) }?.state

    private fun remind(
        meetingId: UUID,
        by: com.memo.testsupport.Person = secretary,
    ) = post("/api/v1/meetings/$meetingId/remind-voters", by.session)

    /** The reminders of [kind] recorded on [meetingId]'s votes. */
    private fun reminders(
        meetingId: UUID,
        kind: String,
    ): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.long(
                "select count(*) from voting_reminder r join voting_vote v on v.id = r.vote_id where v.meeting_id = ? and r.kind = '$kind'",
                meetingId,
            )
        }

    /**
     * [from]'s sealed choice copied over [to]'s on [voteId], as the table's owner with its guard trigger off for that one
     * transaction (on again before it commits): a seal that does not open.
     */
    private fun tamper(
        voteId: UUID,
        from: UUID,
        to: UUID,
    ) = DriverManager.getConnection(TestDatabase.jdbcUrl, "memo_migrator", TestDatabase.migratorPassword).use { c ->
        c.autoCommit = false
        c.createStatement().use { it.execute("alter table voting_ballot disable trigger voting_ballot_guard") }
        c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
            it.setString(1, tenant.id.toString())
            it.execute()
        }
        val updated =
            c
                .prepareStatement(
                    """
                    update voting_ballot b set sealed_choice = s.sealed_choice
                    from voting_ballot s
                    where b.vote_id = ? and b.user_id = ? and s.vote_id = b.vote_id and s.user_id = ?
                    """,
                ).use {
                    it.setObject(1, voteId)
                    it.setObject(2, to)
                    it.setObject(3, from)
                    it.executeUpdate()
                }
        check(updated == 1) { "no ballot tampered with" }
        c.createStatement().use { it.execute("alter table voting_ballot enable trigger voting_ballot_guard") }
        c.commit()
    }
}
