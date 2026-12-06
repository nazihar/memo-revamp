package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.memo.internal.MemoCounts
import com.memo.memo.internal.MemoStore
import com.memo.testsupport.Latency
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.TestDatabase
import com.memo.workflow.WorkflowQueries
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * `GET /api/v1/memos/{id}` for a busy memo (design E05 §14; test plan E05 T4): five rounds over a route of eight
 * approvers (40 steps), each round but the last returned, 200 notes across the rounds, 30 attachments and three links.
 * The reader is the holder of the open step, the heaviest view. Budget: the p95 before the counts and dates plus 20 ms,
 * with 2x headroom for shared CI runners. What T4 adds (the history and the counts query) is also timed alone, against
 * the design's 20 ms, since a whole read on a shared runner varies by more than that. The p95s and the counts query's
 * plan are printed for the log.
 */
class MemoCountsPerformanceIT : MemoIntegrationTest() {
    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var store: MemoStore

    @Autowired lateinit var counts: MemoCounts

    @Autowired lateinit var workflows: WorkflowQueries

    @Test
    fun `a busy memo reads within budget`() {
        val alice = person()
        val approvers = (1..APPROVERS).map { person() }
        val memo = aDraft(alice)
        assertThat(uploadDocument(memo, alice.session)).hasStatus(HttpStatus.CREATED)
        repeat(LINKS) { linkTo(memo, alice) }
        route(memo, alice, *approvers.toTypedArray())
        assertThat(post("/api/v1/memos/$memo/submit", alice.session, """{"remark":"For approval"}""")).hasStatusOk()
        for (round in 1..ROUNDS) {
            approvers.dropLast(1).forEach { act(memo, it, "approve") }
            if (round < ROUNDS) {
                act(memo, approvers.last(), "return", "Round $round needs another look")
                assertThat(post("/api/v1/memos/$memo/resubmit", alice.session, """{"remark":"Changed in round $round"}""")).hasStatusOk()
            }
        }
        busy(UUID.fromString(memo), alice)

        val holder = approvers.last()
        assertThat(get(memo, holder.session)).hasStatusOk()
        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(get(memo, holder.session)).hasStatusOk() }
        println("MemoCountsPerformanceIT memo read (5 rounds, 40 steps, 200 notes, 30 attachments) p95: $p95 ms")
        assertThat(p95).isLessThan(READ_BUDGET_MS * 2)

        // What E05 T4 adds to the read on its own: the history and the counts query. The design allows 20 ms.
        val id = UUID.fromString(memo)
        val facts = { asUser(holder.account) { store.find(id)!!.let { counts.of(it, workflows.history(it.workflowInstanceId!!), LINKS) } } }
        val counted = facts().counts
        assertThat(counted.notes).isGreaterThan(NOTES)
        assertThat(counted.noteRounds).isEqualTo(ROUNDS)
        assertThat(counted.attachments).isEqualTo(ATTACHMENTS)
        val added = Latency.p95(WARM_UP, RUNS) { facts() }
        println("MemoCountsPerformanceIT counts and dates alone p95: $added ms")
        println("MemoCountsPerformanceIT counts plan:\n${plan(id)}")
        assertThat(added).isLessThan(ADDED_BUDGET_MS)
    }

    /** The counts query as the planner runs it: one pass over the memo's notes and a sub-select on its attachments. */
    private fun plan(memo: UUID): String =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .fetch(
                    """
                    explain (analyze, costs off, timing off, summary off)
                    select count(*), array_agg(distinct round), array_agg(action_seq) filter (where action_seq is not null),
                           (select count(*) from memo_attachment where memo_id = '$memo' and removed_at is null)
                    from memo_note where memo_id = '$memo'
                    """,
                ).joinToString("\n") { it.get(0).toString() }
        }

    /** A numbered memo of [who]'s, linked from [memo]. */
    private fun linkTo(
        memo: String,
        who: Person,
    ) {
        val target = aDraft(who)
        uploadDocument(target, who.session)
        route(target, who, person())
        val reference = post("/api/v1/memos/$target/submit", who.session).json()["reference"].asString()
        assertThat(post("/api/v1/memos/$memo/links", who.session, """{"targetReference":"$reference","kind":"REFERS_TO"}""")).hasStatusOk()
    }

    private fun act(
        memo: String,
        approver: Person,
        action: String,
        remark: String? = null,
    ) {
        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/$action", approver.session, remark?.let { """{"remark":"$it"}""" } ?: "{}")).hasStatusOk()
    }

    /** 200 comments spread over the five rounds and 30 attachments, written straight into the tables. */
    private fun busy(
        memo: UUID,
        author: Person,
    ) {
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val t = tenant.id.value
            dsl.execute(
                """
                insert into memo_note (id, tenant_id, memo_id, round, kind, author_id, body, body_schema, body_text, created_at)
                select gen_random_uuid(), '$t', '$memo', 1 + i % $ROUNDS, 'COMMENT', '${author.id}',
                       jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph',
                           'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'Note ' || i))))),
                       1, 'Note ' || i, now() - (i || ' seconds')::interval
                from generate_series(1, $NOTES) i
                """,
            )
            dsl.execute(
                """
                insert into memo_attachment (id, tenant_id, memo_id, file_id, title, position, added_by, added_at)
                select gen_random_uuid(), '$t', '$memo', gen_random_uuid(), 'Annex ' || i || '.pdf', i - 1, '${author.id}',
                       now() - (i || ' seconds')::interval
                from generate_series(1, $ATTACHMENTS) i
                """,
            )
        }
        TestDatabase.settle("memo_note", "memo_attachment", "memo_link")
    }

    private companion object {
        const val APPROVERS = 8
        const val ROUNDS = 5
        const val LINKS = 3
        const val NOTES = 200
        const val ATTACHMENTS = 30
        const val WARM_UP = 10
        const val RUNS = 30

        /** The p95 measured before E05 T4 (see the E05 log) plus the design's 20 ms. */
        const val READ_BUDGET_MS = 65L

        /** The design's allowance for what T4 adds (design E05 §14). */
        const val ADDED_BUDGET_MS = 20L
    }
}
