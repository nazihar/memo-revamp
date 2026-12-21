package com.memo.forum

import io.swagger.v3.oas.annotations.media.Schema
import java.util.UUID

/** How much of the base a motion needs (ADR-0076). */
enum class PassThresholdKind {
    /** More than half: `floor(B/2)+1`. */
    MAJORITY,

    /** At least two thirds: `ceil(2B/3)`. */
    TWO_THIRDS,

    /** All of the base. */
    UNANIMITY,

    /** At least `ceil(B·n/d)`, with `0 < n/d ≤ 1`. */
    FRACTION,

    /** A fixed number of votes for (n-of-m). */
    COUNT,
}

/** A pass rule's threshold: [numerator] and [denominator] for FRACTION, [count] for COUNT. */
data class PassThreshold(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: PassThresholdKind = PassThresholdKind.MAJORITY,
    val numerator: Int? = null,
    val denominator: Int? = null,
    val count: Int? = null,
)

/** What the threshold is taken of (ADR-0076). */
enum class PassBase {
    /** The votes for and against, with the abstentions when [PassRule.abstentionsInBase]. */
    VOTES_CAST,

    /** The eligible voters present (a meeting): the eligible seats at close plus every seat that voted. */
    ELIGIBLE_PRESENT,

    /** The eligible voters in office (a circulation, or a charter that counts the whole committee). */
    ELIGIBLE_IN_OFFICE,
}

/** What a tie does (ADR-0076, L3): nothing, or it goes to the chair's casting vote (model articles art 13). */
enum class TieRule { NOT_CARRIED, CHAIR_CASTING }

/** A committee type's pass rule (ADR-0076): copied into each vote when it opens. */
data class PassRule(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val threshold: PassThreshold = PassThreshold(),
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val base: PassBase = PassBase.VOTES_CAST,
    /** Whether abstentions count in a VOTES_CAST base (Robert's Rules: they do not). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val abstentionsInBase: Boolean = false,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val tie: TieRule = TieRule.NOT_CARRIED,
)

/**
 * The quorum of votes a circulation needs (ADR-0076): ballots returned, abstentions included, against the eligible in
 * office, at least [minimum]. The threshold is the quorum's own (more than half, a fraction rounded up, or a number).
 */
data class QuorumOfVotes(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val threshold: QuorumThreshold = QuorumThreshold(),
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val minimum: Int = 1,
)

/** The ballots of a vote, counted. */
data class Tally(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesFor: Int = 0,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesAgainst: Int = 0,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesAbstain: Int = 0,
) {
    /** Every ballot returned, abstentions included. */
    fun ballots(): Int = votesFor + votesAgainst + votesAbstain
}

/** A vote's result (ADR-0076, design §1.1). */
enum class PassOutcome { CARRIED, NOT_CARRIED, NO_QUORUM }

/** Why a motion did not carry; empty when it did. */
enum class PassReason {
    /** The base is 0: nobody it counts voted, or nobody is eligible. */
    NO_BASE,

    /** Fewer votes for than needed. */
    BELOW_NEEDED,

    /** Not carried, with as many for as against (at least one each), one vote short of the votes needed. */
    TIE,

    /** A circulation's ballots fell short of its quorum of votes. */
    NO_QUORUM_OF_VOTES,

    /** A written consent: someone eligible did not consent. */
    NOT_UNANIMOUS,

    /** A written consent: the eligible seats would not form a quorum. */
    NOT_QUORATE,
}

data class PassResult(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val outcome: PassOutcome,
    /** B: what the threshold was taken of. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val base: Int,
    /** The votes for needed, at least 1. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val needed: Int,
    /**
     * Not carried with as many for as against (at least one), and one vote short of [needed], so that one casting vote can
     * decide it; with [TieRule.CHAIR_CASTING] the chair may (design §1.3).
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val tie: Boolean,
    /** The ballots a circulation needed (its quorum of votes); null for a meeting's vote. */
    val quorumOfVotes: Int? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val reasons: List<PassReason> = emptyList(),
) {
    val carried: Boolean get() = outcome == PassOutcome.CARRIED
}

/**
 * Pass rules (ADR-0076, design §1.3): pure and deterministic, beside [Quorum]. The vote module counts the ballots and
 * the eligible; this answers what was needed and whether it carried. Counts that cannot be (negative, or more ballots than
 * eligible) are refused with [IllegalArgumentException]; nothing else throws.
 */
object PassRules {
    /**
     * [tally] under [rule] with [eligible] voters (the eligible seats at close plus every seat that voted). A circulation
     * passes its [quorumOfVotes]; short of it, the result is NO_QUORUM whatever the votes.
     */
    fun evaluate(
        rule: PassRule,
        tally: Tally,
        eligible: Int,
        quorumOfVotes: QuorumOfVotes? = null,
    ): PassResult {
        requireCounts(tally, eligible)
        val base = base(rule, tally, eligible)
        val needed = needed(rule.threshold, base)
        val ballotsNeeded = quorumOfVotes?.let { maxOf(it.minimum, Quorum.threshold(it.threshold, eligible)) }
        val noQuorum = ballotsNeeded != null && tally.ballots() < ballotsNeeded
        val carried = !noQuorum && base >= 1 && tally.votesFor >= needed
        // B = 0 is never a tie: with nobody for, there is nothing for the chair to decide. Nor is a result one casting vote
        // could not carry (two thirds of a base with many abstaining, say): only one vote short of what is needed is a tie.
        val tie =
            !noQuorum && !carried && tally.votesFor >= 1 && tally.votesFor == tally.votesAgainst && tally.votesFor + 1 >= needed
        val reasons =
            listOfNotNull(
                PassReason.NO_QUORUM_OF_VOTES.takeIf { noQuorum },
                PassReason.NO_BASE.takeIf { base < 1 },
                PassReason.BELOW_NEEDED.takeIf { base >= 1 && tally.votesFor < needed },
                PassReason.TIE.takeIf { tie },
            )
        val outcome =
            when {
                noQuorum -> PassOutcome.NO_QUORUM
                carried -> PassOutcome.CARRIED
                else -> PassOutcome.NOT_CARRIED
            }
        return PassResult(outcome, base, needed, tie, ballotsNeeded, reasons)
    }

    /**
     * A written consent (ADR-0076): carried when every eligible seat consents, at least one is eligible, and the eligible
     * seats would be quorate under the type's [quorum] with all of them present. [roster] is the members in office, as the
     * quorum counts them; [eligible] the seats that may consent. Consents have no abstentions.
     */
    fun writtenConsent(
        quorum: QuorumRule,
        roster: List<QuorumSeat>,
        eligible: Set<UUID>,
        tally: Tally,
    ): PassResult {
        require(tally.votesAbstain == 0) { "a written consent has no abstentions" }
        requireCounts(tally, eligible.size)
        val e = eligible.size
        val quorate = consentQuorate(quorum, roster, eligible)
        val reasons =
            listOfNotNull(
                PassReason.NO_BASE.takeIf { e < 1 },
                PassReason.NOT_QUORATE.takeUnless { quorate },
                PassReason.NOT_UNANIMOUS.takeIf { e >= 1 && tally.votesFor < e },
            )
        val outcome = if (reasons.isEmpty()) PassOutcome.CARRIED else PassOutcome.NOT_CARRIED
        return PassResult(outcome, e, maxOf(1, e), tie = false, reasons = reasons)
    }

    /** Whether the [eligible] seats, all present, would form a quorum of [roster] under [quorum] (checked before circulating). */
    fun consentQuorate(
        quorum: QuorumRule,
        roster: List<QuorumSeat>,
        eligible: Set<UUID>,
    ): Boolean =
        Quorum.evaluate(quorum, roster, roster.filter { it.memberId in eligible }.associate { it.memberId to QuorumPresence() }).quorate

    /** B (design §1.3): the votes cast (abstentions only when the rule says), or the eligible. */
    fun base(
        rule: PassRule,
        tally: Tally,
        eligible: Int,
    ): Int =
        when (rule.base) {
            PassBase.VOTES_CAST -> tally.votesFor + tally.votesAgainst + if (rule.abstentionsInBase) tally.votesAbstain else 0
            PassBase.ELIGIBLE_PRESENT, PassBase.ELIGIBLE_IN_OFFICE -> eligible
        }

    /** The votes for that [threshold] asks of [base], at least 1. */
    fun needed(
        threshold: PassThreshold,
        base: Int,
    ): Int {
        val b = base.toLong()
        val needed =
            when (threshold.kind) {
                PassThresholdKind.MAJORITY -> b / 2 + 1
                PassThresholdKind.TWO_THIRDS -> ceil(2 * b, 3)
                PassThresholdKind.UNANIMITY -> b
                PassThresholdKind.FRACTION -> ceil(b * (threshold.numerator ?: 1), maxOf(1, threshold.denominator ?: 1).toLong())
                PassThresholdKind.COUNT -> (threshold.count ?: 1).toLong()
            }
        return needed.coerceIn(1L, Int.MAX_VALUE.toLong()).toInt()
    }

    private fun ceil(
        a: Long,
        b: Long,
    ): Long = Math.floorDiv(a + b - 1, b)

    private fun requireCounts(
        tally: Tally,
        eligible: Int,
    ) {
        require(tally.votesFor >= 0 && tally.votesAgainst >= 0 && tally.votesAbstain >= 0) { "counts are never negative" }
        require(eligible >= 0) { "the eligible are never negative" }
        require(tally.votesFor.toLong() + tally.votesAgainst + tally.votesAbstain <= eligible) { "more ballots than eligible" }
    }
}
