package com.memo.forum

import com.code_intelligence.jazzer.api.FuzzedDataProvider
import com.code_intelligence.jazzer.junit.FuzzTest
import tools.jackson.core.JacksonException
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.kotlinModule
import java.util.UUID

/**
 * Fuzz target for the voting policy and the pass rules (ADR-0076; test plan T1 `VotingPolicyFuzz`, threat T6): policy JSON
 * as an administrator might send it, through the checks, then each rule the checks pass evaluated on fuzzed tallies. In
 * the PR stage it replays its stored inputs; the nightly stage fuzzes it for a few minutes (`JAZZER_FUZZ=1`). It fails
 * when anything but a refusal leaves the reader, the checks or the evaluator, and when a result breaks its invariants:
 * `1 ≤ needed ≤ max(B, k)`, carried only with `B ≥ 1` and enough for, a tie only when not carried with for = against ≥ 1,
 * NO_QUORUM only for a circulation short of ballots, and one more vote for never undoing a carried motion.
 */
class VotingPolicyFuzz {
    private val json = JsonMapper.builder().addModule(kotlinModule()).build()

    @FuzzTest(maxDuration = "5m")
    fun policy(data: FuzzedDataProvider) {
        val eligible = data.consumeInt(0, MAX_ELIGIBLE)
        val votesFor = data.consumeInt(0, eligible)
        val against = data.consumeInt(0, eligible - votesFor)
        val abstain = data.consumeInt(0, eligible - votesFor - against)
        val raw = Tally(data.consumeInt(), data.consumeInt(), data.consumeInt())
        val rawEligible = data.consumeInt()
        val text = data.consumeRemainingAsAsciiString()
        val policy =
            try {
                json.readValue(text, VotingPolicy::class.java)
            } catch (_: JacksonException) {
                return
            }
        val problems = VotingChecks.problems(policy)
        check(problems.all { it.field.startsWith("${VotingChecks.AT}/") && it.code.isNotBlank() }) { "fields under voting/" }
        if (problems.isNotEmpty()) return

        val tally = Tally(votesFor, against, abstain)
        listOf(policy.meeting to null, policy.circular to policy.quorumOfVotes).forEach { (rule, quorum) ->
            invariants(rule, tally, eligible, quorum)
            // Counts that cannot be are refused, never mis-evaluated.
            try {
                PassRules.evaluate(rule, raw, rawEligible, quorum)
            } catch (_: IllegalArgumentException) {
                // A refusal.
            }
        }
        consent(tally.copy(votesAbstain = 0), eligible)
    }

    private fun invariants(
        rule: PassRule,
        tally: Tally,
        eligible: Int,
        quorum: QuorumOfVotes?,
    ) {
        val result = PassRules.evaluate(rule, tally, eligible, quorum)
        val k = rule.threshold.count.takeIf { rule.threshold.kind == PassThresholdKind.COUNT } ?: 0
        check(result.base == PassRules.base(rule, tally, eligible)) { "base" }
        check(result.needed >= 1 && result.needed <= maxOf(result.base, k, 1)) { "1 <= needed <= max(B, k)" }
        check(!result.carried || (result.base >= 1 && tally.votesFor >= result.needed)) { "carried with enough for" }
        check(!result.tie || (!result.carried && tally.votesFor >= 1 && tally.votesFor == tally.votesAgainst)) { "tie" }
        check(result.outcome != PassOutcome.NO_QUORUM || (quorum != null && tally.ballots() < checkNotNull(result.quorumOfVotes))) {
            "no quorum only short of ballots"
        }
        check(result.carried == result.reasons.isEmpty()) { "reasons exactly when not carried" }
        // One more vote for, from someone who did not vote, never undoes a carried motion.
        if (result.carried && tally.ballots() < eligible) {
            check(PassRules.evaluate(rule, tally.copy(votesFor = tally.votesFor + 1), eligible, quorum).carried) { "monotonic in for" }
        }
    }

    private fun consent(
        tally: Tally,
        eligible: Int,
    ) {
        val roster = (0 until eligible).map { QuorumSeat(UUID(0, it.toLong()), ForumRole.MEMBER, voting = true) }
        val result = PassRules.writtenConsent(QuorumRule(), roster, roster.map { it.memberId }.toSet(), tally)
        check(result.carried == (eligible >= 2 && tally.votesFor == eligible)) { "consent: every eligible seat, and a quorum" }
    }

    private companion object {
        const val MAX_ELIGIBLE = 120
    }
}
