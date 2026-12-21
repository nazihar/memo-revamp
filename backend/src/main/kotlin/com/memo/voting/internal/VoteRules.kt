package com.memo.voting.internal

import com.memo.common.web.FieldProblem
import com.memo.common.web.RefusedException
import com.memo.forum.Outcome
import com.memo.forum.OutcomeKind
import java.time.LocalDate

/** A motion as the secretary writes it (design §3): checked against the pinned type version's outcomes. */
data class MotionInput(
    /** The motion, up to 4,000 characters; required when the carried outcome is marked as a resolution. */
    val motionText: String? = null,
    val carriedOutcome: OutcomeKind? = null,
    /** 0 to 20 lines of 1 to 1,000 characters; at least one for APPROVED_WITH_CONDITIONS. */
    val conditions: List<String> = emptyList(),
    val validUntil: LocalDate? = null,
    val notCarried: NotCarried = NotCarried.NO_DECISION,
    val secret: Boolean = false,
)

/** What is done to a vote (design §1.4). */
enum class VoteAction {
    /** The secretary edits the motion. */
    EDIT,
    OPEN,

    /** Closed, and the result stands. */
    CLOSE,

    /** Closed on a tie the chair may decide (T4). */
    CLOSE_TIED,

    /** The chair's casting vote (T4). */
    CASTING,
    CANCEL,

    /** A ballot: the vote stays open. */
    CAST,
}

/**
 * A vote's rules (design §1.4), pure: the state machine with its refusal codes, and the motion's checks. Anything that is
 * not a transition of the diagram is refused with the code the design gives it.
 */
object VoteRules {
    const val MAX_TEXT = 4_000
    const val MAX_CONDITIONS = 20
    const val MAX_CONDITION = 1_000
    const val MAX_REASON = 500

    /** What a carried motion may decide: an approval (with or without conditions) or noting. */
    val CARRIED = setOf(OutcomeKind.APPROVED, OutcomeKind.APPROVED_WITH_CONDITIONS, OutcomeKind.NOTED)

    /** The state after [action] on a vote in [state]; 409 with the design's code when it is not a transition. */
    fun next(
        state: VoteState,
        action: VoteAction,
    ): VoteState =
        when (action) {
            VoteAction.EDIT -> require(state == VoteState.PREPARED, "VOTE_NOT_PREPARED", state, VoteState.PREPARED)
            VoteAction.OPEN -> require(state == VoteState.PREPARED, "WRONG_STATE", state, VoteState.OPEN)
            VoteAction.CLOSE -> require(state == VoteState.OPEN, "VOTE_NOT_OPEN", state, VoteState.CLOSED)
            VoteAction.CLOSE_TIED -> require(state == VoteState.OPEN, "VOTE_NOT_OPEN", state, VoteState.AWAITING_CASTING_VOTE)
            VoteAction.CASTING -> require(state == VoteState.AWAITING_CASTING_VOTE, "WRONG_STATE", state, VoteState.CLOSED)
            VoteAction.CANCEL -> require(state.active, "WRONG_STATE", state, VoteState.CANCELLED)
            VoteAction.CAST -> require(state == VoteState.OPEN, "VOTE_NOT_OPEN", state, VoteState.OPEN)
        }

    private fun require(
        allowed: Boolean,
        code: String,
        from: VoteState,
        to: VoteState,
    ): VoteState {
        if (!allowed) throw RefusedException(code, "Not possible while the vote is ${from.name.lowercase().replace('_', ' ')}.")
        return to
    }

    /**
     * [input] checked against the type's [outcomes] and the meeting's date: the outcome offered and one a carried motion
     * may decide, the text (required for a resolution), the conditions, the validity, and REJECT only where the type has
     * REJECTED. A secret ballot is refused here (`SECRET_NOT_ALLOWED`) unless [secretAllowed] (T5 builds it).
     */
    fun motion(
        input: MotionInput,
        outcomes: List<Outcome>,
        meetingDate: LocalDate,
        secretAllowed: Boolean,
    ): Pair<Motion?, List<FieldProblem>> {
        val outcome = input.carriedOutcome?.let { kind -> outcomes.firstOrNull { it.kind == kind } }
        val text = input.motionText?.trim()?.ifEmpty { null }
        val conditions = input.conditions.map { it.trim() }
        val problems =
            listOfNotNull(
                FieldProblem("carriedOutcome", "OUTCOME_NOT_OFFERED", "Choose one of the committee's outcomes.")
                    .takeIf { outcome == null },
                FieldProblem("carriedOutcome", "OUTCOME", "A carried motion approves, approves with conditions or notes.")
                    .takeIf { outcome != null && outcome.kind !in CARRIED },
                FieldProblem("motionText", "LENGTH", "At most $MAX_TEXT characters.").takeIf { text != null && text.length > MAX_TEXT },
                FieldProblem("motionText", "TEXT_REQUIRED", "Write the motion as it will be minuted.")
                    .takeIf { text == null && (outcome?.resolution == true || rejects(input, outcomes)) },
                validity(input.validUntil, meetingDate),
                FieldProblem("notCarried", "OUTCOME_NOT_OFFERED", "This committee does not record rejections.")
                    .takeIf { input.notCarried == NotCarried.REJECT && outcomes.none { it.kind == OutcomeKind.REJECTED } },
                FieldProblem("secret", "SECRET_NOT_ALLOWED", "This committee does not vote by secret ballot.")
                    .takeIf { input.secret && !secretAllowed },
            ) + conditionProblems(outcome, conditions)
        if (outcome == null || problems.isNotEmpty()) return null to problems
        return Motion(text, outcome.kind, conditions, input.validUntil, input.notCarried, input.secret) to emptyList()
    }

    /**
     * A motion's validity is not before the meeting's date (422 [field] `RANGE`): checked when it is written, and again when
     * it opens or its circulation goes out, since the meeting may have moved (or a draft circulation's date became the day
     * it is sent) and the decision it writes is checked against that date.
     */
    fun validity(
        validUntil: LocalDate?,
        meetingDate: LocalDate,
        field: String = "validUntil",
    ): FieldProblem? = FieldProblem(field, "RANGE", "Not before the meeting's date.").takeIf { validUntil?.isBefore(meetingDate) == true }

    /** T4: a motion that writes REJECTED when not carried, where the type numbers rejections, needs its wording too. */
    private fun rejects(
        input: MotionInput,
        outcomes: List<Outcome>,
    ): Boolean = input.notCarried == NotCarried.REJECT && outcomes.any { it.kind == OutcomeKind.REJECTED && it.resolution }

    private fun conditionProblems(
        outcome: Outcome?,
        conditions: List<String>,
    ): List<FieldProblem> =
        listOfNotNull(
            FieldProblem("conditions", "CONDITIONS_REQUIRED", "Add at least one condition.")
                .takeIf { outcome?.kind == OutcomeKind.APPROVED_WITH_CONDITIONS && conditions.isEmpty() },
            FieldProblem("conditions", "CONDITIONS_NOT_ALLOWED", "Only an approval with conditions has conditions.")
                .takeIf { outcome != null && outcome.kind != OutcomeKind.APPROVED_WITH_CONDITIONS && conditions.isNotEmpty() },
            FieldProblem("conditions", "RANGE", "At most $MAX_CONDITIONS conditions.").takeIf { conditions.size > MAX_CONDITIONS },
        ) +
            conditions.mapIndexedNotNull { i, line ->
                FieldProblem("conditions/$i", "LENGTH", "1 to $MAX_CONDITION characters.")
                    .takeIf { line.isEmpty() || line.length > MAX_CONDITION }
            }

    /** A required reason or an optional note: trimmed, 1 to 500 characters; the problem under [field]. */
    fun text(
        field: String,
        value: String?,
        required: Boolean,
    ): Pair<String?, FieldProblem?> {
        val trimmed = value?.trim()?.ifEmpty { null }
        return when {
            trimmed == null && required -> null to FieldProblem(field, "REQUIRED", "Say why.")
            trimmed != null && trimmed.length > MAX_REASON -> null to FieldProblem(field, "LENGTH", "At most $MAX_REASON characters.")
            else -> trimmed to null
        }
    }
}
