package com.memo.system.health

/**
 * Status of one dependency as the operator console shows it. [DISABLED] = not configured in this deployment (e.g. the
 * `core` dev profile).
 */
enum class ComponentStatus { UP, DOWN, DISABLED }

/**
 * Reachability check for one dependency. Implementations must:
 *  - never throw for an unreachable dependency (return [ComponentStatus.DOWN]);
 *  - bound every network call with a timeout;
 *  - never expose details: the operator console's API shows only [name] and the status, the public one only the
 *    overall state (ADR-0016 amendment 2026-12-12).
 */
interface ComponentProbe {
    /** Stable name; part of the platform health contract. */
    val name: String

    /** True for the component without which the platform cannot serve anything (only the database). */
    val critical: Boolean get() = false

    fun check(): ComponentStatus
}
