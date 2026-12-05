package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_ACTION
import com.memo.jooq.tables.references.WORKFLOW_TASK
import com.memo.workflow.ActionKind
import com.memo.workflow.LastReturn
import com.memo.workflow.MyTaskCounts
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Home's reads of tasks and actions (redesign E04 design §9.3, §13): one statement each. Inside a tenant transaction. */
@Component
class TaskSummaryStore(
    private val tenantDsl: TenantDsl,
) {
    /**
     * Home's counts of [assignee]'s open tasks: all of them, those due before [now] and those due before [weekEndsAt]; one
     * statement over the assignee's open tasks.
     */
    fun countsOf(
        assignee: UUID,
        now: Instant,
        weekEndsAt: Instant,
    ): MyTaskCounts {
        val t = WORKFLOW_TASK
        val row =
            tenantDsl
                .current()
                .select(
                    DSL.count(),
                    DSL.count().filterWhere(t.DUE_AT.lt(now.atOffset(ZoneOffset.UTC))),
                    DSL.count().filterWhere(t.DUE_AT.lt(weekEndsAt.atOffset(ZoneOffset.UTC))),
                ).from(t)
                .where(t.ASSIGNEE_ID.eq(assignee), t.STATE.eq(OPEN))
                .fetchSingle()
        return MyTaskCounts(row.value1(), row.value2(), row.value3())
    }

    /**
     * The latest action of each of [instanceIds] that sent its subject back: a return, a send back, a recall or a
     * committee's decision or decline; one statement over the history's `(tenant, instance, seq)` key.
     */
    fun lastReturnsOf(instanceIds: Collection<UUID>): Map<UUID, LastReturn> {
        if (instanceIds.isEmpty()) return emptyMap()
        val a = WORKFLOW_ACTION
        return tenantDsl
            .current()
            .selectDistinct(a.INSTANCE_ID, a.ACTOR_ID, a.REMARK, a.OCCURRED_AT)
            .on(a.INSTANCE_ID)
            .from(a)
            .where(a.INSTANCE_ID.`in`(instanceIds), a.KIND.`in`(SENT_BACK.map { it.name }))
            .orderBy(a.INSTANCE_ID, a.SEQ.desc())
            .fetch { r ->
                checkNotNull(r.value1()) to LastReturn(checkNotNull(r.value2()), r.value3(), checkNotNull(r.value4()).toInstant())
            }.toMap()
    }

    private companion object {
        const val OPEN = "OPEN"

        /** Actions that leave a subject with its initiator or an earlier holder; while it is returned, the latest returned it. */
        val SENT_BACK =
            listOf(ActionKind.RETURN, ActionKind.SEND_BACK, ActionKind.RECALL, ActionKind.FORUM_DECIDED, ActionKind.FORUM_DECLINED)
    }
}
