package com.memo.identity.password

import com.memo.common.web.FieldProblem

/** Policy violations as field problems (`errors[].code` is the violation; the message is the English fallback). */
object PasswordProblems {
    /** [minLength], the minimum the password was measured against, goes with `TOO_SHORT` (E06-h). */
    fun of(
        field: String,
        violations: List<PasswordViolation>,
        minLength: Int? = null,
    ): List<FieldProblem> =
        violations.map { v ->
            FieldProblem(field, v.name, message(v, minLength), minLength?.takeIf { v == PasswordViolation.TOO_SHORT })
        }

    fun message(
        violation: PasswordViolation,
        minLength: Int? = null,
    ): String =
        when (violation) {
            PasswordViolation.TOO_SHORT -> minLength?.let { "Use at least $it characters." } ?: "The password is too short."
            PasswordViolation.TOO_LONG -> "The password is too long."
            PasswordViolation.BREACHED -> "This password appears in known data breaches. Choose another."
            PasswordViolation.CONTAINS_IDENTITY -> "The password must not contain your email or name."
        }
}
