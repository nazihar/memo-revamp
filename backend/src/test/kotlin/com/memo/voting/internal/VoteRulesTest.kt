package com.memo.voting.internal

import com.memo.forum.Outcome
import com.memo.forum.OutcomeKind
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** The motion's checks (design §1.1, §3; test plan T3 `VoteRulesTest`) against the committee type's outcomes. */
class VoteRulesTest {
    private val date = LocalDate.of(2026, 12, 20)

    private val outcomes =
        listOf(
            Outcome(OutcomeKind.APPROVED, "Approved", resolution = true),
            Outcome(OutcomeKind.APPROVED_WITH_CONDITIONS, "Approved with conditions", resolution = true),
            Outcome(OutcomeKind.REJECTED, "Declined", resolution = false),
            Outcome(OutcomeKind.NOTED, "Noted", resolution = false),
            Outcome(OutcomeKind.DEFERRED, "Deferred", resolution = false),
        )

    private fun codes(
        input: MotionInput,
        offered: List<Outcome> = outcomes,
        secretAllowed: Boolean = false,
    ): List<String> = VoteRules.motion(input, offered, date, secretAllowed).second.map { "${it.field}:${it.code}" }

    @Test
    fun `a motion is trimmed and kept as written`() {
        val (motion, problems) =
            VoteRules.motion(
                MotionInput("  That the facility be approved.  ", OutcomeKind.APPROVED, validUntil = date.plusYears(1)),
                outcomes,
                date,
                false,
            )
        assertThat(problems).isEmpty()
        assertThat(
            motion,
        ).isEqualTo(
            Motion("That the facility be approved.", OutcomeKind.APPROVED, emptyList(), date.plusYears(1), NotCarried.NO_DECISION, false),
        )
    }

    @Test
    fun `the carried outcome is one the committee offers and that approves or notes`() {
        assertThat(codes(MotionInput("x", null))).containsExactly("carriedOutcome:OUTCOME_NOT_OFFERED")
        assertThat(codes(MotionInput("x", OutcomeKind.REFERRED))).containsExactly("carriedOutcome:OUTCOME_NOT_OFFERED")
        assertThat(codes(MotionInput("x", OutcomeKind.DEFERRED))).containsExactly("carriedOutcome:OUTCOME")
        assertThat(codes(MotionInput("x", OutcomeKind.REJECTED))).containsExactly("carriedOutcome:OUTCOME")
        assertThat(codes(MotionInput(null, OutcomeKind.NOTED))).isEmpty()
    }

    @Test
    fun `a resolution needs its text, at most 4,000 characters`() {
        assertThat(codes(MotionInput("   ", OutcomeKind.APPROVED))).containsExactly("motionText:TEXT_REQUIRED")
        assertThat(codes(MotionInput("a".repeat(VoteRules.MAX_TEXT), OutcomeKind.APPROVED))).isEmpty()
        assertThat(codes(MotionInput("a".repeat(VoteRules.MAX_TEXT + 1), OutcomeKind.APPROVED))).containsExactly("motionText:LENGTH")
    }

    @Test
    fun `conditions only with an approval with conditions, one to twenty lines of up to 1,000 characters`() {
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED_WITH_CONDITIONS))).containsExactly("conditions:CONDITIONS_REQUIRED")
        assertThat(
            codes(MotionInput("x", OutcomeKind.APPROVED, listOf("Security first"))),
        ).containsExactly("conditions:CONDITIONS_NOT_ALLOWED")
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED_WITH_CONDITIONS, List(VoteRules.MAX_CONDITIONS) { "c$it" }))).isEmpty()
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED_WITH_CONDITIONS, List(VoteRules.MAX_CONDITIONS + 1) { "c$it" })))
            .containsExactly("conditions:RANGE")
        assertThat(
            codes(MotionInput("x", OutcomeKind.APPROVED_WITH_CONDITIONS, listOf("ok", " ", "a".repeat(VoteRules.MAX_CONDITION + 1)))),
        ).containsExactly("conditions/1:LENGTH", "conditions/2:LENGTH")
    }

    @Test
    fun `validity from the meeting's date, a rejection only where the committee records one, no secret ballot yet`() {
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED, validUntil = date.minusDays(1)))).containsExactly("validUntil:RANGE")
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED, validUntil = date))).isEmpty()
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED, notCarried = NotCarried.REJECT))).isEmpty()
        assertThat(
            codes(
                MotionInput("x", OutcomeKind.APPROVED, notCarried = NotCarried.REJECT),
                outcomes.filter {
                    it.kind !=
                        OutcomeKind.REJECTED
                },
            ),
        ).containsExactly("notCarried:OUTCOME_NOT_OFFERED")
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED, secret = true))).containsExactly("secret:SECRET_NOT_ALLOWED")
        assertThat(codes(MotionInput("x", OutcomeKind.APPROVED, secret = true), secretAllowed = true)).isEmpty()
    }

    @Test
    fun `a reason is required and a note optional, both trimmed to at most 500 characters`() {
        assertThat(VoteRules.text("reason", " ", required = true).second?.code).isEqualTo("REQUIRED")
        assertThat(VoteRules.text("note", " ", required = false)).isEqualTo(null to null)
        assertThat(VoteRules.text("reason", " Wrong item ", required = true).first).isEqualTo("Wrong item")
        assertThat(VoteRules.text("note", "a".repeat(VoteRules.MAX_REASON + 1), required = false).second?.code).isEqualTo("LENGTH")
    }
}
