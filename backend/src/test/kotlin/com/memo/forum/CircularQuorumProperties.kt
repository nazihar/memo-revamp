package com.memo.forum

import com.memo.testsupport.PropertyRuns
import io.kotest.property.Arb
import io.kotest.property.arbitrary.arbitrary
import io.kotest.property.arbitrary.enum
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * A circulation's quorum of votes and its written consent (ADR-0076, design E05 §1.3; test plan T7 "property: circular
 * quorum of votes"), over every circular rule and quorum of votes the checks accept and every count that fits:
 *  - NO_QUORUM exactly when fewer ballots came back than `max(minimum, threshold(E))`, abstentions counting as ballots;
 *  - one more ballot, of any choice, never makes a result NO_QUORUM;
 *  - NO_QUORUM is never carried and never a tie, and names the ballots it needed;
 *  - a written consent carries exactly when every eligible member consents and they would form a quorum.
 * Kotest property (owner, 2026-12-20, L7), 1,000 iterations in the PR stage and 100,000 nightly.
 */
class CircularQuorumProperties {
    /** A rule the checks accept for circulars: never ELIGIBLE_PRESENT, never a casting vote. */
    private val circularRules =
        arbitrary {
            val kind = Arb.enum<PassThresholdKind>().bind()
            val denominator = Arb.int(1..VotingChecks.MAX_DENOMINATOR).bind()
            val threshold =
                when (kind) {
                    PassThresholdKind.FRACTION -> PassThreshold(kind, Arb.int(1..denominator).bind(), denominator)
                    PassThresholdKind.COUNT -> PassThreshold(kind, count = Arb.int(1..VotingChecks.MAX_NUMBER).bind())
                    else -> PassThreshold(kind)
                }
            val base = if (Arb.int(0..1).bind() == 0) PassBase.ELIGIBLE_IN_OFFICE else PassBase.VOTES_CAST
            PassRule(threshold, base, abstentionsInBase = Arb.int(0..1).bind() == 1)
        }

    private val thresholds =
        arbitrary {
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
        }

    private val quorumsOfVotes = arbitrary { QuorumOfVotes(thresholds.bind(), Arb.int(1..VotingChecks.MAX_NUMBER).bind()) }

    /** The eligible in office and a tally that fits them. */
    private val votes =
        arbitrary {
            val eligible = Arb.int(0..MAX_ELIGIBLE).bind()
            val votesFor = Arb.int(0..eligible).bind()
            val against = Arb.int(0..eligible - votesFor).bind()
            val abstain = Arb.int(0..eligible - votesFor - against).bind()
            eligible to Tally(votesFor, against, abstain)
        }

    @Test
    fun `no quorum exactly when fewer ballots came back than the quorum of votes asks, and it is never carried or tied`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, circularRules, votes, quorumsOfVotes) { rule, (eligible, tally), quorum ->
                assertThat(VotingChecks.quorumOfVotesProblems(quorum)).isEmpty()
                val needed = maxOf(quorum.minimum, Quorum.threshold(quorum.threshold, eligible))
                val result = PassRules.evaluate(rule, tally, eligible, quorum)
                assertThat(result.outcome == PassOutcome.NO_QUORUM).isEqualTo(tally.ballots() < needed)
                if (result.outcome == PassOutcome.NO_QUORUM) {
                    assertThat(result.carried).isFalse()
                    assertThat(result.tie).isFalse()
                    assertThat(result.reasons).contains(PassReason.NO_QUORUM_OF_VOTES)
                }
                assertThat(result.quorumOfVotes).isEqualTo(needed)
            }
        }

    @Test
    fun `one more ballot never makes a result no quorum`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, circularRules, votes, quorumsOfVotes, Arb.int(0..2)) { rule, (eligible, tally), quorum, c ->
                if (tally.ballots() < eligible) {
                    val more =
                        when (c) {
                            0 -> tally.copy(votesFor = tally.votesFor + 1)
                            1 -> tally.copy(votesAgainst = tally.votesAgainst + 1)
                            else -> tally.copy(votesAbstain = tally.votesAbstain + 1)
                        }
                    val before = PassRules.evaluate(rule, tally, eligible, quorum).outcome
                    val after = PassRules.evaluate(rule, more, eligible, quorum).outcome
                    if (before != PassOutcome.NO_QUORUM) assertThat(after).isNotEqualTo(PassOutcome.NO_QUORUM)
                }
            }
        }

    @Test
    fun `a written consent carries exactly when every eligible member consents and they would form a quorum`() =
        runBlocking<Unit> {
            val consents =
                arbitrary {
                    val roster = List(Arb.int(1..MAX_ELIGIBLE).bind()) { QuorumSeat(UUID.randomUUID(), ForumRole.MEMBER, true) }
                    val eligible = roster.filter { Arb.int(0..3).bind() > 0 }.map { it.memberId }.toSet()
                    val votesFor = Arb.int(0..eligible.size).bind()
                    val rule = QuorumRule(threshold = thresholds.bind(), minimum = Arb.int(1..VotingChecks.MAX_NUMBER).bind())
                    Triple(rule, roster, eligible) to Tally(votesFor, Arb.int(0..eligible.size - votesFor).bind())
                }
            checkAll(PropertyRuns.iterations, consents) { (scene, tally) ->
                val (rule, roster, eligible) = scene
                val result = PassRules.writtenConsent(rule, roster, eligible, tally)
                val quorate = PassRules.consentQuorate(rule, roster, eligible)
                assertThat(result.carried).isEqualTo(eligible.isNotEmpty() && tally.votesFor == eligible.size && quorate)
                assertThat(result.tie).isFalse()
                assertThat(result.outcome).isNotEqualTo(PassOutcome.NO_QUORUM)
            }
        }

    private companion object {
        const val MAX_ELIGIBLE = 40
    }
}
