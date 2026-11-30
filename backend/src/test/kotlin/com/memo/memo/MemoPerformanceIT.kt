package com.memo.memo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.memo.internal.InboxQueries
import com.memo.memo.internal.InboxQuery
import com.memo.memo.internal.MemoBox
import com.memo.memo.internal.MemoInbox
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.Latency
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.workflow.DueFilter
import com.memo.workflow.TaskSort
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/**
 * Inbox and sent box at the design's volume (design E01 §10): 10,000 memos in review with one open task each, 300 of
 * them for the reader, 500 sent by the reader. Budgets have 2x headroom for shared CI runners; the measured p95 values
 * are printed for the log. E05 extends the generator with timers.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MemoPerformanceIT : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var inbox: MemoInbox

    @Autowired lateinit var inboxQueries: InboxQueries

    @Autowired lateinit var recorder: SqlRecorder

    private lateinit var tenant: TestTenant
    private lateinit var reader: UUID

    @BeforeAll
    fun volume() {
        tenant = registry.aTestTenant(transactions, settings, "memoperf")
        reader = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val t = tenant.id.value
            val type = dsl.fetchValue("select id from memo_type where key = 'general'") as UUID
            val level = dsl.fetchValue("select id from authz_classification_level where rank = 0") as UUID
            val definition = dsl.fetchValue(SEQUENTIAL_VERSION) as UUID
            // Memo i: sent by the reader for i <= 500, else by one of 50 others; its open task is the reader's for i <= 300.
            val initiator = "case when i <= $SENT then '$reader'::uuid else md5('u' || (i % 50))::uuid end"
            val assignee = "case when i <= $MINE then '$reader'::uuid else md5('a' || (i % 97))::uuid end"
            val at = "now() - (i || ' seconds')::interval"
            dsl.execute(
                """
                insert into memo (id, tenant_id, reference, memo_type_id, subject, classification_id, classification_rank,
                                  initiator_id, status, workflow_instance_id, current_round, created_at, updated_at)
                select md5('m' || i)::uuid, '$t', 'M-2025-' || lpad(i::text, 5, '0'), '$type', 'Performance memo ' || i, '$level', 0,
                       $initiator, 'IN_REVIEW', md5('i' || i)::uuid, 1, $at, $at
                from generate_series(1, $MEMOS) i
                """,
            )
            dsl.execute(
                """
                insert into memo_participant (tenant_id, memo_id, user_id, kind, created_at)
                select '$t', md5('m' || i)::uuid, $assignee, 'APPROVER', $at from generate_series(1, $MEMOS) i
                on conflict do nothing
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
            dsl.execute(
                """
                insert into workflow_round (id, tenant_id, instance_id, number, outcome, started_by, started_at)
                select md5('r' || i)::uuid, '$t', md5('i' || i)::uuid, 1, 'OPEN', $initiator, $at from generate_series(1, $MEMOS) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_step (id, tenant_id, instance_id, round_id, ordinal, type, assignee_id, state, node_id, route_index)
                select md5('s' || i)::uuid, '$t', md5('i' || i)::uuid, md5('r' || i)::uuid, 1, 'APPROVE', $assignee, 'ACTIVE', 'route', 0
                from generate_series(1, $MEMOS) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_task (id, tenant_id, instance_id, step_id, assignee_id, state, created_at)
                select md5('k' || i)::uuid, '$t', md5('i' || i)::uuid, md5('s' || i)::uuid, $assignee, 'OPEN', $at
                from generate_series(1, $MEMOS) i
                """,
            )
            // Every table loaded above, so the planner has current statistics for all of the inbox query's joins: without
            // workflow_round and workflow_step, CI once planned the first page at 321 ms against 11 ms locally (#243).
            dsl.execute("analyze memo, memo_participant, workflow_instance, workflow_round, workflow_step, workflow_task")
        }
    }

    @Test
    fun `the first inbox page answers within budget at 10,000 open tasks`() {
        val first = asReader { inbox.tasks(null, PAGE) }
        assertThat(first.items).hasSize(PAGE)
        assertThat(first.items.map { it.memo.restricted }).containsOnly(false)
        assertThat(first.items.map { it.assignedAt }).isSortedAccordingTo(compareByDescending { it })
        val second = asReader { inbox.tasks(first.nextCursor, PAGE) }
        assertThat(second.items.map { it.taskId }).doesNotContainAnyElementsOf(first.items.map { it.taskId })

        val p95 = p95 { asReader { inbox.tasks(null, PAGE) } }
        println("MemoPerformanceIT inbox first page p95: $p95 ms")
        assertThat(p95).isLessThan(INBOX_BUDGET_MS * 2)
    }

    @Test
    fun `the sent box with holders answers within budget at 500 sent memos`() {
        val first = asReader { inbox.box(MemoBox.SENT, null, PAGE) }
        assertThat(first.items).hasSize(PAGE)
        assertThat(first.items).allSatisfy { assertThat(it.holders).hasSize(1) }

        val p95 = p95 { asReader { inbox.box(MemoBox.SENT, null, PAGE) } }
        println("MemoPerformanceIT sent box first page p95: $p95 ms")
        assertThat(p95).isLessThan(SENT_BUDGET_MS * 2)
    }

    @Test
    fun `My tasks' query answers within budget at 300 and 2,000 tasks, in each order and with each filter`() {
        val approver = heavyApprover
        val cases =
            listOf(TaskSort.DUE, TaskSort.NEWEST, TaskSort.OLDEST).map { "sort $it" to InboxQuery(sort = it) } +
                DueFilter.entries.map { "due $it" to InboxQuery(due = it) } +
                listOf("one type" to InboxQuery(types = listOf(heavyType)))
        for (user in listOf(reader, approver)) {
            val tasks = if (user == reader) MINE else HEAVY
            for ((name, body) in cases) {
                val query = inboxQueries.check(body)
                val first = asHolder(user) { inbox.tasks(query, Instant.now()) }
                val total = checkNotNull(first.total) { name }
                assertThat(first.items.size).describedAs(name).isEqualTo(minOf(total, InboxQueries.DEFAULT_LIMIT))
                val p95 = p95 { asHolder(user) { inbox.tasks(query, Instant.now()) } }
                println("MemoPerformanceIT queryMyTasks first page with total, $tasks tasks, $name ($total): p95 $p95 ms")
                if (p95 >= QUERY_BUDGET_MS * 2) printPlans(user) { inbox.tasks(query, Instant.now()) }
                assertThat(p95).describedAs("$tasks tasks, $name").isLessThan(QUERY_BUDGET_MS * 2)
            }
        }
        assertThat(asHolder(approver) { inbox.tasks(inboxQueries.check(InboxQuery()), Instant.now()) }.total).isEqualTo(HEAVY)
    }

    @Test
    fun `My tasks with words answers within budget at 2,000 tasks`() {
        val query = inboxQueries.check(InboxQuery(q = "meghna"))
        val first = asHolder(heavyApprover) { inbox.tasks(query, Instant.now()) }
        assertThat(first.total).isEqualTo(HEAVY / MEGHNA_EVERY)
        assertThat(first.items).allSatisfy { assertThat(it.memo.subject).containsIgnoringCase("meghna") }
        val p95 = p95 { asHolder(heavyApprover) { inbox.tasks(query, Instant.now()) } }
        println("MemoPerformanceIT queryMyTasks with words, $HEAVY tasks: p95 $p95 ms")
        assertThat(p95).isLessThan(QUERY_BUDGET_MS * 2)
    }

    @Test
    fun `My tasks due first reads the due index`() {
        val query = inboxQueries.check(InboxQuery(sort = TaskSort.DUE))
        val statements = asHolder(heavyApprover) { recorder.record { inbox.tasks(query, Instant.now()) }.second }
        val page = statements.first { it.contains("order by coalesce", ignoreCase = true) }
        val plan = asHolder(heavyApprover) { explain(page) }
        println("MemoPerformanceIT queryMyTasks DUE plan:\n$plan")
        assertThat(plan).contains("workflow_task_mine_due_idx")
        // The page's other reads, for the log (redesign E04 design §13).
        statements.filter { it != page && it.trimStart().startsWith("select", ignoreCase = true) }.forEach { sql ->
            println("MemoPerformanceIT queryMyTasks plan:\n${asHolder(heavyApprover) { explain(sql) }}")
        }
    }

    /**
     * A heavy approver (redesign E04 design §13): 2,000 more memos in review, each with its open task held by one person,
     * across three memo types, a quarter without a due time and the others overdue, due soon or later; every 50th subject
     * names "Meghna". Seeded on first use; the second value is one of the types.
     */
    private val heavySeed: Pair<UUID, UUID> by lazy {
        val approver = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
        val types = mutableListOf<UUID>()
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val t = tenant.id.value
            types += dsl.fetchValue("select id from memo_type where key = 'general'") as UUID
            repeat(2) { n ->
                val id = UUID.randomUUID()
                dsl.execute(
                    "insert into memo_type (id, tenant_id, name, created_at, updated_at) values ('$id', '$t', 'Heavy $n', now(), now())",
                )
                types += id
            }
            val level = dsl.fetchValue("select id from authz_classification_level where rank = 0") as UUID
            val definition = dsl.fetchValue(SEQUENTIAL_VERSION) as UUID
            val type = "(array['${types[0]}', '${types[1]}', '${types[2]}']::uuid[])[i % 3 + 1]"
            val subject = "case when i % $MEGHNA_EVERY = 0 then 'Meghna bridge loan ' else 'Heavy memo ' end || i"
            val initiator = "md5('u' || (i % 50))::uuid"
            val due =
                "case i % 4 when 0 then null when 1 then now() - (i || ' minutes')::interval " +
                    "when 2 then now() + (i || ' seconds')::interval else now() + interval '10 days' + (i || ' minutes')::interval end"
            val at = "now() - (i || ' seconds')::interval"
            dsl.execute(
                """
                insert into memo (id, tenant_id, reference, memo_type_id, subject, classification_id, classification_rank,
                                  initiator_id, status, workflow_instance_id, current_round, created_at, updated_at)
                select md5('hm' || i)::uuid, '$t', 'M-2024-' || lpad(i::text, 5, '0'), $type, $subject, '$level', 0,
                       $initiator, 'IN_REVIEW', md5('hi' || i)::uuid, 1, $at, $at
                from generate_series(1, $HEAVY) i
                """,
            )
            dsl.execute(
                """
                insert into memo_participant (tenant_id, memo_id, user_id, kind, created_at)
                select '$t', md5('hm' || i)::uuid, '$approver', 'APPROVER', $at from generate_series(1, $HEAVY) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_instance (id, tenant_id, subject_type, subject_id, definition_version_id, initiator_id, status,
                                               current_round, current_step_id, current_assignees, created_at, updated_at)
                select md5('hi' || i)::uuid, '$t', 'memo', md5('hm' || i)::uuid, '$definition', $initiator, 'RUNNING', 1,
                       md5('hs' || i)::uuid, array['$approver'::uuid], $at, $at
                from generate_series(1, $HEAVY) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_round (id, tenant_id, instance_id, number, outcome, started_by, started_at)
                select md5('hr' || i)::uuid, '$t', md5('hi' || i)::uuid, 1, 'OPEN', $initiator, $at from generate_series(1, $HEAVY) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_step (id, tenant_id, instance_id, round_id, ordinal, type, assignee_id, state, node_id, route_index)
                select md5('hs' || i)::uuid, '$t', md5('hi' || i)::uuid, md5('hr' || i)::uuid, 1, 'APPROVE', '$approver', 'ACTIVE',
                       'route', 0
                from generate_series(1, $HEAVY) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_task (id, tenant_id, instance_id, step_id, assignee_id, state, created_at, due_at)
                select md5('hk' || i)::uuid, '$t', md5('hi' || i)::uuid, md5('hs' || i)::uuid, '$approver', 'OPEN', $at, $due
                from generate_series(1, $HEAVY) i
                """,
            )
            // The submit that made each task, which its `from` reads.
            dsl.execute(
                """
                insert into workflow_action (id, tenant_id, instance_id, seq, round, kind, actor_id, occurred_at)
                select md5('ha' || i)::uuid, '$t', md5('hi' || i)::uuid, 1, 1, 'SUBMIT', $initiator, $at from generate_series(1, $HEAVY) i
                """,
            )
            dsl.execute(
                "analyze memo, memo_type, memo_participant, memo_watch, workflow_instance, workflow_round, workflow_step, " +
                    "workflow_task, workflow_action",
            )
        }
        approver to types[1]
    }

    private val heavyApprover: UUID get() = heavySeed.first

    private val heavyType: UUID get() = heavySeed.second

    /** Each read [call] makes, timed and with its plan, for the log of a missed budget (a CI runner's plan can differ). */
    private fun printPlans(
        user: UUID,
        call: () -> Unit,
    ) {
        val statements = asHolder(user) { recorder.record(call).second }
        statements.filter { it.trimStart().startsWith("select", ignoreCase = true) }.forEach { sql ->
            println("MemoPerformanceIT over budget, statement:\n$sql\nplan:\n${asHolder(user) { explain(sql) }}")
        }
    }

    private fun explain(sql: String): String =
        tenantDsl.current().fetch("explain (analyze, buffers) $sql").joinToString("\n") { it.get(0, String::class.java) }

    private fun <T> asHolder(
        user: UUID,
        block: () -> T,
    ): T =
        ActorContext.call(ActorScope(Actor.User(user), null)) {
            TenantContext.call(tenant.id) { transactions.readInTenant(tenant.id, block) }
        }

    private fun p95(call: () -> Unit): Long = Latency.p95(WARM_UP, RUNS, call = call)

    private fun <T> asReader(block: () -> T): T =
        ActorContext.call(ActorScope(Actor.User(reader), null)) {
            TenantContext.call(tenant.id) { transactions.readInTenant(tenant.id, block) }
        }

    private companion object {
        /** The memo definition's version: every tenant has others (the built-in `action-item`, E07), not for memos. */
        const val SEQUENTIAL_VERSION =
            "select v.id from workflow_definition_version v join workflow_definition d on d.id = v.definition_id " +
                "where d.key = 'sequential-approval'"
        const val MEMOS = 10_000
        const val MINE = 300
        const val SENT = 500
        const val PAGE = 25
        const val WARM_UP = 5
        const val RUNS = 20
        const val INBOX_BUDGET_MS = 150L
        const val SENT_BUDGET_MS = 150L
        const val HEAVY = 2_000
        const val MEGHNA_EVERY = 50
        const val QUERY_BUDGET_MS = 150L
    }
}
