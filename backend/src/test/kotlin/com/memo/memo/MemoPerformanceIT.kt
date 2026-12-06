package com.memo.memo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.jooq.tables.references.MEMO_WATCH
import com.memo.memo.internal.InboxQueries
import com.memo.memo.internal.InboxQuery
import com.memo.memo.internal.InboxSummaries
import com.memo.memo.internal.MemoBox
import com.memo.memo.internal.MemoInbox
import com.memo.memo.internal.MemoReadable
import com.memo.memo.internal.MemoStatus
import com.memo.memo.internal.MemoTeam
import com.memo.memo.internal.MemoWatches
import com.memo.memo.internal.SentStatus
import com.memo.memo.internal.TeamFilter
import com.memo.org.OrgSeeding
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.Latency
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.workflow.DueFilter
import com.memo.workflow.TaskSort
import com.memo.workflow.WorkflowQueries
import com.memo.workflow.internal.AdminSubjects
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.time.LocalDate
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * Inbox and sent box at the design's volume (design E01 §10): 10,000 memos in review with one open task each, 300 of
 * them for the reader, 500 sent by the reader. Budgets have 2x headroom for shared CI runners; the measured p95 values
 * are printed for the log. E05 extends the generator with timers. Redesign E04 T1 adds Watching at 5,000 watches and Team
 * for a unit of 500 people; T3 Home's summary and the sent box by status for a person with 2,000 tasks and 500 sent
 * memos. Each is seeded on first use.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MemoPerformanceIT : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var inbox: MemoInbox

    @Autowired lateinit var watches: MemoWatches

    @Autowired lateinit var team: MemoTeam

    @Autowired lateinit var org: OrgSeeding

    @Autowired lateinit var readable: MemoReadable

    @Autowired lateinit var summaries: InboxSummaries

    @Autowired lateinit var inboxQueries: InboxQueries

    @Autowired lateinit var recorder: SqlRecorder

    @Autowired lateinit var workflowQueries: WorkflowQueries

    @Autowired lateinit var adminSubjects: AdminSubjects

    private lateinit var tenant: TestTenant
    private lateinit var reader: UUID

    @BeforeAll
    fun volume() {
        tenant = registry.aTestTenant(transactions, settings, "memoperf")
        reader = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
        val t = tenant.id.value
        val (type, level, definition) =
            transactions.inTenant(tenant.id) {
                val dsl = tenantDsl.current()
                Triple(
                    dsl.fetchValue("select id from memo_type where key = 'general'") as UUID,
                    dsl.fetchValue("select id from authz_classification_level where rank = 0") as UUID,
                    dsl.fetchValue(SEQUENTIAL_VERSION) as UUID,
                )
            }
        // Memo i: sent by the reader for i <= 500, else by one of 50 others; its open task is the reader's for i <= 300.
        val initiator = "case when i <= $SENT then '$reader'::uuid else md5('u' || (i % 50))::uuid end"
        val assignee = "case when i <= $MINE then '$reader'::uuid else md5('a' || (i % 97))::uuid end"
        val at = "now() - (i || ' seconds')::interval"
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
        seenRows("unnest(array[$initiator, $assignee])", at)
    }

    /**
     * One stage of a volume: [load] in its own transaction, then [tables] vacuumed and analysed as their owner
     * ([TestDatabase.settle]). The application role may not ANALYZE, so an `analyze` in the load itself changed nothing and
     * the first query after a load was planned on the statistics from before it, until autovacuum came by: My tasks with
     * words ran its first page on CPU until CI's time limit (backend-hang log, 2026-12-07). Committed stage by stage, the
     * rows are also counted by any ANALYZE before the next stage checks foreign keys against them (SearchVolume).
     */
    private fun stage(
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
    private fun seenRows(
        people: String,
        at: String,
    ) {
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

    @Test
    fun `the first inbox page answers within budget at 10,000 open tasks`() {
        val first = asReader { inbox.tasks(null, PAGE) }
        assertThat(first.items).hasSize(PAGE)
        assertThat(first.items.map { it.memo.restricted }).containsOnly(false)
        assertThat(first.items.map { it.assignedAt }).isSortedAccordingTo(compareByDescending { it })
        // Memos 1 to 25, newest first: every third is unread (the seen rows of the volume).
        assertThat(first.items.count { it.unread }).isEqualTo(PAGE / UNREAD_EVERY)
        val second = asReader { inbox.tasks(first.nextCursor, PAGE) }
        assertThat(second.items.map { it.taskId }).doesNotContainAnyElementsOf(first.items.map { it.taskId })
        printSeenPlans { inbox.tasks(null, PAGE) }

        val p95 = p95 { asReader { inbox.tasks(null, PAGE) } }
        println("MemoPerformanceIT inbox first page p95: $p95 ms")
        assertThat(p95).isLessThan(INBOX_BUDGET_MS * 2)
    }

    /**
     * Redesign E07 X1, X2: Open tasks' first page as the administrators' list reads it (the page, its subjects with the
     * type's name, and the totals), newest first and blocked first, at 10,000 open tasks of which 500 are blocked. The
     * blocked tasks are restored afterwards, so the other cases keep their volume.
     */
    @Test
    fun `Open tasks' first page with its totals answers within budget, newest first and blocked first`() {
        val blocked =
            "update workflow_task set blocked_reason = 'INACTIVE' where id in " +
                "(select md5('k' || i)::uuid from generate_series($MINE + 1, $MEMOS) i where i % $BLOCKED_EVERY = 0)"
        stage("workflow_task") { dsl -> dsl.execute(blocked) }
        try {
            fun page(blockedFirst: Boolean) =
                workflowQueries.openTasks(false, null, null, PAGE, blockedFirst = blockedFirst).also { tasks ->
                    adminSubjects.of(tasks.items.map { it.subject })
                    workflowQueries.openTaskTotals(null, Instant.now())
                }
            val counts = "select count(*), count(*) filter (where blocked_reason is not null) from workflow_task where state = 'OPEN'"
            val row = asReader { tenantDsl.current().fetchSingle(counts) }
            val totals = asReader { workflowQueries.openTaskTotals(null, Instant.now()) }
            assertThat(totals.total to totals.blocked).isEqualTo(row.get(0, Int::class.java) to row.get(1, Int::class.java))
            assertThat(totals.blocked).isGreaterThanOrEqualTo(BLOCKED)
            val first = asReader { page(blockedFirst = true) }
            assertThat(first.items.map { it.blocked }).doesNotContainNull()
            val subjects = asReader { adminSubjects.of(first.items.map { it.subject }) }
            assertThat(subjects.values.map { it.typeName }).containsOnly("General memo")
            printPlans(reader) { page(blockedFirst = true) }

            for (blockedFirst in listOf(false, true)) {
                val p95 = p95 { asReader { page(blockedFirst) } }
                println("MemoPerformanceIT open tasks first page with totals, blocked first $blockedFirst, p95: $p95 ms")
                assertThat(p95).describedAs("blocked first $blockedFirst").isLessThan(OPEN_TASKS_BUDGET_MS * 2)
            }
        } finally {
            val unblock = "update workflow_task set blocked_reason = null where blocked_reason = 'INACTIVE'"
            transactions.inTenant(tenant.id) { tenantDsl.current().execute(unblock) }
        }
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
    fun `the first Watching page with its total answers within budget at 5,000 watches`() {
        val watched = watchVolume
        val first = asReader { watches.watching(null, PAGE) }
        assertThat(first.items).hasSize(PAGE)
        assertThat(first.total).isEqualTo(watched)
        assertThat(first.items.count { it.unread }).isEqualTo(PAGE / UNREAD_EVERY)
        assertThat(asReader { watches.watching(first.nextCursor, PAGE) }.total).isNull()
        printSeenPlans { watches.watching(null, PAGE) }
        // The count MemoWatchStore.watching sends with the first page, with the read rule as MemoReadable renders it.
        val count =
            asReader {
                val dsl = tenantDsl.current()
                dsl.renderInlined(
                    dsl
                        .selectCount()
                        .from(MEMO_WATCH)
                        .join(MEMO)
                        .on(MEMO.ID.eq(MEMO_WATCH.MEMO_ID))
                        .where(MEMO_WATCH.USER_ID.eq(reader), readable.condition(reader)),
                )
            }
        println("MemoPerformanceIT watching total plan:\n${explainAnalyze(count)}")

        val p95 = p95 { asReader { watches.watching(null, PAGE) } }
        println("MemoPerformanceIT watching first page with total p95: $p95 ms")
        assertThat(p95).isLessThan(WATCHING_BUDGET_MS * 2)
    }

    @Test
    fun `the first Team page with its totals answers within budget for a unit of 500 people`() {
        val head = teamVolume
        val first = asUser(head) { team.tasks(TeamFilter(), null, PAGE) }
        assertThat(first.items).hasSize(PAGE)
        val people = asUser(head) { tenantDsl.current().fetch("select user_id from org_assignment").map { it.get(0, UUID::class.java) } }
        assertThat(people).hasSize(TEAM)
        val counts =
            "select count(*), count(*) filter (where due_at < now()) from workflow_task " +
                "where state = 'OPEN' and assignee_id in (${people.joinToString(",") { "'$it'" }})"
        val row = asUser(head) { tenantDsl.current().fetchSingle(counts) }
        val expected = row.get(0, Int::class.java) to row.get(1, Int::class.java)
        assertThat(expected.first).isGreaterThanOrEqualTo(MEMOS - MINE)
        assertThat(first.total to first.overdue).isEqualTo(expected)
        assertThat(asUser(head) { team.tasks(TeamFilter(), first.nextCursor, PAGE) }.total).isNull()
        println("MemoPerformanceIT team totals plan:\n${explainAnalyze(counts)}")

        val p95 = p95 { asUser(head) { team.tasks(TeamFilter(), null, PAGE) } }
        println("MemoPerformanceIT team first page with totals p95: $p95 ms")
        assertThat(p95).isLessThan(TEAM_BUDGET_MS * 2)
    }

    @Test
    fun `Home's summary answers within budget at 2,000 tasks and 500 sent memos`() {
        val user = summaryVolume
        val counts = asUser(user) { summaries.of(Instant.now()) }
        assertThat(counts.tasks).isEqualTo(SUMMARY_TASKS)
        assertThat(counts.overdue).isEqualTo(SUMMARY_TASKS / 4)
        // A quarter is due within two hours: this week, unless those hours cross the week's end.
        assertThat(counts.dueThisWeek).isBetween(SUMMARY_TASKS / 4, SUMMARY_TASKS / 2)
        assertThat(counts.inReview to counts.returned).isEqualTo(SENT - SENT / RETURNED_EVERY to SENT / RETURNED_EVERY)
        val statements = asUser(user) { recorder.record { summaries.of(Instant.now()) }.second }
        statements.filter { it.contains("count(", ignoreCase = true) }.forEach { sql ->
            println("MemoPerformanceIT summary statement:\n$sql\nplan:\n${explainAnalyze(sql)}")
        }

        val p95 = p95 { asUser(user) { summaries.of(Instant.now()) } }
        println("MemoPerformanceIT inbox summary p95: $p95 ms")
        assertThat(p95).isLessThan(SUMMARY_BUDGET_MS * 2)
    }

    @Test
    fun `the sent box by status answers within budget at 500 sent memos, returned ones with their return`() {
        val user = summaryVolume
        val returned = asUser(user) { inbox.box(MemoBox.SENT, null, PAGE, SentStatus.RETURNED) }
        assertThat(returned.items).hasSize(PAGE)
        assertThat(returned.items).allSatisfy {
            assertThat(it.status).isEqualTo(MemoStatus.RETURNED)
            assertThat(it.returned?.remark).isEqualTo("Add the annex")
        }
        val inReview = asUser(user) { inbox.box(MemoBox.SENT, null, PAGE, SentStatus.IN_REVIEW) }
        assertThat(inReview.items).allSatisfy { assertThat(it.holders).hasSize(1) }
        val statements = asUser(user) { recorder.record { inbox.box(MemoBox.SENT, null, PAGE, SentStatus.RETURNED) }.second }
        statements.filter { it.trimStart().startsWith("select", ignoreCase = true) }.forEach { sql ->
            println("MemoPerformanceIT sent by status statement:\n$sql\nplan:\n${explainAnalyze(sql)}")
        }

        for (status in SentStatus.entries) {
            val p95 = p95 { asUser(user) { inbox.box(MemoBox.SENT, null, PAGE, status) } }
            println("MemoPerformanceIT sent box first page, status $status, p95: $p95 ms")
            assertThat(p95).describedAs("$status").isLessThan(SENT_BUDGET_MS * 2)
        }
    }

    /**
     * Home's summary (redesign E04 T3): a person who holds 2,000 open tasks (a quarter overdue, a quarter due within two
     * hours, a quarter due in ten days, a quarter without a due time) and sent 500 memos, every fifth of them returned with
     * a remark. Seeded on first use; returns the person.
     */
    private val summaryVolume: UUID by lazy {
        val user = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val t = tenant.id.value
            val type = dsl.fetchValue("select id from memo_type where key = 'general'") as UUID
            val level = dsl.fetchValue("select id from authz_classification_level where rank = 0") as UUID
            val definition = dsl.fetchValue(SEQUENTIAL_VERSION) as UUID
            val total = SUMMARY_TASKS + SENT
            // Ids mix in the tenant: memo and instance keys are global, and a bare prefix met SearchVolume's md5('sm' || i) in CI.
            // Memo i: for i <= 2,000 someone else's with the person's open task; after that the person's own, its task
            // held by one of 20 others, or returned (every fifth) with no open task.
            val mine = "i > $SUMMARY_TASKS"
            val returned = "($mine and i % $RETURNED_EVERY = 0)"
            val initiator = "case when $mine then '$user'::uuid else md5('u' || (i % 50))::uuid end"
            val holder = "case when $mine then md5('$t:t3a' || (i % 20))::uuid else '$user'::uuid end"
            val due =
                "case i % 4 when 0 then null when 1 then now() - (i || ' minutes')::interval " +
                    "when 2 then now() + interval '1 hour' + (i || ' seconds')::interval else now() + interval '10 days' end"
            val at = "now() - (i || ' seconds')::interval"
            dsl.execute(
                """
                insert into memo (id, tenant_id, reference, memo_type_id, subject, classification_id, classification_rank,
                                  initiator_id, status, workflow_instance_id, current_round, created_at, updated_at)
                select md5('$t:t3m' || i)::uuid, '$t', 'M-2023-' || lpad(i::text, 5, '0'), '$type', 'Summary memo ' || i, '$level', 0,
                       $initiator, case when $returned then 'RETURNED' else 'IN_REVIEW' end, md5('$t:t3i' || i)::uuid, 1, $at, $at
                from generate_series(1, $total) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_instance (id, tenant_id, subject_type, subject_id, definition_version_id, initiator_id, status,
                                               current_round, current_step_id, current_assignees, created_at, updated_at)
                select md5('$t:t3i' || i)::uuid, '$t', 'memo', md5('$t:t3m' || i)::uuid, '$definition', $initiator,
                       case when $returned then 'RETURNED' else 'RUNNING' end, 1,
                       case when $returned then null else md5('$t:t3s' || i)::uuid end,
                       case when $returned then array[]::uuid[] else array[$holder] end, $at, $at
                from generate_series(1, $total) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_round (id, tenant_id, instance_id, number, outcome, started_by, started_at, ended_at)
                select md5('$t:t3r' || i)::uuid, '$t', md5('$t:t3i' || i)::uuid, 1, case when $returned then 'RETURNED' else 'OPEN' end,
                       $initiator, $at, case when $returned then $at end
                from generate_series(1, $total) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_step (id, tenant_id, instance_id, round_id, ordinal, type, assignee_id, state, node_id, route_index)
                select md5('$t:t3s' || i)::uuid, '$t', md5('$t:t3i' || i)::uuid, md5('$t:t3r' || i)::uuid, 1, 'APPROVE', $holder,
                       case when $returned then 'DONE' else 'ACTIVE' end, 'route', 0
                from generate_series(1, $total) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_task (id, tenant_id, instance_id, step_id, assignee_id, state, created_at, due_at)
                select md5('$t:t3k' || i)::uuid, '$t', md5('$t:t3i' || i)::uuid, md5('$t:t3s' || i)::uuid, $holder, 'OPEN', $at,
                       case when $mine then null else $due end
                from generate_series(1, $total) i where not $returned
                """,
            )
            dsl.execute(
                """
                insert into workflow_action (id, tenant_id, instance_id, seq, round, kind, actor_id, occurred_at)
                select md5('$t:t3x' || i)::uuid, '$t', md5('$t:t3i' || i)::uuid, 1, 1, 'SUBMIT', $initiator, $at from generate_series(1, $total) i
                """,
            )
            dsl.execute(
                """
                insert into workflow_action (id, tenant_id, instance_id, seq, round, kind, actor_id, remark, occurred_at)
                select md5('$t:t3y' || i)::uuid, '$t', md5('$t:t3i' || i)::uuid, 2, 1, 'RETURN', $holder, 'Add the annex', $at
                from generate_series(1, $total) i where $returned
                """,
            )
        }
        TestDatabase.settle("memo", "workflow_instance", "workflow_round", "workflow_step", "workflow_task", "workflow_action")
        user
    }

    /**
     * Watching (redesign E04 T1): the reader watches memos 1 to 5,500 and may read the first 5,000 (by a copy where they
     * neither started nor hold it), so the total counts only those.
     */
    private val watchVolume: Int by lazy {
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val t = tenant.id.value
            dsl.execute(
                """
                insert into memo_participant (tenant_id, memo_id, user_id, kind, created_at)
                select '$t', md5('m' || i)::uuid, '$reader', 'COPY', now() from generate_series(1, $WATCHED) i
                on conflict do nothing
                """,
            )
            dsl.execute(
                """
                insert into memo_watch (tenant_id, memo_id, user_id, reason, created_at)
                select '$t', md5('m' || i)::uuid, '$reader', 'MANUAL', now() - (i || ' seconds')::interval
                from generate_series(1, ${WATCHED + UNREADABLE_WATCHES}) i
                """,
            )
        }
        TestDatabase.settle("memo_participant", "memo_watch")
        WATCHED
    }

    /**
     * Team (redesign E04 T1): a unit of 500 seated people, its head and 499 officers. The officers are the volume's other
     * assignees, 97 of whom hold about 100 open tasks each. Returns the head.
     */
    private val teamVolume: UUID by lazy {
        val head = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
        val entity = UUID.randomUUID()
        val unit = UUID.randomUUID()
        val position = UUID.randomUUID()
        val since = LocalDate.now().minusYears(1)
        ActorContext.call(ActorScope(Actor.User(head), null)) {
            TenantContext.call(tenant.id) {
                transactions.inTenant(tenant.id) {
                    org.legalEntity(entity, "Bank", since)
                    org.unit(unit, entity, null, "OPS", "Operations", since)
                    org.position(position, unit, "Head of Operations", true, since)
                    org.assignment(position, head, since)
                    val dsl = tenantDsl.current()
                    val t = tenant.id.value
                    dsl.execute(
                        """
                        insert into org_position (id, tenant_id, unit_id, title, head, valid_from, created_at, updated_at)
                        select md5('p' || n)::uuid, '$t', '$unit', 'Officer ' || n, false, '$since', now(), now()
                        from generate_series(1, ${TEAM - 1}) n
                        """,
                    )
                    dsl.execute(
                        """
                        insert into org_assignment (id, tenant_id, user_id, position_id, valid_from, created_at, updated_at)
                        select md5('o' || n)::uuid, '$t', md5('a' || (n - 1))::uuid, md5('p' || n)::uuid, '$since', now(), now()
                        from generate_series(1, ${TEAM - 1}) n
                        """,
                    )
                }
            }
        }
        TestDatabase.settle("org_position", "org_assignment")
        head
    }

    private fun explainAnalyze(sql: String): String =
        asReader {
            tenantDsl
                .current()
                .fetch("explain (analyze, buffers) ${sql.trimIndent()}")
                .joinToString("\n") { it.get(0, String::class.java) }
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
                val first = asUser(user) { inbox.tasks(query, Instant.now()) }
                val total = checkNotNull(first.total) { name }
                assertThat(first.items.size).describedAs(name).isEqualTo(minOf(total, InboxQueries.DEFAULT_LIMIT))
                val p95 = p95 { asUser(user) { inbox.tasks(query, Instant.now()) } }
                println("MemoPerformanceIT queryMyTasks first page with total, $tasks tasks, $name ($total): p95 $p95 ms")
                if (p95 >= QUERY_BUDGET_MS * 2) printPlans(user) { inbox.tasks(query, Instant.now()) }
                assertThat(p95).describedAs("$tasks tasks, $name").isLessThan(QUERY_BUDGET_MS * 2)
            }
        }
        assertThat(asUser(approver) { inbox.tasks(inboxQueries.check(InboxQuery()), Instant.now()) }.total).isEqualTo(HEAVY)
    }

    @Test
    fun `My tasks with words answers within budget at 2,000 tasks`() {
        val query = inboxQueries.check(InboxQuery(q = "meghna"))
        val first = asUser(heavyApprover) { inbox.tasks(query, Instant.now()) }
        assertThat(first.total).isEqualTo(HEAVY / MEGHNA_EVERY)
        assertThat(first.items).allSatisfy { assertThat(it.memo.subject).containsIgnoringCase("meghna") }
        val p95 = p95 { asUser(heavyApprover) { inbox.tasks(query, Instant.now()) } }
        println("MemoPerformanceIT queryMyTasks with words, $HEAVY tasks: p95 $p95 ms")
        assertThat(p95).isLessThan(QUERY_BUDGET_MS * 2)
    }

    @Test
    fun `My tasks due first reads the due index`() {
        val query = inboxQueries.check(InboxQuery(sort = TaskSort.DUE))
        val statements = asUser(heavyApprover) { recorder.record { inbox.tasks(query, Instant.now()) }.second }
        val page = statements.first { it.contains("order by coalesce", ignoreCase = true) }
        val plan = asUser(heavyApprover) { explain(page) }
        println("MemoPerformanceIT queryMyTasks DUE plan:\n$plan")
        // Which plan wins depends on the estimates: under row security the tenant is a parameter, and on CI's database,
        // with thousands of test tenants, the planner expects a tenant to hold a row or two, so any index will do. What
        // must hold is that the index serves the order, which needs the query's expression to match the index's: with
        // sorting priced out, the only plan without a sort is an ordered scan of the due index.
        val ordered =
            asUser(heavyApprover) {
                tenantDsl.current().execute("set local enable_sort = off")
                explain(page)
            }
        println("MemoPerformanceIT queryMyTasks DUE plan without a sort:\n$ordered")
        assertThat(ordered).contains("workflow_task_mine_due_idx").doesNotContain("Sort Key")
        // The page's other reads, for the log (redesign E04 design §13).
        statements.filter { it != page && it.trimStart().startsWith("select", ignoreCase = true) }.forEach { sql ->
            println("MemoPerformanceIT queryMyTasks plan:\n${asUser(heavyApprover) { explain(sql) }}")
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
        }
        // After the commit (stage): the first query on these rows was otherwise planned on the statistics from before them.
        TestDatabase.settle(
            "memo",
            "memo_type",
            "memo_participant",
            "memo_watch",
            "workflow_instance",
            "workflow_round",
            "workflow_step",
            "workflow_task",
            "workflow_action",
        )
        approver to types[1]
    }

    private val heavyApprover: UUID get() = heavySeed.first

    private val heavyType: UUID get() = heavySeed.second

    /** Each read [call] makes, timed and with its plan, for the log of a missed budget (a CI runner's plan can differ). */
    private fun printPlans(
        user: UUID,
        call: () -> Unit,
    ) {
        val statements = asUser(user) { recorder.record(call).second }
        statements.filter { it.trimStart().startsWith("select", ignoreCase = true) }.forEach { sql ->
            println("MemoPerformanceIT over budget, statement:\n$sql\nplan:\n${asUser(user) { explain(sql) }}")
        }
    }

    /** The plan of each statement of [call] that joins `memo_last_seen` (redesign E05 T2), for the log. */
    private fun printSeenPlans(call: () -> Unit) {
        val statements = asReader { recorder.record(call).second }.filter { it.contains("memo_last_seen") }
        assertThat(statements).isNotEmpty()
        statements.forEach { sql -> println("MemoPerformanceIT unread join:\n$sql\nplan:\n${asReader { explain(sql) }}") }
    }

    private fun explain(sql: String): String =
        tenantDsl.current().fetch("explain (analyze, buffers) $sql").joinToString("\n") { it.get(0, String::class.java) }

    private fun p95(call: () -> Unit): Long = Latency.p95(WARM_UP, RUNS, call = call)

    private fun <T> asUser(
        user: UUID,
        block: () -> T,
    ): T =
        ActorContext.call(ActorScope(Actor.User(user), null)) {
            TenantContext.call(tenant.id) { transactions.readInTenant(tenant.id, block) }
        }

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
        const val WATCHED = 5_000
        const val UNREADABLE_WATCHES = 500
        const val TEAM = 500
        const val WATCHING_BUDGET_MS = 150L
        const val TEAM_BUDGET_MS = 300L
        const val SUMMARY_TASKS = 2_000
        const val RETURNED_EVERY = 5
        const val SUMMARY_BUDGET_MS = 100L
        const val HEAVY = 2_000
        const val MEGHNA_EVERY = 50
        const val QUERY_BUDGET_MS = 150L
        const val UNREAD_EVERY = 3
        const val BLOCKED = 500
        const val BLOCKED_EVERY = 19
        const val OPEN_TASKS_BUDGET_MS = 150L
    }
}
