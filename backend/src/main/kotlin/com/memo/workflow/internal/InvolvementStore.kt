package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_ACTION
import com.memo.jooq.tables.references.WORKFLOW_INSTANCE
import com.memo.jooq.tables.references.WORKFLOW_TASK
import com.memo.workflow.ActionKind
import com.memo.workflow.Involvement
import com.memo.workflow.TaskRole
import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * A person's part in many subjects' workflows at once (the Inbox's Ongoing and Ended, 2026-12-14): their open task,
 * whether they were ever asked to decide, their latest action and the step each subject is at. Three queries for a page,
 * by the subjects' instances; inside a tenant transaction.
 */
@Component
class InvolvementStore(
    private val tenantDsl: TenantDsl,
) {
    fun of(
        user: UUID,
        subjectType: String,
        subjectIds: Collection<UUID>,
    ): Map<UUID, Involvement> {
        if (subjectIds.isEmpty()) return emptyMap()
        val i = WORKFLOW_INSTANCE
        val t = WORKFLOW_TASK
        val a = WORKFLOW_ACTION
        val dsl = tenantDsl.current()
        // Every run of each subject, the latest first: the step comes from the latest run.
        val runs =
            dsl
                .select(i.ID, i.SUBJECT_ID, i.CURRENT_STEP_NAME)
                .from(i)
                .where(i.SUBJECT_TYPE.eq(subjectType), i.SUBJECT_ID.`in`(subjectIds))
                .orderBy(i.CREATED_AT.desc())
                .fetch()
        val subjectOf = runs.associate { checkNotNull(it.value1()) to checkNotNull(it.value2()) }
        val step = runs.groupBy { checkNotNull(it.value2()) }.mapValues { (_, r) -> r.first().value3() }
        val tasks =
            dsl
                .select(t.INSTANCE_ID, t.KIND, t.STATE)
                .from(t)
                .where(t.INSTANCE_ID.`in`(subjectOf.keys), t.ASSIGNEE_ID.eq(user))
                .fetch()
                .groupBy { subjectOf.getValue(checkNotNull(it.value1())) }
        val last =
            dsl
                .selectDistinct(a.INSTANCE_ID, a.KIND, a.OCCURRED_AT)
                .on(a.INSTANCE_ID)
                .from(a)
                .where(a.INSTANCE_ID.`in`(subjectOf.keys), a.ACTOR_ID.eq(user), a.KIND.`in`(OWN.map { it.name }))
                .orderBy(a.INSTANCE_ID, a.SEQ.desc())
                .fetch()
                .map {
                    subjectOf.getValue(checkNotNull(it.value1())) to
                        (ActionKind.valueOf(checkNotNull(it.value2())) to checkNotNull(it.value3()).toInstant())
                }.groupBy({ it.first }, { it.second })
                .mapValues { (_, acts) -> acts.maxBy { it.second } }
        return subjectIds.toSet().filter { it in step }.associateWith { subject ->
            val mine = tasks[subject].orEmpty()
            Involvement(
                openRole = mine.firstOrNull { it.value3() == OPEN }?.let { TaskRole.valueOf(checkNotNull(it.value2())) },
                decides = mine.any { it.value2() == TaskRole.DECIDE.name },
                lastAction = last[subject]?.first,
                lastActionAt = last[subject]?.second,
                stepName = step[subject],
            )
        }
    }

    /** Subjects of [subjectType] in which [user] holds or held a task of one of [roles]. */
    fun tasked(
        subjectType: String,
        user: UUID,
        roles: Set<TaskRole>,
        subjectId: Field<UUID?>,
    ): Condition =
        subjectId.`in`(
            DSL
                .select(WORKFLOW_INSTANCE.SUBJECT_ID)
                .from(WORKFLOW_TASK)
                .join(WORKFLOW_INSTANCE)
                .on(WORKFLOW_INSTANCE.ID.eq(WORKFLOW_TASK.INSTANCE_ID))
                .where(
                    WORKFLOW_TASK.ASSIGNEE_ID.eq(user),
                    WORKFLOW_TASK.KIND.`in`(roles.map { it.name }),
                    WORKFLOW_INSTANCE.SUBJECT_TYPE.eq(subjectType),
                ),
        )

    private companion object {
        const val OPEN = "OPEN"

        /** What a person does with a subject in their own name, as "Your part" says it ("You approved it · 6 Nov"). */
        val OWN =
            listOf(
                ActionKind.SUBMIT,
                ActionKind.RESUBMIT,
                ActionKind.APPROVE,
                ActionKind.RECOMMEND,
                ActionKind.REJECT,
                ActionKind.RETURN,
                ActionKind.SEND_BACK,
                ActionKind.OPINION,
                ActionKind.ANSWER,
                ActionKind.ASK,
                ActionKind.FORWARD,
                ActionKind.DELEGATE,
                ActionKind.REFER,
                ActionKind.WITHDRAW,
                ActionKind.RECUSE,
            )
    }
}
