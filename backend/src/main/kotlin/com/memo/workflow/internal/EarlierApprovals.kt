package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_ACTION
import com.memo.jooq.tables.references.WORKFLOW_ROUND
import com.memo.jooq.tables.references.WORKFLOW_STEP
import com.memo.jooq.tables.references.WORKFLOW_TASK
import com.memo.workflow.ActionKind
import com.memo.workflow.RouteEntry
import com.memo.workflow.StepApproval
import org.jooq.JSONB
import org.springframework.stereotype.Component
import tools.jackson.core.type.TypeReference
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.util.UUID

/** An approval or recommendation of an earlier round, as it was given: the action, who took it and for whom, and its step. */
class GivenApproval(
    val seq: Long,
    val actor: UUID,
    val actingFor: UUID?,
    val at: Instant,
    val stepId: UUID,
    val nodeId: String,
    val doaGroup: Int?,
    /** The entry of that round's route the step stood for; null for a step the workflow names. */
    val entry: RouteEntry?,
) {
    /** Whose approval it is: a delegate gives the holder's. */
    val holder: UUID get() = actingFor ?: actor

    fun standing() = StepApproval(actor, actingFor, seq, at, carried = true)
}

/**
 * The approvals of the rounds before the current one that it did not ask for again: the action behind a CARRY
 * (`skip-unchanged`), and those of the steps before the one a `resume` round started at, which leave no action in it. A
 * signature needs the approval itself (ADR-0084): who gave it, a delegate included, and what was recorded with it.
 */
@Component
class EarlierApprovals(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
) {
    /** [instanceId]'s approvals before [round], oldest first. Inside a tenant transaction. */
    fun of(
        instanceId: UUID,
        round: Int,
    ): List<GivenApproval> {
        val a = WORKFLOW_ACTION
        val t = WORKFLOW_TASK
        val s = WORKFLOW_STEP
        val r = WORKFLOW_ROUND
        return tenantDsl
            .current()
            .select(
                a.SEQ,
                a.ACTOR_ID,
                a.ACTING_FOR_ID,
                t.ON_BEHALF_OF,
                a.OCCURRED_AT,
                s.ID,
                s.NODE_ID,
                s.DOA_GROUP,
                s.ROUTE_INDEX,
                r.ROUTE_ENTRIES,
                r.ROUTE,
            ).from(a)
            .join(t)
            .on(t.ID.eq(a.TASK_ID))
            .join(s)
            .on(s.ID.eq(t.STEP_ID))
            .join(r)
            .on(r.ID.eq(s.ROUND_ID))
            .where(a.INSTANCE_ID.eq(instanceId), a.ROUND.lt(round), a.KIND.`in`(ActionKind.APPROVE.name, ActionKind.RECOMMEND.name))
            .orderBy(a.SEQ)
            .fetch { row ->
                GivenApproval(
                    seq = row[a.SEQ]!!,
                    actor = row[a.ACTOR_ID]!!,
                    actingFor = row[a.ACTING_FOR_ID] ?: row[t.ON_BEHALF_OF],
                    at = row[a.OCCURRED_AT]!!.toInstant(),
                    stepId = row[s.ID]!!,
                    nodeId = row[s.NODE_ID]!!,
                    doaGroup = row[s.DOA_GROUP],
                    entry = row[s.ROUTE_INDEX]?.let { json.route(row[r.ROUTE_ENTRIES], row[r.ROUTE]).getOrNull(it) },
                )
            }
    }
}

/** A round's route: its entries when it names more than people, else the people (design E04 §4.7). */
internal fun JsonMapper.route(
    entries: JSONB?,
    people: Array<UUID?>?,
): List<RouteEntry> = entries?.let { readValue(it.data(), ROUTE) } ?: people.orEmpty().filterNotNull().map(RouteEntry::person)

private val ROUTE = object : TypeReference<List<RouteEntry>>() {}
