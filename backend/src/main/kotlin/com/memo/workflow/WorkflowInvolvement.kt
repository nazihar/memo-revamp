package com.memo.workflow

import com.memo.workflow.internal.InvolvementStore
import org.jooq.Condition
import org.jooq.Field
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/** A person's part in one subject's workflow, as the Inbox's "Your part" reads it. */
data class Involvement(
    /** The role of the task they hold now, if any: "Waiting for you". */
    val openRole: TaskRole?,
    /** Whether they were ever asked to decide (not only for an opinion or an answer). */
    val decides: Boolean,
    /** What they last did, in their own name, and when: "You approved it · 6 Nov". */
    val lastAction: ActionKind?,
    val lastActionAt: Instant?,
    /** The step the subject is at, by name. */
    val stepName: String?,
)

/**
 * The workflow's side of the Inbox's memo lists (2026-12-14): a person's part in a page of subjects, and the condition
 * that finds subjects where they hold or held a task of some roles (for "Your part" as a filter). The condition is built
 * here, over the workflow's own tables, for the subject's module to put in its query, as [SubjectFilter] does the other
 * way. Inside a tenant transaction.
 */
@Service
class WorkflowInvolvement(
    private val store: InvolvementStore,
) {
    fun of(
        user: UUID,
        subjectType: String,
        subjectIds: Collection<UUID>,
    ): Map<UUID, Involvement> = store.of(user, subjectType, subjectIds)

    fun tasked(
        subjectType: String,
        user: UUID,
        roles: Set<TaskRole>,
        subjectId: Field<UUID?>,
    ): Condition = store.tasked(subjectType, user, roles, subjectId)
}
