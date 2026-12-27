package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_TASK
import com.memo.workflow.ActionKind
import com.memo.workflow.calendar.SlaDuration
import com.memo.workflow.definition.Definition
import com.memo.workflow.definition.Remind
import com.memo.workflow.definition.Sla
import com.memo.workflow.engine.Outcome
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

/** The SLA of steps whose definition sets none, from the subject's [com.memo.workflow.WorkflowSubject.defaultStepDays]. */
internal object DefaultSla {
    private val AFTER = listOf("P1D", "P3D")

    fun of(days: Int?): Sla? = days?.let { Sla(due = "P${it}D", remind = Remind(before = "P1D".takeIf { _ -> it > 1 }, after = AFTER)) }
}

/**
 * When the steps an action activates are due (ADR-0041, design E05 §4.2): from each step's SLA, counted from [now] in
 * the tenant's working time (or calendar time), with the calendar read once per action and only when a step has an
 * SLA. A step whose SLA is `from: "subject"` is due when [subjectDue] says for its definition step (ADR-0068), read
 * again each time the step activates. A step without an SLA takes the subject's limit, if it has one
 * ([DefaultSla]). The writer keeps a step's existing due time when its task moves to someone else. Inside a tenant
 * transaction.
 */
@Component
class DueTimes(
    private val calendars: Calendars,
    private val tenantDsl: TenantDsl,
) {
    fun of(
        definition: Definition,
        outcome: Outcome,
        now: Instant,
        defaultSla: Sla? = null,
        subjectDue: (String) -> Instant? = { null },
    ): (UUID) -> Instant? {
        val calendar by lazy { calendars.calendar() }
        val dues = mutableMapOf<UUID, Instant?>()
        return { stepId ->
            dues.getOrPut(stepId) {
                val step =
                    outcome.state.round.steps
                        .firstOrNull { it.id == stepId }
                val sla = step?.let { definition.stepsById[it.nodeId]?.sla ?: defaultSla }
                sla?.let { s ->
                    // A step back from a forum an approver asked starts its time again (ADR-0086).
                    stepDue(stepId).takeIf { outcome.action.kind != ActionKind.FORUM_DECIDED }
                        ?: if (s.fromSubject) {
                            subjectDue(checkNotNull(step).nodeId)
                        } else {
                            s.due?.let { calendar.due(now, SlaDuration.parse(it), s.inWorkingTime) }
                        }
                }
            }
        }
    }

    /** The due time the step's tasks already have: a task that moves keeps it. */
    private fun stepDue(stepId: UUID): Instant? =
        tenantDsl
            .current()
            .select(DSL.min(WORKFLOW_TASK.DUE_AT))
            .from(WORKFLOW_TASK)
            .where(WORKFLOW_TASK.STEP_ID.eq(stepId))
            .fetchOne(0, OffsetDateTime::class.java)
            ?.toInstant()
}
