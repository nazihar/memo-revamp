package com.memo.voting

import com.memo.common.tenant.TenantDsl
import com.memo.forum.OutcomeKind
import com.memo.identity.UserAccount
import com.memo.jooq.tables.references.MEETING_DECLARATION
import com.memo.jooq.tables.references.VOTING_BALLOT
import com.memo.meeting.DeclarationState
import com.memo.meeting.QuorumSnapshots
import com.memo.meeting.internal.MeetingRow
import com.memo.minutes.internal.VoteMode
import com.memo.testsupport.PropertyRuns
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.CloseInput
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.NotCarried
import com.memo.voting.internal.VoteRow
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.enum
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.orNull
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Duration
import java.time.OffsetDateTime
import java.util.UUID

/**
 * A vote's decision is its ballots, nothing else (Phase 5 E05 T4; ADR-0065 amended for ADR-0076; test plan T4
 * `VoteDecisionProperties`). Kotest property, 100 tries in the PR stage (a tenth of [PropertyRuns.iterations], at most 1,000
 * nightly): for a random roster of the BRC's seven voting members (each present or absent, recused from the credit proposal,
 * staying without a vote, or neither), a random ballot from each who may vote (or none), and a motion that rejects or
 * decides nothing when not carried, by open or secret ballot (T5), through the services against a reference model:
 *  - the seats that may vote are exactly the present members neither recused nor staying without a vote;
 *  - the result and the decision's counts are the model's (FOR, AGAINST, ABSTAIN), carried with more for than against, for
 *    a secret ballot too (its tally is counted from the seals, which are then gone with the key);
 *  - the decision is APPROVED when carried, REJECTED when not and the motion says REJECT, and absent otherwise;
 *  - an open ballot names as dissenting exactly those voting AGAINST and as abstaining exactly those abstaining, a secret
 *    ballot nobody; nobody recused or staying without a vote is counted or named, and no voter "took no part";
 *  - a decision is to be ratified exactly when the item was not quorate at close (the override with its reason).
 * Each try runs in one transaction that is rolled back.
 */
class VoteDecisionProperties : VotingFixture() {
    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var snapshots: QuorumSnapshots

    override fun label() = "vote-decision-properties"

    private class Rollback : RuntimeException()

    private enum class Standing { PRESENT, ABSENT, RECUSED, NOT_VOTING }

    private data class Member(
        val standing: Standing,
        val choice: BallotChoice?,
    )

    private data class Case(
        val members: List<Member>,
        val notCarried: NotCarried,
        val secret: Boolean,
    )

    @Test
    fun `a vote's counts and names are its ballots, and nobody recused or not voting is counted or named`() =
        runBlocking<Unit> {
            allowSecretBallots()
            val d = deciding()
            val roster = voting
            val member = Arb.bind(Arb.enum<Standing>(), Arb.enum<BallotChoice>().orNull(NO_BALLOT)) { s, c -> Member(s, c) }
            val cases =
                Arb.bind(Arb.list(member, roster.size..roster.size), Arb.enum<NotCarried>(), Arb.boolean()) { m, n, s -> Case(m, n, s) }
            checkAll(tries(), cases) { case ->
                try {
                    transactions.inTenant(tenant.id) {
                        check(d.meeting, d.credit, roster.zip(case.members).toMap(), case)
                        throw Rollback()
                    }
                } catch (_: Rollback) {
                    // Each try is rolled back.
                }
            }
        }

    private fun check(
        meeting: MeetingRow,
        item: UUID,
        members: Map<UserAccount, Member>,
        case: Case,
    ) {
        val present = members.filterValues { it.standing != Standing.ABSENT }.keys.toList()
        if (present.isNotEmpty()) arrive(meeting, present)
        members.forEach { (account, m) ->
            when (m.standing) {
                Standing.RECUSED -> declare(meeting, item, account, DeclarationState.RECUSED)
                Standing.NOT_VOTING -> declare(meeting, item, account, DeclarationState.NOT_VOTING)
                else -> Unit
            }
        }
        val excluded = members.filterValues { it.standing == Standing.RECUSED || it.standing == Standing.NOT_VOTING }.keys.ids()
        val eligible = members.filterValues { it.standing == Standing.PRESENT }
        val motion = MotionInput("That the facility be approved.", OutcomeKind.APPROVED, notCarried = case.notCarried, secret = case.secret)
        val vote = opened(meeting.id, item, motion)
        val progress = checkNotNull(voteAs(secretary, vote.id).progress)
        assertThat(progress.voters?.map { it.userId }?.toSet()).describedAs("who may vote, $case").isEqualTo(eligible.keys.ids().toSet())

        val given = eligible.filterValues { it.choice != null }.mapValues { checkNotNull(it.value.choice) }
        given.forEach { (account, choice) -> cast(account, vote.id, choice, Duration.ZERO) }
        val closed = asUser(secretary) { closing.close(vote.id, voteRow(vote.id).version, CloseInput(overrideReason = OVERRIDE)) }
        assertNothingSealed(closed, case, given.size)

        val votesFor = given.values.count { it == BallotChoice.FOR }
        val votesAgainst = given.values.count { it == BallotChoice.AGAINST }
        val votesAbstain = given.values.count { it == BallotChoice.ABSTAIN }
        val result = checkNotNull(closed.result)
        assertThat(listOf(result.votesFor, result.votesAgainst, result.votesAbstain))
            .describedAs("result, $case")
            .containsExactly(votesFor, votesAgainst, votesAbstain)
        assertThat(result.eligible.intersect(excluded.toSet())).describedAs("base, $case").isEmpty()
        val expected =
            when {
                votesFor > votesAgainst -> OutcomeKind.APPROVED
                case.notCarried == NotCarried.REJECT -> OutcomeKind.REJECTED
                else -> null
            }
        val decision = transactions.readInTenant(tenant.id) { decisionReads.current(item) }
        assertThat(decision?.entry?.outcomeKind).describedAs("decision, $case").isEqualTo(expected)
        if (decision == null) {
            assertThat(closed.decisionId).describedAs("no decision, $case").isNull()
            return
        }
        val entry = decision.entry
        assertThat(closed.decisionId).isEqualTo(decision.decision.id)
        assertThat(entry.voteMode to entry.voteId).isEqualTo(VoteMode.ELECTRONIC to vote.id)
        assertThat(listOf(entry.votesFor, entry.votesAgainst, entry.votesAbstain))
            .describedAs("counts, $case")
            .containsExactly(votesFor, votesAgainst, votesAbstain)
        // An open ballot names the voters against and abstaining; a secret ballot names nobody (T5).
        val named = { choice: BallotChoice -> if (case.secret) emptyList() else given.filterValues { it == choice }.keys.ids() }
        assertThat(entry.dissent.map { it.userId }.toSet()).describedAs("dissent, $case").isEqualTo(named(BallotChoice.AGAINST).toSet())
        assertThat(entry.abstentions.toSet()).describedAs("abstentions, $case").isEqualTo(named(BallotChoice.ABSTAIN).toSet())
        assertThat((entry.dissent.map { it.userId } + entry.abstentions).intersect(excluded.toSet())).describedAs("named, $case").isEmpty()
        assertThat(entry.tookNoPart.intersect(given.keys.ids().toSet())).describedAs("took no part, $case").isEmpty()
        assertThat(entry.secretBallot).isEqualTo(case.secret)
        val snapshot = checkNotNull(asUser(secretary) { snapshots.find(checkNotNull(entry.snapshotId)) })
        assertThat(entry.ratificationRequired).describedAs("to be ratified, $case").isEqualTo(!snapshot.quorate)
    }

    private fun Collection<UserAccount>.ids(): List<UUID> = map { it.id.value }

    /** A secret ballot leaves nothing sealed, no key and no choice stored once counted, at close or on a tie (T5). */
    private fun assertNothingSealed(
        closed: VoteRow,
        case: Case,
        ballots: Int,
    ) {
        assertThat(closed.key).describedAs("key, $case").isNull()
        assertThat(sealedLeft(closed.id)).describedAs("sealed, $case").isZero()
        val stored = ballotStore.ofVote(closed.id).mapNotNull { it.choice }
        assertThat(stored).describedAs("choices stored, $case").hasSize(if (case.secret) 0 else ballots)
    }

    /** [voteId]'s sealed choices still stored, read in the try's transaction. */
    private fun sealedLeft(voteId: UUID): Int =
        tenantDsl.current().fetchCount(VOTING_BALLOT, VOTING_BALLOT.VOTE_ID.eq(voteId).and(VOTING_BALLOT.SEALED_CHOICE.isNotNull))

    /** [account]'s declaration on [item] in [state], as the chair's ruling leaves it. */
    private fun declare(
        meeting: MeetingRow,
        item: UUID,
        account: UserAccount,
        state: DeclarationState,
    ) {
        val d = MEETING_DECLARATION
        tenantDsl
            .current()
            .insertInto(d)
            .set(d.ID, UUID.randomUUID())
            .set(d.TENANT_ID, tenant.id.value)
            .set(d.MEETING_ID, meeting.id)
            .set(d.ITEM_ID, item)
            .set(d.FORUM_ID, meeting.forumId)
            .set(d.USER_ID, account.id.value)
            .set(d.NATURE, "An interest")
            .set(d.INTENT, if (state == DeclarationState.NOT_VOTING) "STAY_NO_VOTE" else "LEAVE")
            .set(d.SOURCE, "SELF")
            .set(d.HOW, "IN_APP")
            .set(d.DECLARED_AT, OffsetDateTime.now())
            .set(d.AT_MEETING, false)
            .set(d.STATE, state.name)
            .execute()
    }

    private companion object {
        const val OVERRIDE = "The facility lapses tomorrow"
        const val NO_BALLOT = 0.2
        const val MAX_TRIES = 1_000

        /** 100 in the PR stage; a tenth of the nightly iterations, at most [MAX_TRIES]. */
        fun tries(): Int = (PropertyRuns.iterations / 10).coerceIn(1, MAX_TRIES)
    }
}
