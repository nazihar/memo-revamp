package com.memo.forum

import com.memo.common.web.FieldProblem
import io.swagger.v3.oas.annotations.media.Schema

/**
 * A committee type's review-room policy (Phase 5 E09, ADR-0083, design §1.1), part of each type version and reviewed with
 * it (maker-checker); each room keeps the version it pinned at creation, so a later change never alters an open room. A
 * version stored before it existed reads as the defaults: a room stays open at most 30 days, invitees with a matter
 * pending are reminded 24 hours before it closes, and signing off asks for a fresh second factor.
 */
data class RoomPolicy(
    /** The longest a room stays open, in days from its opening: 1 to [MAX_DAYS]. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val maxDays: Int = DEFAULT_MAX_DAYS,
    /** Invitees with a matter pending are reminded this many hours before the room closes: 1 to 168, or 0 (off). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val reminderHours: Int = DEFAULT_REMINDER_HOURS,
    /** Signing off needs a fresh second factor (ADR-0036's approval window). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val stepUpToSignOff: Boolean = true,
) {
    companion object {
        const val DEFAULT_MAX_DAYS = 30
        const val MAX_DAYS = 90
        const val DEFAULT_REMINDER_HOURS = 24
        const val MAX_REMINDER_HOURS = 168
    }
}

/** The room policy's own checks (design E09 §1.1), under `rooms/…`: the longest stay and the reminder in range. */
object RoomChecks {
    const val AT = "rooms"

    fun problems(policy: RoomPolicy): List<FieldProblem> =
        listOfNotNull(
            FieldProblem("$AT/maxDays", "RANGE", "1 to ${RoomPolicy.MAX_DAYS} days.")
                .takeUnless { policy.maxDays in 1..RoomPolicy.MAX_DAYS },
            FieldProblem("$AT/reminderHours", "RANGE", "1 to ${RoomPolicy.MAX_REMINDER_HOURS} hours, or 0 for off.")
                .takeUnless { policy.reminderHours in 0..RoomPolicy.MAX_REMINDER_HOURS },
        )
}
