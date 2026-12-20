package com.memo.forum

import com.memo.common.web.FieldProblem
import io.swagger.v3.oas.annotations.media.Schema

/** Whether a committee's votes may be secret (ADR-0076): never, or when the secretary chooses it for a motion. */
enum class SecretBallot { NEVER, ALLOWED }

/**
 * A committee type's voting policy (ADR-0076, design E05 §1.3), part of each type version and reviewed with it
 * (maker-checker); each vote copies its rule from the version its meeting pinned when it opens, so a later change never
 * alters a vote. A version stored before it existed reads as the defaults: meetings carry by a majority of the votes cast
 * without abstentions; circulars by a majority of the eligible in office (Companies Act 2013 s.175); written consent off;
 * secret ballot never; a fresh second factor to vote.
 *
 * Written consent's rule is fixed and not here: every eligible seat consents, and those seats form a quorum
 * ([PassRules.writtenConsent]).
 */
data class VotingPolicy(
    /** The rule for votes in a meeting; its [PassRule.tie] says whether the chair has a casting vote (L3, default off). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meeting: PassRule = PassRule(),
    /** The rule for circular resolutions and approvals between meetings: never ELIGIBLE_PRESENT, never a casting vote. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val circular: PassRule = DEFAULT_CIRCULAR,
    /** The ballots a circulation needs returned, against the eligible in office; short of it, NO_QUORUM. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val quorumOfVotes: QuorumOfVotes = QuorumOfVotes(),
    /** Whether circular resolutions may be circulated. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val circularResolutions: Boolean = true,
    /** Whether approvals may be circulated. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val approvals: Boolean = true,
    /** Whether written consents may be circulated (model articles art 8, DGCL §141(f)). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val writtenConsent: Boolean = false,
    /** A circulation's deadline when the secretary does not change it, in days: 1 to [maxDeadlineDays]. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val deadlineDays: Int = DEFAULT_DEADLINE_DAYS,
    /** The longest deadline a circulation may have, in days: 1 to 30. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val maxDeadlineDays: Int = MAX_DEADLINE_DAYS,
    /** Those who have not voted are reminded this many hours before a circulation's deadline: 1 to 168, or 0 (off). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val reminderHours: Int = DEFAULT_REMINDER_HOURS,
    /** Casting a ballot needs a fresh second factor (ADR-0036's approval window). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val stepUpToVote: Boolean = true,
    /** The secretary may record an open ballot for a member (a show of hands, phone, email or paper). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val onBehalf: Boolean = true,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val secretBallot: SecretBallot = SecretBallot.NEVER,
) {
    companion object {
        const val DEFAULT_DEADLINE_DAYS = 7
        const val MAX_DEADLINE_DAYS = 30
        const val DEFAULT_REMINDER_HOURS = 24
        const val MAX_REMINDER_HOURS = 168

        /** A rule given 0 hours is off. */
        const val OFF = 0

        /** Circulars carry by a majority of the eligible in office (s.175). */
        val DEFAULT_CIRCULAR = PassRule(base = PassBase.ELIGIBLE_IN_OFFICE)

        /** Boards may also act by written consent (model articles art 8, DGCL §141(f)); the rest is the defaults. */
        val BOARD = VotingPolicy(writtenConsent = true)
    }
}

/**
 * The voting policy's own checks (design E05 §1.3), under `voting/…`: each threshold's numbers in range, the circular
 * rule without a base or a tie rule a circulation cannot have, the quorum of votes, the deadlines and the reminder.
 */
object VotingChecks {
    const val AT = "voting"
    const val MAX_NUMBER = 100
    const val MAX_DENOMINATOR = 10

    fun problems(policy: VotingPolicy): List<FieldProblem> =
        ruleProblems(policy.meeting, "$AT/meeting") + ruleProblems(policy.circular, "$AT/circular") +
            circularProblems(policy) + quorumOfVotesProblems(policy.quorumOfVotes) + timeProblems(policy)

    /** A pass rule's own problems under [at]: a fraction or a number in range. */
    fun ruleProblems(
        rule: PassRule,
        at: String,
    ): List<FieldProblem> {
        val t = rule.threshold
        return listOfNotNull(
            when (t.kind) {
                PassThresholdKind.FRACTION -> fraction("$at/threshold").takeUnless { validFraction(t.numerator, t.denominator) }
                PassThresholdKind.COUNT -> number("$at/threshold/count").takeUnless { inRange(t.count) }
                else -> null
            },
        )
    }

    /** A circulation has nobody present and closes by itself, so neither ELIGIBLE_PRESENT nor a casting vote applies. */
    private fun circularProblems(policy: VotingPolicy): List<FieldProblem> =
        listOfNotNull(
            FieldProblem("$AT/circular/base", "NOT_FOR_CIRCULARS", "Votes cast or the eligible in office.").takeIf {
                policy.circular.base == PassBase.ELIGIBLE_PRESENT
            },
            FieldProblem("$AT/circular/tie", "NOT_FOR_CIRCULARS", "A circulation has no casting vote.").takeIf {
                policy.circular.tie == TieRule.CHAIR_CASTING
            },
        )

    /** A circulation's quorum of votes, under `voting/quorumOfVotes`. */
    fun quorumOfVotesProblems(quorum: QuorumOfVotes): List<FieldProblem> {
        val t = quorum.threshold
        return listOfNotNull(
            when (t.kind) {
                ThresholdKind.MAJORITY -> null
                ThresholdKind.FRACTION -> fraction("$AT/quorumOfVotes/threshold").takeUnless { validFraction(t.numerator, t.denominator) }
                ThresholdKind.COUNT -> number("$AT/quorumOfVotes/threshold/count").takeUnless { inRange(t.count) }
            },
            number("$AT/quorumOfVotes/minimum").takeUnless { inRange(quorum.minimum) },
        )
    }

    private fun timeProblems(policy: VotingPolicy): List<FieldProblem> {
        val days = 1..VotingPolicy.MAX_DEADLINE_DAYS
        val hours = policy.reminderHours
        return listOfNotNull(
            FieldProblem("$AT/maxDeadlineDays", "RANGE", "1 to ${VotingPolicy.MAX_DEADLINE_DAYS} days.").takeUnless {
                policy.maxDeadlineDays in days
            },
            FieldProblem("$AT/deadlineDays", "RANGE", "1 day to the longest deadline.").takeUnless {
                policy.deadlineDays in days && policy.deadlineDays <= policy.maxDeadlineDays
            },
            FieldProblem("$AT/reminderHours", "RANGE", "1 to ${VotingPolicy.MAX_REMINDER_HOURS} hours, or 0 for off.").takeUnless {
                hours == VotingPolicy.OFF || hours in 1..VotingPolicy.MAX_REMINDER_HOURS
            },
        )
    }

    private fun fraction(field: String) = FieldProblem(field, "RANGE", "A fraction from 1/$MAX_DENOMINATOR to 1/1.")

    private fun number(field: String) = FieldProblem(field, "RANGE", "1 to $MAX_NUMBER.")

    private fun validFraction(
        n: Int?,
        d: Int?,
    ): Boolean = n != null && d != null && d in 1..MAX_DENOMINATOR && n in 1..d

    private fun inRange(value: Int?): Boolean = value != null && value in 1..MAX_NUMBER
}
