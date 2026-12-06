package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.TestTenant
import org.jooq.DSLContext
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * MemoPerformanceIT's volume (design E01 §10): 10,000 memos in review with one open task each, 300 of them for [reader],
 * 500 sent by [reader], and their seen rows. Loaded in stages ([stage]), each committed and settled before the next.
 */
internal class MemoPerformanceVolume(
    private val transactions: TenantTransactions,
    private val tenantDsl: TenantDsl,
    private val tenant: TestTenant,
    private val reader: UUID,
) {
    /**
     * Memo i's time, i seconds before the load began: one instant for every stage, as when the volume was one transaction
     * (`now()` is each transaction's own start). The seen rows are placed against it, a minute before the news or after.
     */
    private val at = "'${OffsetDateTime.now(ZoneOffset.UTC)}'::timestamptz - (i || ' seconds')::interval"

    fun load(
        type: UUID,
        level: UUID,
        definition: UUID,
    ) {
        memosAndInstances(type, level, definition)
        workflowRows()
        seenRows("unnest(array[$initiator, $assignee])")
    }

    // Memo i: sent by the reader for i <= 500, else by one of 50 others; its open task is the reader's for i <= 300.
    private val initiator: String get() = "case when i <= $SENT then '$reader'::uuid else md5('u' || (i % 50))::uuid end"

    private val assignee: String get() = "case when i <= $MINE then '$reader'::uuid else md5('a' || (i % 97))::uuid end"

    /** The volume's memos and their workflow instances, which the later stages check foreign keys against. */
    private fun memosAndInstances(
        type: UUID,
        level: UUID,
        definition: UUID,
    ) {
        val t = tenant.id.value
        stage("memo", "workflow_instance") { dsl ->
            dsl.execute(
                """
                insert into memo (id, tenant_id, reference, memo_type_id, subject, classification_id, classification_rank,
                                  initiator_id, status, workflow_instance_id, current_round, created_at, updated_at, news_at)
                select md5('m' || i)::uuid, '$t', 'M-2025-' || lpad(i::text, 5, '0'), '$type', 'Performance memo ' || i, '$level', 0,
                       $initiator, 'IN_REVIEW', md5('i' || i)::uuid, 1, $at, $at, $at
                from generate_series(1, $MEMOS) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_instance (id, tenant_id, subject_type, subject_id, definition_version_id, initiator_id, status,
                                               current_round, current_step_id, current_assignees, created_at, updated_at)
                select md5('i' || i)::uuid, '$t', 'memo', md5('m' || i)::uuid, '$definition', $initiator, 'RUNNING', 1,
                       md5('s' || i)::uuid, array[$assignee], $at, $at
                from generate_series(1, $MEMOS) i
                """,
            )
        }
    }

    /** Each memo's participant, round, active step and open task, each stage committed before the next refers to it. */
    private fun workflowRows() {
        val t = tenant.id.value
        stage("memo_participant", "workflow_round") { dsl ->
            dsl.execute(
                """
                insert into memo_participant (tenant_id, memo_id, user_id, kind, created_at)
                select '$t', md5('m' || i)::uuid, $assignee, 'APPROVER', $at from generate_series(1, $MEMOS) i
                on conflict do nothing
                """,
            )
            dsl.execute(
                """
                insert into workflow_round (id, tenant_id, instance_id, number, outcome, started_by, started_at)
                select md5('r' || i)::uuid, '$t', md5('i' || i)::uuid, 1, 'OPEN', $initiator, $at from generate_series(1, $MEMOS) i
                """,
            )
        }
        stage("workflow_step") { dsl ->
            dsl.execute(
                """
                insert into workflow_step (id, tenant_id, instance_id, round_id, ordinal, type, assignee_id, state, node_id, route_index)
                select md5('s' || i)::uuid, '$t', md5('i' || i)::uuid, md5('r' || i)::uuid, 1, 'APPROVE', $assignee, 'ACTIVE', 'route', 0
                from generate_series(1, $MEMOS) i
                """,
            )
        }
        stage("workflow_task") { dsl ->
            dsl.execute(
                """
                insert into workflow_task (id, tenant_id, instance_id, step_id, assignee_id, state, created_at)
                select md5('k' || i)::uuid, '$t', md5('i' || i)::uuid, md5('s' || i)::uuid, $assignee, 'OPEN', $at
                from generate_series(1, $MEMOS) i
                """,
            )
        }
    }

    /**
     * One stage of a volume: [load] in its own transaction, then [tables] vacuumed and analysed as their owner
     * ([TestDatabase.settle]). The application role may not ANALYZE, so an `analyze` in the load itself changed nothing and
     * the first query after a load was planned on the statistics from before it, until autovacuum came by: My tasks with
     * words ran its first page on CPU until CI's time limit (backend-hang log, 2026-12-07). Committed stage by stage, the
     * rows are also counted by any ANALYZE before the next stage checks foreign keys against them (SearchVolume).
     */
    fun stage(
        vararg tables: String,
        load: (DSLContext) -> Unit,
    ) {
        transactions.inTenant(tenant.id) { load(tenantDsl.current()) }
        TestDatabase.settle(tables.asList())
    }

    /**
     * Seen rows (redesign E05 T2): every memo has news at its time ([at]); the people of [people] (its initiator and its
     * holder) looked after it. The reader then looked before the news on every third memo, so those are unread to them.
     * The last load of the volume, so it ends by settling every table of the volume: without workflow_round and
     * workflow_step, CI once planned the inbox's first page at 321 ms against 11 ms locally (#243).
     */
    private fun seenRows(people: String) {
        val t = tenant.id.value
        stage(
            "memo",
            "memo_participant",
            "memo_last_seen",
            "workflow_instance",
            "workflow_round",
            "workflow_step",
            "workflow_task",
        ) { dsl ->
            dsl.execute(
                """
                insert into memo_last_seen (tenant_id, user_id, memo_id, seen_at)
                select '$t', u, md5('m' || i)::uuid, $at + interval '1 second'
                from generate_series(1, $MEMOS) i, $people u
                on conflict do nothing
                """,
            )
            dsl.execute(
                """
                insert into memo_last_seen (tenant_id, user_id, memo_id, seen_at)
                select '$t', '$reader', md5('m' || i)::uuid, $at - interval '1 minute'
                from generate_series(1, $MEMOS) i where i % $UNREAD_EVERY = 0
                on conflict (tenant_id, user_id, memo_id) do update set seen_at = excluded.seen_at
                """,
            )
        }
    }

    companion object {
        const val MEMOS = 10_000
        const val MINE = 300
        const val SENT = 500
        const val UNREAD_EVERY = 3
    }
}
