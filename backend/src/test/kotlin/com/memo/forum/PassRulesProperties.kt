package com.memo.forum

import com.memo.testsupport.PropertyRuns
import io.kotest.property.Arb
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.enum
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The pass rules' invariants (ADR-0076, design E05 §1.3; test plan T1 `PassRulesProperties`) over every rule the checks
 * accept and every possible count: monotonic in for and in against; stricter thresholds carry only what weaker ones do;
 * counting abstentions never makes a motion pass; `1 ≤ needed ≤ max(B, k, 1)`; and the meaning of carried, tie and
 * NO_QUORUM. Kotest property (owner, 2026-12-20, L7), 1,000 iterations in the PR stage and 100,000 nightly.
 */
class PassRulesProperties {
    private val rules =
        arbitrary {
            val kind = Arb.enum<PassThresholdKind>().bind()
            val denominator = Arb.int(1..VotingChecks.MAX_DENOMINATOR).bind()
            val threshold =
                when (kind) {
                    PassThresholdKind.FRACTION -> PassThreshold(kind, Arb.int(1..denominator).bind(), denominator)
                    PassThresholdKind.COUNT -> PassThreshold(kind, count = Arb.int(1..VotingChecks.MAX_NUMBER).bind())
                    else -> PassThreshold(kind)
                }
            PassRule(threshold, Arb.enum<PassBase>().bind(), Arb.boolean().bind(), Arb.enum<TieRule>().bind())
        }

    /** The eligible and a tally that fits them. */
    private val votes =
        arbitrary {
            val eligible = Arb.int(0..MAX_ELIGIBLE).bind()
            val votesFor = Arb.int(0..eligible).bind()
            val against = Arb.int(0..eligible - votesFor).bind()
            val abstain = Arb.int(0..eligible - votesFor - against).bind()
            eligible to Tally(votesFor, against, abstain)
        }

    private val quorums =
        arbitrary {
            val threshold =
                when (Arb.int(0..2).bind()) {
                    0 -> {
                        QuorumThreshold(ThresholdKind.MAJORITY)
                    }

                    1 -> {
                        val d = Arb.int(1..VotingChecks.MAX_DENOMINATOR).bind()
                        QuorumThreshold(ThresholdKind.FRACTION, Arb.int(1..d).bind(), d)
                    }

                    else -> {
                        QuorumThreshold(ThresholdKind.COUNT, count = Arb.int(1..VotingChecks.MAX_NUMBER).bind())
                    }
                }
            // Null: a meeting's vote.
            QuorumOfVotes(threshold, Arb.int(1..VotingChecks.MAX_NUMBER).bind()).takeIf { Arb.boolean().bind() }
        }

    @Test
    fun `every generated rule is one the checks accept`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, quorums) { rule, quorum ->
                assertThat(VotingChecks.ruleProblems(rule, "rule")).isEmpty()
                quorum?.let { assertThat(VotingChecks.quorumOfVotesProblems(it)).isEmpty() }
            }
        }

    @Test
    fun `needed is at least 1 and at most the base or the count, and carried, tie and no quorum mean what they say`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, votes, quorums) { rule, (eligible, tally), quorum ->
                val result = PassRules.evaluate(rule, tally, eligible, quorum)
                val k = if (rule.threshold.kind == PassThresholdKind.COUNT) checkNotNull(rule.threshold.count) else 0
                assertThat(result.needed).isBetween(1, maxOf(result.base, k, 1))
                val ballotsNeeded = quorum?.let { maxOf(it.minimum, Quorum.threshold(it.threshold, eligible)) }
                val short = ballotsNeeded != null && tally.ballots() < ballotsNeeded
                assertThat(result.quorumOfVotes).isEqualTo(ballotsNeeded)
                assertThat(result.outcome == PassOutcome.NO_QUORUM).isEqualTo(short)
                assertThat(result.carried).isEqualTo(!short && result.base >= 1 && tally.votesFor >= result.needed)
                val even = tally.votesFor >= 1 && tally.votesFor == tally.votesAgainst
                assertThat(result.tie).isEqualTo(!short && !result.carried && even && tally.votesFor + 1 >= result.needed)
                // A tie is one casting vote short: the chair's FOR carries exactly what one more vote for would (review of #407).
                if (result.tie) assertThat(result.needed).isEqualTo(tally.votesFor + 1)
                assertThat(result.reasons.isEmpty()).isEqualTo(result.carried)
            }
        }

    @Test
    fun `one more vote for never undoes a carried motion, one more against never carries one`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, votes, quorums) { rule, (eligible, tally), quorum ->
                val result = PassRules.evaluate(rule, tally, eligible, quorum)
                if (tally.ballots() < eligible) {
                    val oneMoreFor = PassRules.evaluate(rule, tally.copy(votesFor = tally.votesFor + 1), eligible, quorum)
                    val oneMoreAgainst = PassRules.evaluate(rule, tally.copy(votesAgainst = tally.votesAgainst + 1), eligible, quorum)
                    if (result.carried) assertThat(oneMoreFor.carried).isTrue()
                    if (!result.carried && result.outcome != PassOutcome.NO_QUORUM) assertThat(oneMoreAgainst.carried).isFalse()
                }
                // A voter changing from against to for never undoes a carried motion either.
                if (tally.votesAgainst > 0 && result.carried) {
                    val switched = tally.copy(votesFor = tally.votesFor + 1, votesAgainst = tally.votesAgainst - 1)
                    assertThat(PassRules.evaluate(rule, switched, eligible, quorum).carried).isTrue()
                }
            }
        }

    @Test
    fun `unanimity carries only what two thirds carries, and two thirds only what a majority carries`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, votes, quorums) { rule, (eligible, tally), quorum ->
                fun carried(kind: PassThresholdKind) =
                    PassRules.evaluate(rule.copy(threshold = PassThreshold(kind)), tally, eligible, quorum).carried
                val unanimity = carried(PassThresholdKind.UNANIMITY)
                val twoThirds = carried(PassThresholdKind.TWO_THIRDS)
                val majority = carried(PassThresholdKind.MAJORITY)
                if (unanimity) assertThat(twoThirds).isTrue()
                if (twoThirds) assertThat(majority).isTrue()
            }
        }

    @Test
    fun `counting abstentions never makes a motion pass`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, rules, votes, quorums) { rule, (eligible, tally), quorum ->
                val counted = PassRules.evaluate(rule.copy(abstentionsInBase = true), tally, eligible, quorum)
                val notCounted = PassRules.evaluate(rule.copy(abstentionsInBase = false), tally, eligible, quorum)
                if (counted.carried) assertThat(notCounted.carried).isTrue()
            }
        }

    @Test
    fun `a written consent carries exactly when every eligible seat consents and they form a quorum`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, Arb.int(0..30), Arb.int(0..30), Arb.int(1..10)) { inOffice, eligibleSeed, minimum ->
                val roster = (0 until inOffice).map { QuorumSeat(UUID(0, it.toLong()), ForumRole.MEMBER, voting = true) }
                val eligible = roster.take(minOf(eligibleSeed, inOffice)).map { it.memberId }.toSet()
                val quorum = QuorumRule(minimum = minimum)
                val consents = (eligibleSeed % (eligible.size + 1))
                val result = PassRules.writtenConsent(quorum, roster, eligible, Tally(consents, eligible.size - consents))
                val quorate = eligible.size >= maxOf(minimum, inOffice / 2 + 1)
                assertThat(PassRules.consentQuorate(quorum, roster, eligible)).isEqualTo(quorate)
                assertThat(result.carried).isEqualTo(eligible.isNotEmpty() && consents == eligible.size && quorate)
            }
        }

    private companion object {
        const val MAX_ELIGIBLE = 200
    }
}
