package com.memo.voting

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.forum.TieRule
import com.memo.identity.UserAccount
import com.memo.minutes.CastingVote
import com.memo.minutes.internal.VoteMode
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.TestDatabase
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.BallotHow
import com.memo.voting.internal.BallotSeal
import com.memo.voting.internal.BallotSealAlarm
import com.memo.voting.internal.CancelKind
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.NotCarried
import com.memo.voting.internal.OnBehalfInput
import com.memo.voting.internal.VoteCloseRequest
import com.memo.voting.internal.VoteRow
import com.memo.voting.internal.VoteState
import com.memo.voting.internal.VotesController
import io.micrometer.core.instrument.MeterRegistry
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.sql.DriverManager
import java.time.Duration
import java.util.UUID

/**
 * The secret ballot (Phase 5 E05 T5; ADR-0076 option S3; test plan T5, integration), on the BRC meeting in progress with the
 * director recused from the credit proposal and the committee's type allowing secret ballots:
 *  - a type that never allows them refuses one (422 `SECRET_NOT_ALLOWED`); the setting is NEVER until the type says otherwise;
 *  - a ballot is stored sealed, one length for every choice, with no choice in the row or the answer; a repeat of its key
 *    replays "cast" whatever its body; a ballot recorded on behalf is refused (409 `SECRET_BALLOT`);
 *  - fewer than three voters open with the warning `FEW_VOTERS`;
 *  - the close counts the seals, clears every sealed choice and the key in its transaction (`vote.secret_key_destroyed`),
 *    and writes a decision naming nobody;
 *  - a seal changed in the database fails the close (409 `BALLOT_SEAL_BROKEN`): the vote stays open with its seals, the
 *    security event is audited and counted; cancelling then clears them without opening them;
 *  - a voter declaring an interest cancels and clears; a tie for the chair is counted and cleared at the tie.
 */
class SecretBallotIT : VotingFixture() {
    @Autowired lateinit var votesApi: VotesController

    @Autowired lateinit var meters: MeterRegistry

    override fun label() = "secret-ballot"

    private fun recusedDirector(): Deciding =
        deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }.also { arrive(it.meeting, voting) }

    /** chair, director2, others: FOR, AGAINST, FOR, FOR, FOR, ABSTAIN. */
    private val fourOneOne =
        listOf(BallotChoice.FOR, BallotChoice.AGAINST, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.FOR, BallotChoice.ABSTAIN)

    @Test
    fun `a committee type that never allows a secret ballot refuses one, and NEVER is the default`() {
        val d = recusedDirector()
        assertThat(answer { prepared(d.meeting.id, d.credit, secretMotion()) }).isEqualTo("422 secret:SECRET_NOT_ALLOWED")
        assertThat(prepared(d.meeting.id, d.credit).motion.secret).isFalse()
    }

    @Test
    fun `a secret ballot is sealed, answers no choice, and is never recorded on behalf`() {
        allowSecretBallots()
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, secretMotion())
        assertThat(vote.key).isNotNull()
        val key = UUID.randomUUID().toString()
        // The body has one shape whatever the choice (review of PR #407, SR6): the choice and the pad, 16 characters together.
        assertThat(answer { castApi(others[0], vote.id, BallotChoice.AGAINST, UUID.randomUUID().toString()) }).isEqualTo("422 pad:SHAPE")
        val wrong = secretPad(BallotChoice.AGAINST)
        assertThat(answer { castApi(others[0], vote.id, BallotChoice.FOR, UUID.randomUUID().toString(), pad = wrong) })
            .isEqualTo("422 pad:SHAPE")
        assertThat(ballotsOn(vote.id)).isEmpty()
        val first = castApi(others[0], vote.id, BallotChoice.AGAINST, key, pad = secretPad(BallotChoice.AGAINST))
        assertThat(first.cast to first.choice).isEqualTo(true to null)
        // The same key replays "cast" whatever the body says: the key row knows no choice to compare.
        assertThat(castApi(others[0], vote.id, BallotChoice.FOR, key, pad = secretPad(BallotChoice.FOR))).isEqualTo(first)
        assertThat(
            answer { castApi(others[0], vote.id, BallotChoice.FOR, UUID.randomUUID().toString(), pad = secretPad(BallotChoice.FOR)) },
        ).isEqualTo("409 ALREADY_VOTED")
        // The pad: at most 16 characters.
        assertThat(answer { castApi(chair, vote.id, BallotChoice.FOR, UUID.randomUUID().toString(), pad = "x".repeat(17)) })
            .isEqualTo("422 pad:LENGTH")
        castAll(vote.id, listOf(chair, director2), listOf(BallotChoice.FOR, BallotChoice.ABSTAIN))

        assertThat(ballotsOn(vote.id).map { it.choice }).containsOnlyNulls().hasSize(3)
        assertThat(sealedLengths(vote.id)).containsOnly(BallotSeal.SEALED_BYTES).hasSize(3)
        assertThat(voteAs(others[0], vote.id).me.ballot?.let { it.choice to it.how }).isEqualTo(null to BallotHow.IN_APP)

        val onBehalf = OnBehalfInput(others[1].id.value, BallotChoice.FOR, BallotHow.SHOW_OF_HANDS)
        assertThat(answer { signedIn(secretary, Duration.ZERO) { asUser(secretary) { ballots.onBehalf(vote.id, onBehalf) } } })
            .isEqualTo("409 SECRET_BALLOT")
    }

    @Test
    fun `fewer than three voters open a secret ballot with a warning`() {
        allowSecretBallots()
        val d = deciding().also { arrive(it.meeting, listOf(chair, director2)) }
        val change = prepared(d.meeting.id, d.credit, secretMotion()).let { asUser(secretary) { votes.open(it.id, it.version) } }
        assertThat(change.warnings).containsExactly("NOT_QUORATE", "FEW_VOTERS")
        // An open ballot of as few is not warned of.
        val open = prepared(d.meeting.id, d.appetite).let { asUser(secretary) { votes.open(it.id, it.version) } }
        assertThat(open.warnings).containsExactly("NOT_QUORATE")
    }

    @Test
    fun `the close counts the seals, clears them with the key, and the decision names nobody`() {
        allowSecretBallots()
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, secretMotion())
        castAll(vote.id, voting - director, fourOneOne)

        val closed = closeVote(vote.id)
        val result = checkNotNull(closed.result)
        assertThat(result.outcome).isEqualTo(PassOutcome.CARRIED)
        assertThat(listOf(result.votesFor, result.votesAgainst, result.votesAbstain, result.base)).containsExactly(4, 1, 1, 5)
        assertThat(closed.key).isNull()
        assertThat(sealedLengths(vote.id)).isEmpty()
        assertThat(ballotsOn(vote.id).map { it.userId }).hasSize(6)
        assertThat(keyColumns(vote.id)).isZero()
        val destroyed = Audit.entries(tenant.id).single { it.action == "vote.secret_key_destroyed" && it.objectId == vote.id.toString() }
        assertThat(destroyed.canonical).contains("\"sealedCleared\":6", "\"counted\":true")

        val entry = checkNotNull(decisionOn(d.credit)).entry
        assertThat(entry.voteMode to entry.secretBallot).isEqualTo(VoteMode.ELECTRONIC to true)
        assertThat(listOf(entry.votesFor, entry.votesAgainst, entry.votesAbstain)).containsExactly(4, 1, 1)
        assertThat(entry.dissent to entry.abstentions).isEqualTo(emptyList<Any>() to emptyList<UUID>())
        assertThat(voteAs(others[0], vote.id).result?.ballots).isNull()
    }

    @Test
    fun `a changed seal fails the close safely, and the cancel clears the seals without opening them`() {
        allowSecretBallots()
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, secretMotion())
        castAll(vote.id, voting - director, fourOneOne)
        // Someone with the database copies director2's AGAINST over the chair's FOR: the seat in the associated data stops it.
        tamper(vote.id, from = director2, to = chair)
        val before = meters.counter(BallotSealAlarm.METRIC).count()

        assertThat(answer { closeApi(vote) }).isEqualTo("409 BALLOT_SEAL_BROKEN")
        val open = voteRow(vote.id)
        assertThat(open.state to open.key).matches { (state, key) -> state == VoteState.OPEN && key != null }
        assertThat(sealedLengths(vote.id)).hasSize(6)
        assertThat(decisionOn(d.credit)).isNull()
        val alarm = Audit.entries(tenant.id).single { it.action == "vote.ballot_seal_broken" && it.objectId == vote.id.toString() }
        assertThat(alarm.canonical).contains("\"failed\":1", "\"ballots\":6").doesNotContain(chair.id.value.toString())
        assertThat(Audit.entries(tenant.id).map { it.action }).doesNotContain("vote.closed", "vote.secret_key_destroyed")
        assertThat(meters.counter(BallotSealAlarm.METRIC).count()).isEqualTo(before + 1)

        // The cancel never opens a seal: it succeeds over the broken one, and clears them all with the key.
        val cancelled = asUser(secretary) { votes.cancel(vote.id, open.version, "The ballots were tampered with") }
        assertThat(cancelled.state to cancelled.key).isEqualTo(VoteState.CANCELLED to null)
        assertThat(sealedLengths(vote.id)).isEmpty()
        val destroyed = Audit.entries(tenant.id).single { it.action == "vote.secret_key_destroyed" && it.objectId == vote.id.toString() }
        assertThat(destroyed.canonical).contains("\"sealedCleared\":6", "\"counted\":false")
    }

    @Test
    fun `a voter declaring an interest cancels the secret vote and clears its seals`() {
        allowSecretBallots()
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, secretMotion())
        castAll(vote.id, listOf(others[0], others[1]), listOf(BallotChoice.FOR, BallotChoice.AGAINST))
        declareOn(d.meeting, d.credit, others[1])
        val cancelled = voteRow(vote.id)
        assertThat(cancelled.state to cancelled.cancel?.kind).isEqualTo(VoteState.CANCELLED to CancelKind.VOTER_DECLARED)
        assertThat(cancelled.key).isNull()
        assertThat(sealedLengths(vote.id)).isEmpty()
        Audit.assertAudited(tenant.id, "vote.secret_key_destroyed", vote.id.toString())
    }

    @Test
    fun `a tie for the chair is counted and cleared at the tie, and the casting vote decides it`() {
        allowSecretBallots(TieRule.CHAIR_CASTING)
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, MotionInput(MOTION, OutcomeKind.APPROVED, secret = true))
        castAll(vote.id, voting - director, List(6) { if (it % 2 == 0) BallotChoice.FOR else BallotChoice.AGAINST })
        val waiting = closeVote(vote.id)
        assertThat(waiting.state to waiting.key).isEqualTo(VoteState.AWAITING_CASTING_VOTE to null)
        assertThat(waiting.tally?.let { listOf(it.votesFor, it.votesAgainst) }).containsExactly(3, 3)
        assertThat(sealedLengths(vote.id)).isEmpty()

        signedIn(chair, Duration.ZERO) { asUser(chair) { castingVotes.cast(vote.id, waiting.version, BallotChoice.FOR) } }
        val entry = checkNotNull(decisionOn(d.credit)).entry
        assertThat(entry.secretBallot to entry.casting).isEqualTo(true to CastingVote.FOR)
        assertThat(entry.dissent to entry.abstentions).isEqualTo(emptyList<Any>() to emptyList<UUID>())
    }

    @Test
    fun `a secret vote not carried with REJECT writes a rejection naming nobody`() {
        allowSecretBallots()
        val d = recusedDirector()
        val vote = opened(d.meeting.id, d.credit, secretMotion(notCarried = NotCarried.REJECT))
        castAll(vote.id, voting - director, List(6) { if (it < 2) BallotChoice.FOR else BallotChoice.AGAINST })
        val closed = closeVote(vote.id)
        assertThat(closed.result?.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        val entry = checkNotNull(decisionOn(d.credit)).entry
        assertThat(entry.outcomeKind to entry.secretBallot).isEqualTo(OutcomeKind.REJECTED to true)
        assertThat(entry.dissent).isEmpty()
    }

    /** The close as the client calls it (its security event is the controller's, after the transaction rolled back). */
    private fun closeApi(vote: VoteRow) =
        ActorContext.call(ActorScope(Actor.User(secretary.id.value), null)) {
            TenantContext.call(tenant.id) {
                votesApi.close(vote.id, UUID.randomUUID().toString(), "\"${voteRow(vote.id).version}\"", VoteCloseRequest())
            }
        }

    /** The lengths of [voteId]'s sealed choices still stored. */
    private fun sealedLengths(voteId: UUID): List<Int> =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c
                .prepareStatement(
                    "select octet_length(sealed_choice) from voting_ballot where vote_id = ? and sealed_choice is not null",
                ).use {
                    it.setObject(1, voteId)
                    it.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.getInt(1)) } }
                }
        }

    private fun keyColumns(voteId: UUID): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.long("select count(*) from voting_vote where id = ? and (wrapped_key is not null or kek_id is not null)", voteId)
        }

    /**
     * [from]'s sealed choice copied over [to]'s, as the table's owner with its guard trigger off for that one transaction
     * (the trigger is back on before it commits, so no other session sees it off).
     */
    private fun tamper(
        voteId: UUID,
        from: UserAccount,
        to: UserAccount,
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
                    it.setObject(2, to.id.value)
                    it.setObject(3, from.id.value)
                    it.executeUpdate()
                }
        check(updated == 1) { "no ballot tampered with" }
        c.createStatement().use { it.execute("alter table voting_ballot enable trigger voting_ballot_guard") }
        c.commit()
    }
}
