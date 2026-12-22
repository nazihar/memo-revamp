package com.memo.forum

import com.memo.common.web.FieldProblem
import io.swagger.v3.oas.annotations.media.Schema

/** What members may do with their own current copy (E03 design §1.1): read it here only, print it, or print and download it. */
enum class MemberBookUse {
    READ_ONLY,
    PRINT,
    PRINT_AND_DOWNLOAD,
    ;

    val mayPrint: Boolean get() = this != READ_ONLY

    val mayDownload: Boolean get() = this == PRINT_AND_DOWNLOAD
}

/**
 * A committee type's book policy (Phase 5 E03, design E03 §1.1, ADR-0056 amendment), part of each type version and
 * reviewed with it (maker-checker); a meeting follows the version it pinned (`log/plan.md` Q4), so a later change applies
 * from the next meeting created. A version stored before it existed reads as the defaults: members may print, and the
 * viewer closes the book after 15 minutes without use.
 *
 * Earlier versions of a copy and an officer's look at someone else's copy are always read only, whatever this says.
 */
data class BookPolicy(
    /** What members may do with their own current copy. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val members: MemberBookUse = MemberBookUse.PRINT,
    /**
     * The viewer closes the book after this many minutes without use: [MIN_IDLE_MINUTES] to [MAX_IDLE_MINUTES], and never
     * longer than the organisation's sign-out after inactivity when the version is saved.
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val idleMinutes: Int = DEFAULT_IDLE_MINUTES,
) {
    /** [idleMinutes] within its range, for a reader of a stored version written past the checks. */
    fun idleMinutesInRange(): Int = idleMinutes.coerceIn(MIN_IDLE_MINUTES, MAX_IDLE_MINUTES)

    companion object {
        const val DEFAULT_IDLE_MINUTES = 15
        const val MIN_IDLE_MINUTES = 5
        const val MAX_IDLE_MINUTES = 60

        /** The Board preset's (overview Q3 (b)): print, and close after 15 idle minutes; the defaults. */
        val BOARD = BookPolicy()
    }
}

/**
 * The book policy's own checks (design E03 §3), under `book/…`: the idle minutes in range, and not longer than the
 * organisation's sign-out after inactivity ([sessionIdleMinutes]; members cannot read it, so the viewer relies on this).
 */
object BookChecks {
    const val AT = "book"

    fun problems(
        policy: BookPolicy,
        sessionIdleMinutes: Int,
    ): List<FieldProblem> {
        val idle = policy.idleMinutes
        val range = BookPolicy.MIN_IDLE_MINUTES..BookPolicy.MAX_IDLE_MINUTES
        return listOfNotNull(
            FieldProblem("$AT/idleMinutes", "RANGE", "${range.first} to ${range.last} minutes.").takeUnless { idle in range },
            FieldProblem(
                "$AT/idleMinutes",
                "ABOVE_SESSION_IDLE",
                "At most $sessionIdleMinutes minutes: the organisation signs people out after $sessionIdleMinutes minutes without use.",
            ).takeIf { idle in range && idle > sessionIdleMinutes },
        )
    }
}
