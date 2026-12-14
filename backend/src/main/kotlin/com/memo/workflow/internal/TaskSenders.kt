package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_ACTION
import com.memo.jooq.tables.references.WORKFLOW_TASK
import com.memo.workflow.ActionKind
import org.jooq.Condition
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Who handed open tasks to their holders (redesign E04 design §9.2, NOTES 4): My tasks' `from`. Inside a tenant
 * transaction.
 */
@Component
class TaskSenders(
    private val tenantDsl: TenantDsl,
) {
    /**
     * The sender of each of [taskIds]: the person behind the latest action of the instance, up to the task's creation, that
     * hands work on (a submit or resubmit, an approval, a forward or delegation, a question or a request for an opinion, a
     * send-back, a reassignment, a recusal). Tasks the engine made alone (an escalation, a migration, a committee's outcome)
     * and tasks with no such action are absent. One query for a page: a backward scan of the instance's actions per task.
     */
    fun of(taskIds: Collection<UUID>): Map<UUID, UUID> {
        if (taskIds.isEmpty()) return emptyMap()
        val t = WORKFLOW_TASK
        val a = WORKFLOW_ACTION
        val latest =
            DSL
                .select(a.KIND, a.ACTOR_ID)
                .from(a)
                .where(
                    a.INSTANCE_ID.eq(t.INSTANCE_ID),
                    a.OCCURRED_AT.le(t.CREATED_AT),
                    a.KIND.`in`((HANDS_ON + ENGINE_MADE).map { it.name }),
                ).orderBy(a.SEQ.desc())
                .limit(1)
                .asTable("latest")
        val kind = checkNotNull(latest.field(a.KIND))
        val actor = checkNotNull(latest.field(a.ACTOR_ID))
        return tenantDsl
            .current()
            .select(t.ID, kind, actor)
            .from(t)
            .crossJoin(DSL.lateral(latest))
            .where(t.ID.`in`(taskIds))
            .fetch()
            .filter { ActionKind.valueOf(checkNotNull(it.value2())) in HANDS_ON }
            .associate { checkNotNull(it.value1()) to checkNotNull(it.value3()) }
    }
}

/**
 * The open tasks [user] handed on (My tasks' From filter): the latest action of the task's instance up to its creation
 * that hands work on or makes it alone is one of [user]'s hand-ons, as [TaskSenders.of] reads the sender.
 */
internal fun handedOnBy(user: UUID): Condition {
    val t = WORKFLOW_TASK
    val a = WORKFLOW_ACTION.`as`("sender")
    val latest =
        DSL
            .select(a.KIND, a.ACTOR_ID)
            .from(a)
            .where(
                a.INSTANCE_ID.eq(t.INSTANCE_ID),
                a.OCCURRED_AT.le(t.CREATED_AT),
                a.KIND.`in`((HANDS_ON + ENGINE_MADE).map { it.name }),
            ).orderBy(a.SEQ.desc())
            .limit(1)
            .asTable("latest_sender")
    val kind = checkNotNull(latest.field(a.KIND))
    val actor = checkNotNull(latest.field(a.ACTOR_ID))
    return DSL.exists(DSL.selectOne().from(latest).where(kind.`in`(HANDS_ON.map { it.name }), actor.eq(user)))
}

/** Actions by which a person hands the work on to the next holder. */
private val HANDS_ON =
    setOf(
        ActionKind.SUBMIT,
        ActionKind.RESUBMIT,
        ActionKind.APPROVE,
        ActionKind.RECOMMEND,
        ActionKind.FORWARD,
        ActionKind.DELEGATE,
        ActionKind.ASK,
        ActionKind.REFER,
        ActionKind.SEND_BACK,
        ActionKind.REASSIGN,
        ActionKind.RECUSE,
    )

/** Actions after which the engine alone made the task: no sender. The others (routing, notices, claims) are passed over. */
private val ENGINE_MADE =
    setOf(
        ActionKind.ESCALATE,
        ActionKind.MIGRATE,
        ActionKind.FORUM_DECIDED,
        ActionKind.FORUM_DECLINED,
        ActionKind.ESCALATE_TO_FORUM,
    )
