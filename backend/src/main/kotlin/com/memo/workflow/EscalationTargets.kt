package com.memo.workflow

import java.util.UUID

/**
 * A forum an `escalate-to-forum` step can name: its key, and its name and code for the builder's picker. Its [id] lets a
 * memo's route find the committee's submissions (design E05 §6); null when the forum module does not say.
 */
data class EscalationTarget(
    val key: String,
    val name: String,
    val code: String,
    val id: UUID? = null,
)

/**
 * The forums `escalate-to-forum` steps and routes may name (ADR-0056), implemented by the forum module, which depends on this one.
 * With no implementation every key is accepted, as before Phase 4. Inside a tenant transaction.
 */
interface EscalationTargets {
    /** Which of [keys] are active forums. */
    fun active(keys: Set<String>): Set<String>

    /** Which of [keys] are active forums within the signed-in person's clearance: those they may put on a route (ADR-0086). */
    fun choosable(keys: Set<String>): Set<String>

    /** Every active forum, by name. */
    fun list(): List<EscalationTarget>
}
