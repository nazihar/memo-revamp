package com.memo.voting

import com.memo.common.authz.ForbiddenException
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.web.IdempotencyKeyReusedException
import com.memo.common.web.RefusedException
import com.memo.common.web.StepUpRequiredException
import com.memo.forum.OutcomeKind
import com.memo.forum.QuorumOverride
import com.memo.forum.SecretBallot
import com.memo.forum.TieRule
import com.memo.identity.UserAccount
import com.memo.identity.session.Factor
import com.memo.identity.session.MemoAuthentication
import com.memo.identity.session.SessionFactor
import com.memo.identity.session.SessionPrincipal
import com.memo.minutes.DecisionFixture
import com.memo.minutes.internal.CurrentDecision
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.TestTenant
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.BallotRequest
import com.memo.voting.internal.BallotResponse
import com.memo.voting.internal.BallotRow
import com.memo.voting.internal.BallotStore
import com.memo.voting.internal.Ballots
import com.memo.voting.internal.BallotsController
import com.memo.voting.internal.CastingVotes
import com.memo.voting.internal.CloseInput
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.NotCarried
import com.memo.voting.internal.NotEligibleException
import com.memo.voting.internal.VoteClosing
import com.memo.voting.internal.VoteNotFoundException
import com.memo.voting.internal.VoteReads
import com.memo.voting.internal.VoteRejectedException
import com.memo.voting.internal.VoteResponse
import com.memo.voting.internal.VoteRow
import com.memo.voting.internal.VoteStore
import com.memo.voting.internal.Votes
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.security.core.context.SecurityContextHolder
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * E05's votes on the BRC meeting of [DecisionFixture] (seven voting members, the director's and the chair's alternates):
 * helpers prepare and open a vote as the secretary, cast ballots with a fresh second factor (a signed-in session whose
 * password was proven [Instant.now]), call the ballot endpoint as the client does, and name what a refusal answered.
 */
abstract class VotingFixture : DecisionFixture() {
    @Autowired lateinit var votes: Votes

    @Autowired lateinit var ballots: Ballots

    @Autowired lateinit var closing: VoteClosing

    @Autowired lateinit var voteReads: VoteReads

    @Autowired lateinit var voteStore: VoteStore

    @Autowired lateinit var ballotStore: BallotStore

    @Autowired lateinit var ballotsApi: BallotsController

    @Autowired lateinit var castingVotes: CastingVotes

    fun motion(text: String = MOTION) = MotionInput(text, OutcomeKind.APPROVED)

    /** A secret ballot on [text] (T5): the committee's type must allow it ([allowSecretBallots]). */
    fun secretMotion(
        text: String = MOTION,
        notCarried: NotCarried = NotCarried.NO_DECISION,
    ) = MotionInput(text, OutcomeKind.APPROVED, notCarried = notCarried, secret = true)

    /**
     * Publishes version 2 of the committee's type allowing secret ballots (T5; NEVER by default) and the quorum override,
     * with [tie] as the meeting rule's tie.
     */
    fun allowSecretBallots(tie: TieRule = TieRule.NOT_CARRIED) =
        publishType {
            it.copy(
                voting = it.voting.copy(secretBallot = SecretBallot.ALLOWED, meeting = it.voting.meeting.copy(tie = tie)),
                meetings = it.meetings.copy(quorumOverride = QuorumOverride.WITH_REASON),
            )
        }

    /** A vote prepared on [item] by the secretary. */
    fun prepared(
        meetingId: UUID,
        item: UUID,
        input: MotionInput = motion(),
    ): VoteRow = asUser(secretary) { votes.prepare(meetingId, item, input) }

    /** A vote prepared and opened on [item] by the secretary. */
    fun opened(
        meetingId: UUID,
        item: UUID,
        input: MotionInput = motion(),
    ): VoteRow = prepared(meetingId, item, input).let { asUser(secretary) { votes.open(it.id, it.version).vote } }

    /** [account]'s ballot with a second factor proven [proven] ago. */
    fun cast(
        account: UserAccount,
        voteId: UUID,
        choice: BallotChoice,
        proven: Duration = Duration.ZERO,
    ): BallotRow = signedIn(account, proven) { asUser(account) { ballots.cast(voteId, choice) } }

    /**
     * The ballot endpoint as [account]'s client calls it, with [key] and the body's [pad] (no surrounding transaction, as a
     * request).
     */
    fun castApi(
        account: UserAccount,
        voteId: UUID,
        choice: BallotChoice,
        key: String,
        proven: Duration? = Duration.ZERO,
        on: TestTenant = tenant,
        pad: String? = null,
    ): BallotResponse =
        signedIn(account, proven, on) {
            ActorContext.call(ActorScope(Actor.User(account.id.value), null)) {
                TenantContext.call(on.id) { checkNotNull(ballotsApi.cast(voteId, key, BallotRequest(choice, pad)).body) }
            }
        }

    /** [block] with [account] signed in, their password proven [proven] ago (not signed in when null). */
    fun <T> signedIn(
        account: UserAccount,
        proven: Duration?,
        on: TestTenant = tenant,
        block: () -> T,
    ): T {
        if (proven == null) return block()
        val at = Instant.now().minus(proven)
        val principal =
            SessionPrincipal(
                on.id.value,
                account.id.value,
                false,
                listOf(SessionFactor(Factor.PASSWORD, at)),
                at,
                at.plus(Duration.ofHours(8)),
            )
        val context = SecurityContextHolder.createEmptyContext().apply { authentication = MemoAuthentication(principal) }
        val before = SecurityContextHolder.getContext()
        SecurityContextHolder.setContext(context)
        try {
            return block()
        } finally {
            SecurityContextHolder.setContext(before)
        }
    }

    /** [voteId] as [account] reads it. */
    fun voteAs(
        account: UserAccount,
        voteId: UUID,
    ): VoteResponse = asUser(account) { voteReads.vote(voteId) }

    /** What [block] answered as the client sees it: "404", "403 <reason>", "409 <reason>", "412", "422 <codes>", "step-up". */
    fun answer(block: () -> Any): String =
        when (val e = runCatching(block).exceptionOrNull()) {
            null -> "ok"
            is VoteNotFoundException -> "404"
            is NotEligibleException -> "403 NOT_ELIGIBLE ${e.why}"
            is ForbiddenException -> "403 ${e.reason.orEmpty()}".trim()
            is RefusedException -> "409 ${e.reason}"
            is ConcurrentModificationException -> "412"
            is VoteRejectedException -> "422 ${e.problems.joinToString(",") { "${it.field}:${it.code}" }}"
            is StepUpRequiredException -> "step-up"
            is IdempotencyKeyReusedException -> "422 Idempotency-Key reused"
            else -> if (e.javaClass.simpleName == "MeetingNotFoundException") "404" else throw AssertionError("unexpected", e)
        }

    /** [members] cast [choices] on [voteId], in turn. */
    fun castAll(
        voteId: UUID,
        members: List<UserAccount>,
        choices: List<BallotChoice>,
    ) = members.zip(choices).forEach { (member, choice) -> cast(member, voteId, choice) }

    /** The secretary closes [voteId] at its current version. */
    fun closeVote(
        voteId: UUID,
        input: CloseInput = CloseInput(),
    ): VoteRow = asUser(secretary) { closing.close(voteId, voteRow(voteId).version, input) }

    /** [item]'s decision as stored now; null when it has none. */
    fun decisionOn(item: UUID): CurrentDecision? = transactions.readInTenant(tenant.id) { decisionReads.current(item) }

    /** The ballots stored on [voteId]. */
    fun ballotsOn(voteId: UUID): List<BallotRow> = transactions.readInTenant(tenant.id) { ballotStore.ofVote(voteId) }

    fun voteRow(voteId: UUID): VoteRow = transactions.readInTenant(tenant.id) { checkNotNull(voteStore.find(voteId)) }

    /** The notifications of [kind] [account] has. */
    fun notified(
        account: UserAccount,
        kind: String,
    ): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.long("select count(*) from notification_item where user_id = ? and kind = ?", account.id.value, kind)
        }

    companion object {
        const val MOTION = "That the credit facility of BDT 500 million to Meghna Cement be approved."
    }
}
