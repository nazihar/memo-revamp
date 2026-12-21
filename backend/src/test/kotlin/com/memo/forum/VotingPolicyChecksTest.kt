package com.memo.forum

import com.memo.forum.internal.ForumTypePreset
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.kotlinModule

/**
 * A committee type's voting policy (ADR-0076, design E05 §1.3; test plan T1 `VotingPolicyChecksTest`): the defaults, each
 * threshold's numbers at their edges for both rules, what a circulation's rule cannot be, the quorum of votes, the
 * deadlines and the reminder; every choice round-trips as JSON; missing fields read as the defaults; and the presets.
 */
class VotingPolicyChecksTest {
    private val json = JsonMapper.builder().addModule(kotlinModule()).build()

    private fun problems(policy: VotingPolicy) = VotingChecks.problems(policy).map { "${it.field}:${it.code}" }

    private fun meeting(threshold: PassThreshold) = VotingPolicy(meeting = PassRule(threshold))

    @Test
    fun `the defaults pass and are the ADR's`() {
        val policy = VotingPolicy()
        assertThat(problems(policy)).isEmpty()
        assertThat(policy.meeting)
            .isEqualTo(PassRule(PassThreshold(PassThresholdKind.MAJORITY), PassBase.VOTES_CAST, false, TieRule.NOT_CARRIED))
        assertThat(policy.circular).isEqualTo(PassRule(PassThreshold(PassThresholdKind.MAJORITY), PassBase.ELIGIBLE_IN_OFFICE))
        assertThat(policy.quorumOfVotes).isEqualTo(QuorumOfVotes(QuorumThreshold(ThresholdKind.MAJORITY), minimum = 1))
        assertThat(policy.circularResolutions).isTrue()
        assertThat(policy.approvals).isTrue()
        assertThat(policy.writtenConsent).isFalse()
        assertThat(policy.deadlineDays).isEqualTo(7)
        assertThat(policy.maxDeadlineDays).isEqualTo(30)
        assertThat(policy.reminderHours).isEqualTo(24)
        assertThat(policy.stepUpToVote).isTrue()
        assertThat(policy.onBehalf).isTrue()
        assertThat(policy.secretBallot).isEqualTo(SecretBallot.NEVER)
    }

    @Test
    fun `a fraction is from one tenth to one, a count from 1 to 100, on either rule`() {
        fun fraction(
            n: Int?,
            d: Int?,
        ) = PassThreshold(PassThresholdKind.FRACTION, numerator = n, denominator = d)
        assertThat(problems(meeting(fraction(0, 3)))).containsExactly("voting/meeting/threshold:RANGE")
        assertThat(problems(meeting(fraction(4, 3)))).containsExactly("voting/meeting/threshold:RANGE")
        assertThat(problems(meeting(fraction(1, 11)))).containsExactly("voting/meeting/threshold:RANGE")
        assertThat(problems(meeting(fraction(1, 0)))).containsExactly("voting/meeting/threshold:RANGE")
        assertThat(problems(meeting(fraction(null, 3)))).containsExactly("voting/meeting/threshold:RANGE")
        assertThat(problems(meeting(fraction(2, null)))).containsExactly("voting/meeting/threshold:RANGE")
        assertThat(problems(meeting(fraction(1, 10)))).isEmpty()
        assertThat(problems(meeting(fraction(3, 3)))).isEmpty()
        assertThat(problems(meeting(fraction(3, 4)))).isEmpty()

        fun count(k: Int?) = PassThreshold(PassThresholdKind.COUNT, count = k)
        assertThat(problems(meeting(count(0)))).containsExactly("voting/meeting/threshold/count:RANGE")
        assertThat(problems(meeting(count(101)))).containsExactly("voting/meeting/threshold/count:RANGE")
        assertThat(problems(meeting(count(null)))).containsExactly("voting/meeting/threshold/count:RANGE")
        assertThat(problems(meeting(count(1)))).isEmpty()
        assertThat(problems(meeting(count(100)))).isEmpty()

        val circular = PassRule(fraction(0, 3), PassBase.ELIGIBLE_IN_OFFICE)
        assertThat(problems(VotingPolicy(circular = circular))).containsExactly("voting/circular/threshold:RANGE")
        // The numbers of a threshold that does not use them are not read.
        PassThresholdKind.entries.filter { it != PassThresholdKind.FRACTION && it != PassThresholdKind.COUNT }.forEach {
            assertThat(problems(meeting(PassThreshold(it, numerator = 0, denominator = 0, count = 0)))).describedAs(it.name).isEmpty()
        }
    }

    @Test
    fun `a circulation's rule has no eligible present and no casting vote, a meeting's may`() {
        val present = VotingPolicy(circular = PassRule(base = PassBase.ELIGIBLE_PRESENT))
        assertThat(problems(present)).containsExactly("voting/circular/base:NOT_FOR_CIRCULARS")
        val casting = VotingPolicy(circular = PassRule(base = PassBase.ELIGIBLE_IN_OFFICE, tie = TieRule.CHAIR_CASTING))
        assertThat(problems(casting)).containsExactly("voting/circular/tie:NOT_FOR_CIRCULARS")
        assertThat(problems(VotingPolicy(circular = PassRule(base = PassBase.VOTES_CAST, abstentionsInBase = true)))).isEmpty()
        PassBase.entries.forEach { base ->
            TieRule.entries.forEach { tie ->
                assertThat(problems(VotingPolicy(meeting = PassRule(base = base, tie = tie)))).describedAs("$base $tie").isEmpty()
            }
        }
    }

    @Test
    fun `the quorum of votes, the deadlines and the reminder are checked at their edges`() {
        fun quorum(
            threshold: QuorumThreshold = QuorumThreshold(),
            minimum: Int = 1,
        ) = problems(VotingPolicy(quorumOfVotes = QuorumOfVotes(threshold, minimum)))
        assertThat(quorum(minimum = 0)).containsExactly("voting/quorumOfVotes/minimum:RANGE")
        assertThat(quorum(minimum = 101)).containsExactly("voting/quorumOfVotes/minimum:RANGE")
        assertThat(quorum(minimum = 100)).isEmpty()
        assertThat(quorum(QuorumThreshold(ThresholdKind.FRACTION, 0, 2))).containsExactly("voting/quorumOfVotes/threshold:RANGE")
        assertThat(quorum(QuorumThreshold(ThresholdKind.FRACTION, 2, 3))).isEmpty()
        assertThat(quorum(QuorumThreshold(ThresholdKind.COUNT, count = 0))).containsExactly("voting/quorumOfVotes/threshold/count:RANGE")
        assertThat(quorum(QuorumThreshold(ThresholdKind.COUNT, count = 3))).isEmpty()

        assertThat(problems(VotingPolicy(deadlineDays = 0))).containsExactly("voting/deadlineDays:RANGE")
        assertThat(problems(VotingPolicy(deadlineDays = 1))).isEmpty()
        assertThat(problems(VotingPolicy(deadlineDays = 30))).isEmpty()
        assertThat(problems(VotingPolicy(deadlineDays = 31))).containsExactly("voting/deadlineDays:RANGE")
        assertThat(problems(VotingPolicy(deadlineDays = 10, maxDeadlineDays = 9))).containsExactly("voting/deadlineDays:RANGE")
        assertThat(problems(VotingPolicy(deadlineDays = 1, maxDeadlineDays = 1))).isEmpty()
        assertThat(problems(VotingPolicy(deadlineDays = 1, maxDeadlineDays = 0))).containsExactly(
            "voting/maxDeadlineDays:RANGE",
            "voting/deadlineDays:RANGE",
        )
        assertThat(problems(VotingPolicy(maxDeadlineDays = 31))).containsExactly("voting/maxDeadlineDays:RANGE")

        assertThat(problems(VotingPolicy(reminderHours = 0))).describedAs("off").isEmpty()
        assertThat(problems(VotingPolicy(reminderHours = 1))).isEmpty()
        assertThat(problems(VotingPolicy(reminderHours = 168))).isEmpty()
        assertThat(problems(VotingPolicy(reminderHours = 169))).containsExactly("voting/reminderHours:RANGE")
        assertThat(problems(VotingPolicy(reminderHours = -1))).containsExactly("voting/reminderHours:RANGE")
    }

    @Test
    fun `several problems are all named`() {
        val policy =
            VotingPolicy(
                meeting = PassRule(PassThreshold(PassThresholdKind.COUNT, count = 0)),
                circular = PassRule(base = PassBase.ELIGIBLE_PRESENT, tie = TieRule.CHAIR_CASTING),
                quorumOfVotes = QuorumOfVotes(minimum = 0),
                reminderHours = 500,
            )
        assertThat(problems(policy)).containsExactly(
            "voting/meeting/threshold/count:RANGE",
            "voting/circular/base:NOT_FOR_CIRCULARS",
            "voting/circular/tie:NOT_FOR_CIRCULARS",
            "voting/quorumOfVotes/minimum:RANGE",
            "voting/reminderHours:RANGE",
        )
    }

    @Test
    fun `every choice round-trips as JSON, and missing fields read as the defaults`() {
        val choices =
            PassThresholdKind.entries.flatMap { kind ->
                SecretBallot.entries.map { secret ->
                    VotingPolicy(
                        meeting = PassRule(PassThreshold(kind, 2, 3, 4), PassBase.ELIGIBLE_PRESENT, true, TieRule.CHAIR_CASTING),
                        secretBallot = secret,
                        writtenConsent = true,
                        stepUpToVote = false,
                    )
                }
            }
        choices.forEach { policy ->
            assertThat(problems(policy)).isEmpty()
            assertThat(json.readValue(json.writeValueAsString(policy), VotingPolicy::class.java)).isEqualTo(policy)
        }
        assertThat(json.readValue("{}", VotingPolicy::class.java)).isEqualTo(VotingPolicy())
        assertThat(json.readValue("""{"secretBallot":"ALLOWED","meeting":{"tie":"CHAIR_CASTING"}}""", VotingPolicy::class.java))
            .isEqualTo(VotingPolicy(meeting = PassRule(tie = TieRule.CHAIR_CASTING), secretBallot = SecretBallot.ALLOWED))
    }

    @Test
    fun `a board may act by written consent, the other presets use the defaults`() {
        assertThat(ForumTypePreset.BOARD.settings.voting).isEqualTo(VotingPolicy(writtenConsent = true))
        listOf(ForumTypePreset.BOARD_COMMITTEE, ForumTypePreset.BOARD_AUDIT_COMMITTEE, ForumTypePreset.MANAGEMENT_COMMITTEE).forEach {
            assertThat(it.settings.voting).describedAs(it.name).isEqualTo(VotingPolicy())
        }
        ForumTypePreset.entries.forEach { assertThat(problems(it.settings.voting)).describedAs(it.name).isEmpty() }
    }
}
