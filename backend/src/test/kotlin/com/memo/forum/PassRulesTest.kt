package com.memo.forum

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The pass rules (ADR-0076, design E05 §1.3; test plan T1 `PassRulesTest`): every threshold on every base, abstentions in
 * and out of the base, ties, B = 0, a circulation's quorum of votes, and the written consent with its quorum. The cases
 * are the acceptance criteria of task T1 and the clauses the research cites.
 */
class PassRulesTest {
    private fun rule(
        kind: PassThresholdKind = PassThresholdKind.MAJORITY,
        base: PassBase = PassBase.VOTES_CAST,
        abstentions: Boolean = false,
        numerator: Int? = null,
        denominator: Int? = null,
        count: Int? = null,
        tie: TieRule = TieRule.NOT_CARRIED,
    ) = PassRule(PassThreshold(kind, numerator, denominator, count), base, abstentions, tie)

    private fun tally(
        f: Int,
        a: Int,
        x: Int,
    ) = Tally(f, a, x)

    @Test
    fun `a majority of the votes cast without abstentions - 3-2-2 carries, 3-3-1 is a tie`() {
        val carried = PassRules.evaluate(rule(), tally(3, 2, 2), eligible = 7)
        assertThat(carried.outcome).isEqualTo(PassOutcome.CARRIED)
        assertThat(carried.carried).isTrue()
        assertThat(carried.base).isEqualTo(5)
        assertThat(carried.needed).isEqualTo(3)
        assertThat(carried.tie).isFalse()
        assertThat(carried.reasons).isEmpty()
        assertThat(carried.quorumOfVotes).isNull()

        val tied = PassRules.evaluate(rule(), tally(3, 3, 1), eligible = 7)
        assertThat(tied.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        assertThat(tied.base).isEqualTo(6)
        assertThat(tied.needed).isEqualTo(4)
        assertThat(tied.tie).isTrue()
        assertThat(tied.reasons).containsExactly(PassReason.BELOW_NEEDED, PassReason.TIE)
        // The tie rule does not change the evaluation: the vote module sends a CHAIR_CASTING tie to the chair.
        assertThat(PassRules.evaluate(rule(tie = TieRule.CHAIR_CASTING), tally(3, 3, 1), 7)).isEqualTo(tied)
    }

    @Test
    fun `abstentions in the base make the same votes fall short`() {
        val result = PassRules.evaluate(rule(abstentions = true), tally(3, 2, 2), eligible = 7)
        assertThat(result.base).isEqualTo(7)
        assertThat(result.needed).isEqualTo(4)
        assertThat(result.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        assertThat(result.tie).isFalse()
        assertThat(result.reasons).containsExactly(PassReason.BELOW_NEEDED)
    }

    @Test
    fun `two thirds of the eligible present with seven - 5 carries, 4 does not`() {
        val r = rule(PassThresholdKind.TWO_THIRDS, PassBase.ELIGIBLE_PRESENT)
        val five = PassRules.evaluate(r, tally(5, 1, 0), eligible = 7)
        assertThat(five.outcome).isEqualTo(PassOutcome.CARRIED)
        assertThat(five.needed).isEqualTo(5)
        assertThat(five.base).isEqualTo(7)
        val four = PassRules.evaluate(r, tally(4, 0, 0), eligible = 7)
        assertThat(four.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        assertThat(four.needed).isEqualTo(5)
        // Those who did not vote count against on an eligible base.
        assertThat(four.reasons).containsExactly(PassReason.BELOW_NEEDED)
    }

    @Test
    fun `unanimity of the votes cast with only abstentions is not carried - B is 0`() {
        val result = PassRules.evaluate(rule(PassThresholdKind.UNANIMITY), tally(0, 0, 3), eligible = 3)
        assertThat(result.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        assertThat(result.base).isZero()
        assertThat(result.needed).isEqualTo(1)
        assertThat(result.tie).describedAs("B = 0 is never a tie").isFalse()
        assertThat(result.reasons).containsExactly(PassReason.NO_BASE)
        // With abstentions counted, B = 3 and nobody is for.
        val counted = PassRules.evaluate(rule(PassThresholdKind.UNANIMITY, abstentions = true), tally(0, 0, 3), 3)
        assertThat(counted.base).isEqualTo(3)
        assertThat(counted.reasons).containsExactly(PassReason.BELOW_NEEDED)
        // Unanimity of the votes cast ignores abstentions: 3-0-2 carries.
        assertThat(PassRules.evaluate(rule(PassThresholdKind.UNANIMITY), tally(3, 0, 2), 5).carried).isTrue()
        assertThat(PassRules.evaluate(rule(PassThresholdKind.UNANIMITY), tally(3, 1, 0), 5).carried).isFalse()
    }

    @Test
    fun `nobody eligible or nobody voting never carries`() {
        PassBase.entries.forEach { base ->
            val result = PassRules.evaluate(rule(base = base), Tally(), eligible = 0)
            assertThat(result.outcome).describedAs(base.name).isEqualTo(PassOutcome.NOT_CARRIED)
            assertThat(result.reasons).describedAs(base.name).containsExactly(PassReason.NO_BASE)
        }
        // A fixed count of 1 still needs a base.
        val count = PassRules.evaluate(rule(PassThresholdKind.COUNT, count = 1), Tally(), eligible = 5)
        assertThat(count.carried).isFalse()
    }

    @Test
    fun `each threshold's needed number on each base`() {
        // B = 7 (eligible), 6 (votes cast with abstentions), 4 (votes cast without them).
        val t = tally(2, 2, 2)

        fun needed(
            kind: PassThresholdKind,
            base: PassBase,
            abstentions: Boolean = false,
            n: Int? = null,
            d: Int? = null,
            k: Int? = null,
        ) = PassRules.evaluate(rule(kind, base, abstentions, n, d, k), t, eligible = 7).let { it.base to it.needed }

        assertThat(needed(PassThresholdKind.MAJORITY, PassBase.ELIGIBLE_IN_OFFICE)).isEqualTo(7 to 4)
        assertThat(needed(PassThresholdKind.MAJORITY, PassBase.VOTES_CAST, abstentions = true)).isEqualTo(6 to 4)
        assertThat(needed(PassThresholdKind.MAJORITY, PassBase.VOTES_CAST)).isEqualTo(4 to 3)
        assertThat(needed(PassThresholdKind.TWO_THIRDS, PassBase.ELIGIBLE_PRESENT)).isEqualTo(7 to 5)
        assertThat(needed(PassThresholdKind.TWO_THIRDS, PassBase.VOTES_CAST, abstentions = true)).isEqualTo(6 to 4)
        assertThat(needed(PassThresholdKind.TWO_THIRDS, PassBase.VOTES_CAST)).isEqualTo(4 to 3)
        assertThat(needed(PassThresholdKind.UNANIMITY, PassBase.ELIGIBLE_IN_OFFICE)).isEqualTo(7 to 7)
        assertThat(needed(PassThresholdKind.UNANIMITY, PassBase.VOTES_CAST)).isEqualTo(4 to 4)
        assertThat(needed(PassThresholdKind.FRACTION, PassBase.ELIGIBLE_IN_OFFICE, n = 3, d = 4)).isEqualTo(7 to 6)
        assertThat(needed(PassThresholdKind.FRACTION, PassBase.VOTES_CAST, n = 1, d = 2)).isEqualTo(4 to 2)
        assertThat(needed(PassThresholdKind.FRACTION, PassBase.VOTES_CAST, n = 1, d = 1)).isEqualTo(4 to 4)
        assertThat(needed(PassThresholdKind.COUNT, PassBase.ELIGIBLE_IN_OFFICE, k = 5)).isEqualTo(7 to 5)
        // A count above the base can never be met.
        assertThat(needed(PassThresholdKind.COUNT, PassBase.VOTES_CAST, k = 5)).isEqualTo(4 to 5)
        // Half exactly is not a majority, but is a FRACTION 1/2.
        assertThat(PassRules.evaluate(rule(), tally(2, 2, 0), 4).carried).isFalse()
        assertThat(PassRules.evaluate(rule(PassThresholdKind.FRACTION, numerator = 1, denominator = 2), tally(2, 2, 0), 4).carried)
            .isTrue()
    }

    @Test
    fun `a tie needs as many for as against and at least one each way`() {
        assertThat(PassRules.evaluate(rule(), tally(2, 2, 0), 4).tie).isTrue()
        assertThat(PassRules.evaluate(rule(), tally(2, 1, 0), 4).tie).isFalse()
        // Equal on an eligible base but carried is not a tie: 4-4 under a count of 4.
        assertThat(PassRules.evaluate(rule(PassThresholdKind.COUNT, count = 4), tally(4, 4, 0), 8).tie).isFalse()
        // Not carried with for = against on a base of the eligible is a tie.
        assertThat(PassRules.evaluate(rule(base = PassBase.ELIGIBLE_PRESENT), tally(3, 3, 1), 7).tie).isTrue()
    }

    @Test
    fun `equal votes that one casting vote could not carry are not a tie`() {
        // A majority of nine present needs five: 2-2 with five abstaining is two short.
        val present = PassRules.evaluate(rule(base = PassBase.ELIGIBLE_PRESENT), tally(2, 2, 5), 9)
        assertThat(present.needed).isEqualTo(5)
        assertThat(present.tie).isFalse()
        assertThat(present.reasons).containsExactly(PassReason.BELOW_NEEDED)
        // Two thirds with the abstentions in the base: 3-3-3 needs six.
        val twoThirds = PassRules.evaluate(rule(PassThresholdKind.TWO_THIRDS, abstentions = true), tally(3, 3, 3), 9)
        assertThat(twoThirds.needed).isEqualTo(6)
        assertThat(twoThirds.tie).isFalse()
        // Two thirds of the votes cast, 3-3: four needed, one short; the chair's vote decides it.
        val cast = PassRules.evaluate(rule(PassThresholdKind.TWO_THIRDS), tally(3, 3, 0), 6)
        assertThat(cast.needed).isEqualTo(4)
        assertThat(cast.tie).isTrue()
    }

    @Test
    fun `a circulation short of its quorum of votes has no quorum whatever the votes`() {
        val circular = rule(base = PassBase.ELIGIBLE_IN_OFFICE)
        val majority = QuorumOfVotes()
        // Seven in office: four ballots needed; four for carries.
        val four = PassRules.evaluate(circular, tally(4, 0, 0), eligible = 7, quorumOfVotes = majority)
        assertThat(four.outcome).isEqualTo(PassOutcome.CARRIED)
        assertThat(four.quorumOfVotes).isEqualTo(4)
        // Two ballots: no quorum, even with both for.
        val two = PassRules.evaluate(circular, tally(2, 0, 0), eligible = 7, quorumOfVotes = majority)
        assertThat(two.outcome).isEqualTo(PassOutcome.NO_QUORUM)
        assertThat(two.carried).isFalse()
        assertThat(two.reasons).containsExactly(PassReason.NO_QUORUM_OF_VOTES, PassReason.BELOW_NEEDED)
        // Abstentions count as returned ballots, and a no-quorum result is never a tie.
        val abstaining = PassRules.evaluate(rule(), tally(1, 1, 2), eligible = 7, quorumOfVotes = majority)
        assertThat(abstaining.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        assertThat(abstaining.tie).isTrue()
        val short = PassRules.evaluate(rule(), tally(1, 1, 0), eligible = 7, quorumOfVotes = majority)
        assertThat(short.outcome).isEqualTo(PassOutcome.NO_QUORUM)
        assertThat(short.tie).isFalse()
        // The minimum applies above the threshold; a fraction rounds up; a count is the count.
        assertThat(PassRules.evaluate(rule(), tally(1, 0, 0), 1, QuorumOfVotes(minimum = 2)).outcome).isEqualTo(PassOutcome.NO_QUORUM)
        val third = QuorumOfVotes(QuorumThreshold(ThresholdKind.FRACTION, numerator = 1, denominator = 3))
        assertThat(PassRules.evaluate(rule(), tally(3, 0, 0), 7, third).quorumOfVotes).isEqualTo(3)
        val count = QuorumOfVotes(QuorumThreshold(ThresholdKind.COUNT, count = 5))
        assertThat(PassRules.evaluate(rule(), tally(4, 0, 0), 7, count).outcome).isEqualTo(PassOutcome.NO_QUORUM)
    }

    @Test
    fun `a written consent needs every eligible seat and a quorum of them`() {
        val roster = (1..7).map { QuorumSeat(UUID(0, it.toLong()), ForumRole.MEMBER, voting = true) }
        val quorum = QuorumRule() // A majority of seven: 4.
        val five = roster.take(5).map { it.memberId }.toSet()
        val carried = PassRules.writtenConsent(quorum, roster, five, tally(5, 0, 0))
        assertThat(carried.outcome).isEqualTo(PassOutcome.CARRIED)
        assertThat(carried.base).isEqualTo(5)
        assertThat(carried.needed).isEqualTo(5)

        val oneRefuses = PassRules.writtenConsent(quorum, roster, five, tally(4, 1, 0))
        assertThat(oneRefuses.outcome).isEqualTo(PassOutcome.NOT_CARRIED)
        assertThat(oneRefuses.reasons).containsExactly(PassReason.NOT_UNANIMOUS)
        assertThat(PassRules.writtenConsent(quorum, roster, five, tally(4, 0, 0)).reasons).containsExactly(PassReason.NOT_UNANIMOUS)

        // Three eligible cannot form a quorum of four: refused before circulating, and never carried.
        val three = roster.take(3).map { it.memberId }.toSet()
        assertThat(PassRules.consentQuorate(quorum, roster, three)).isFalse()
        assertThat(PassRules.consentQuorate(quorum, roster, five)).isTrue()
        assertThat(PassRules.writtenConsent(quorum, roster, three, tally(3, 0, 0)).reasons).containsExactly(PassReason.NOT_QUORATE)

        // Nobody eligible.
        assertThat(PassRules.writtenConsent(quorum, roster, emptySet(), Tally()).reasons)
            .containsExactly(PassReason.NO_BASE, PassReason.NOT_QUORATE)
        // A required role must be among the eligible.
        val chair = QuorumSeat(UUID(0, 99), ForumRole.CHAIR, voting = true)
        val withChair = QuorumRule(required = listOf(listOf(ForumRole.CHAIR)))
        assertThat(PassRules.consentQuorate(withChair, roster + chair, five)).isFalse()
        assertThat(PassRules.consentQuorate(withChair, roster + chair, five + chair.memberId)).isTrue()
        assertThatThrownBy { PassRules.writtenConsent(quorum, roster, five, tally(4, 0, 1)) }
            .isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun `counts that cannot be are refused`() {
        assertThatThrownBy { PassRules.evaluate(rule(), tally(-1, 0, 0), 3) }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { PassRules.evaluate(rule(), tally(2, 2, 0), 3) }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { PassRules.evaluate(rule(), Tally(), -1) }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { PassRules.evaluate(rule(), tally(Int.MAX_VALUE, Int.MAX_VALUE, 0), Int.MAX_VALUE) }
            .isInstanceOf(IllegalArgumentException::class.java)
        // The largest counts evaluate without overflow.
        val big = PassRules.evaluate(rule(PassThresholdKind.TWO_THIRDS, PassBase.ELIGIBLE_IN_OFFICE), tally(0, 0, 0), Int.MAX_VALUE)
        assertThat(big.needed).isEqualTo(1_431_655_765)
    }
}
