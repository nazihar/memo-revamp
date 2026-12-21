package com.memo.voting

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.identity.UserAccount
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.BallotHow
import com.memo.voting.internal.OnBehalfInput
import com.memo.voting.internal.VoteState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.sql.SQLException
import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * Another tenant and the votes (Phase 5 E05 T3; test plan T3 `VotingCrossTenantIT`, AGENTS §3.2): B's administrator gets 404
 * for every read and change of A's vote and its ballots through the services and the ballot endpoint; as the app role B
 * sees none of A's votes or ballots, changes none, and writes none for A or pointing at A's vote.
 */
class VotingCrossTenantIT : VotingFixture() {
    override fun label() = "votinga"

    @Test
    fun `another tenant neither sees nor changes A's votes and ballots`() {
        val d = deciding().also { arrive(it.meeting, voting) }
        val vote = opened(d.meeting.id, d.appetite)
        cast(others[0], vote.id, BallotChoice.FOR)

        val b = registry.aTestTenant(transactions, settings, "votingb", mfaRequired = false)
        val bAdmin = accounts.anActiveUser(transactions, b, aPassword(), tenantAdmin = true)
        listOf<() -> Any>(
            { voteReads.vote(vote.id) },
            { voteReads.meetingVotes(d.meeting.id) },
            { votes.prepare(d.meeting.id, d.credit, motion()) },
            { votes.edit(vote.id, 1, motion()) },
            { votes.open(vote.id, 1) },
            { votes.cancel(vote.id, 1, "Not ours") },
            { closing.close(vote.id, 1) },
            { ballots.cast(vote.id, BallotChoice.AGAINST) },
            { ballots.onBehalf(vote.id, OnBehalfInput(others[1].id.value, BallotChoice.AGAINST, BallotHow.PHONE)) },
        ).forEach { call ->
            assertThat(answer { signedIn(bAdmin, Duration.ZERO, b) { inTenant(b, bAdmin, call) } }).isEqualTo("404")
        }
        assertThat(answer { castApi(bAdmin, vote.id, BallotChoice.AGAINST, UUID.randomUUID().toString(), on = b) }).isEqualTo("404")
        assertThat(inTenant(b, bAdmin) { voteReads.mine(null, 50) }.items).isEmpty()

        AppRoleJdbc.inTransaction(b.id) { c ->
            listOf("voting_vote", "voting_ballot", "voting_reminder").forEach {
                assertThat(c.long("select count(*) from $it where tenant_id = ?", tenant.id.value)).describedAs(it).isZero()
            }
            assertThat(c.long("select count(*) from voting_ballot where vote_id = ?", vote.id)).isZero()
            assertThat(c.update("update voting_vote set state = 'CANCELLED' where id = ?", vote.id)).isZero()
            assertThat(c.update("update voting_ballot set sealed_choice = null where vote_id = ?", vote.id)).isZero()
        }
        // B's ballot on A's vote: refused by the composite foreign key; one written as A, by the policy.
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        listOf(b.id.value, tenant.id.value).forEach { owner ->
            val written =
                runCatching {
                    AppRoleJdbc.inTransaction(b.id) { c ->
                        c.update(
                            "insert into voting_ballot (tenant_id, vote_id, seat_member_id, user_id, choice, cast_at, how) " +
                                "values (?, ?, ?, ?, 'AGAINST', ?, 'IN_APP')",
                            owner,
                            vote.id,
                            UUID.randomUUID(),
                            bAdmin.id.value,
                            now,
                        )
                    }
                }
            assertThat(written.exceptionOrNull()).describedAs("a ballot as $owner").isInstanceOf(SQLException::class.java)
        }
        // A's vote and ballot are intact.
        assertThat(voteRow(vote.id).state).isEqualTo(VoteState.OPEN)
        assertThat(ballotsOn(vote.id).map { it.userId }).containsExactly(others[0].id.value)
    }

    private fun <T> inTenant(
        tenant: TestTenant,
        account: UserAccount,
        block: () -> T,
    ): T =
        ActorContext.call(ActorScope(Actor.User(account.id.value), null)) {
            TenantContext.call(tenant.id) { transactions.inTenant(tenant.id, block) }
        }
}
