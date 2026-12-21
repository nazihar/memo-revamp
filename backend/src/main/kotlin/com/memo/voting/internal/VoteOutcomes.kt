package com.memo.voting.internal

import com.memo.forum.ForumRole
import com.memo.forum.OutcomeKind
import com.memo.forum.PassBase
import com.memo.forum.PassOutcome
import com.memo.forum.PassResult
import com.memo.forum.PassRule
import com.memo.forum.PassRules
import com.memo.forum.QuorumOfVotes
import com.memo.forum.Tally
import com.memo.meeting.ItemElectorate
import com.memo.meeting.QuorumSnapshot
import com.memo.minutes.CastingVote
import com.memo.minutes.CircularDecision
import com.memo.minutes.VoteDecision
import java.util.UUID

/**
 * From ballots to a result and from a result to the decision (ADR-0076; ADR-0065 amended), pure:
 *  - the tally: the ballots counted under the rule copied at open, over the base of design §1.2;
 *  - who gives the chair's casting vote on a tie: the chair, or the vice-chair presiding, eligible for the item now;
 *  - what the result decides: the motion's outcome if carried; REJECTED if not carried and the motion says REJECT; nothing
 *    otherwise (NO_DECISION, so another motion may follow);
 *  - the decision's people: for an open ballot, who voted against (named as dissenting) and who abstained; a secret ballot
 *    names nobody.
 */
object VoteOutcomes {
    /** An open ballot's [cast] counted by choice (a secret ballot's are counted from their seals: [SecretBallots.counts]). */
    fun counts(cast: List<BallotRow>): Tally =
        Tally(
            votesFor = cast.count { it.choice == BallotChoice.FOR },
            votesAgainst = cast.count { it.choice == BallotChoice.AGAINST },
            votesAbstain = cast.count { it.choice == BallotChoice.ABSTAIN },
        )

    /**
     * [counts] of the ballots [cast] evaluated under [rule] over the base of [electorate] (the seats eligible now, or in
     * office, plus every seat that voted).
     */
    fun tally(
        rule: PassRule,
        cast: List<BallotRow>,
        counts: Tally,
        electorate: ItemElectorate,
    ): Pair<VoteTally, PassResult> {
        require(counts.ballots() == cast.size) { "the counts are the ballots'" }
        val eligible = Eligibility.base(rule.base, electorate, cast.map { it.seatMemberId }.toSet())
        return tallied(counts, PassRules.evaluate(rule, counts, eligible.size), eligible)
    }

    /**
     * A circulation's [counts] of the ballots [cast] (T7, design §1.3) over the seats in office that may vote plus every seat
     * that voted: a written consent is carried only when every one of them consents and they would form a quorum
     * ([PassRules.writtenConsent]); a circular resolution or an approval is taken under [rule], NO_QUORUM short of the
     * [quorumOfVotes].
     */
    fun circular(
        form: VoteForm,
        rule: PassRule,
        cast: List<BallotRow>,
        counts: Tally,
        electorate: ItemElectorate,
        quorumOfVotes: QuorumOfVotes,
    ): Pair<VoteTally, PassResult> {
        require(counts.ballots() == cast.size) { "the counts are the ballots'" }
        val eligible = Eligibility.base(PassBase.ELIGIBLE_IN_OFFICE, electorate, cast.map { it.seatMemberId }.toSet())
        val passed =
            if (form == VoteForm.WRITTEN_CONSENT) {
                PassRules.writtenConsent(electorate.quorumRule, electorate.quorumSeats, eligible, counts)
            } else {
                PassRules.evaluate(rule, counts, eligible.size, quorumOfVotes)
            }
        return tallied(counts, passed, eligible)
    }

    private fun tallied(
        counts: Tally,
        passed: PassResult,
        eligible: Set<UUID>,
    ): Pair<VoteTally, PassResult> =
        VoteTally(
            votesFor = counts.votesFor,
            votesAgainst = counts.votesAgainst,
            votesAbstain = counts.votesAbstain,
            base = passed.base,
            needed = passed.needed,
            tie = passed.tie,
            eligible = eligible.sortedBy { it.toString() },
        ) to passed

    /**
     * Who gives the casting vote on the item now (model articles art 13; design §3): the chair if they may vote on it (present,
     * not stepped out, neither recused nor staying without a vote), else the vice-chair presiding in their place on the same
     * terms; null when neither may.
     */
    fun presiding(electorate: ItemElectorate): UUID? =
        listOf(ForumRole.CHAIR, ForumRole.VICE_CHAIR)
            .mapNotNull { role -> electorate.roster.firstOrNull { it.role == role }?.holderId }
            .firstOrNull { Eligibility.of(it, electorate).eligible }

    /** What [outcome] decides under [motion]: its outcome if carried, REJECTED for a motion saying REJECT, else nothing. */
    fun decides(
        motion: Motion,
        outcome: PassOutcome,
    ): OutcomeKind? =
        when {
            outcome == PassOutcome.CARRIED -> motion.carriedOutcome
            outcome == PassOutcome.NOT_CARRIED && motion.notCarried == NotCarried.REJECT -> OutcomeKind.REJECTED
            else -> null
        }

    /**
     * The decision [vote]'s [result] writes as [kind] with [cast] and the item's [snapshot]: the motion's wording, and its
     * conditions and validity when it was carried; the counts; for an open ballot the people voting against and abstaining.
     * A circulation's (T7) has no snapshot but [circular]; one that decided nothing DEFERS the item to the next meeting.
     */
    fun decision(
        vote: VoteRow,
        kind: OutcomeKind,
        result: VoteResult,
        cast: List<BallotRow>,
        snapshot: QuorumSnapshot?,
        returnMinutesToDraft: Boolean,
        circular: CircularDecision? = null,
    ): VoteDecision {
        val carried = result.outcome == PassOutcome.CARRIED
        val named = { choice: BallotChoice ->
            if (vote.motion.secret) emptyList() else cast.filter { it.choice == choice }.map { it.userId }
        }
        return VoteDecision(
            voteId = vote.id,
            itemId = vote.itemId,
            outcome = kind,
            text = vote.motion.text.takeUnless { kind == OutcomeKind.DEFERRED },
            conditions = if (carried) vote.motion.conditions else emptyList(),
            validUntil = vote.motion.validUntil.takeIf { carried },
            votesFor = result.votesFor,
            votesAgainst = result.votesAgainst,
            votesAbstain = result.votesAbstain,
            against = named(BallotChoice.AGAINST),
            abstaining = named(BallotChoice.ABSTAIN),
            voters = cast.map { it.userId }.toSet(),
            secret = vote.motion.secret,
            casting = result.casting?.let { CastingVote.valueOf(it.name) },
            snapshot = snapshot,
            returnMinutesToDraft = returnMinutesToDraft,
            circular = circular,
            deferToNext = kind == OutcomeKind.DEFERRED,
        )
    }
}
