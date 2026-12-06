package com.memo.memo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.memo.internal.MemoVisits
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.Latency
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aTestTenant
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/**
 * The visit at the design's volume (design E05 §14, ADR-0073): 1,000,000 `memo_last_seen` rows over 100,000 memos, and a
 * busy memo with 200 actions, 200 notes, 30 attachments and 20 document versions, half of each since the reader's last
 * visit. Every timed call is a reader's new visit with the whole window to read (one reader per call), so the five
 * probes always find their rows. Budget 100 ms with 2x headroom for shared CI runners; the p95 and the plans of the
 * upsert and the notes probe are printed for the log.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MemoVisitPerformanceIT : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var visits: MemoVisits

    private lateinit var tenant: TestTenant
    private lateinit var busy: UUID
    private lateinit var readers: List<UUID>
    private var next = 0

    /**
     * In two stages, each committed and then vacuumed and analysed as the tables' owner ([TestDatabase.settle]): the memos,
     * then everything that checks a foreign key against them. In one transaction, an autovacuum ANALYZE during the load
     * counted none of the uncommitted memos, and the foreign-key check of each of the 1,000,000 seen rows then walked the
     * tenant's 100,000 memos: CI ran that insert on CPU until the job's time limit (backend-hang log, 2026-12-07).
     */
    @BeforeAll
    fun volume() {
        tenant = registry.aTestTenant(transactions, settings, "visitperf")
        val t = tenant.id.value
        val at = "now() - (i || ' seconds')::interval"
        val (type, level) =
            transactions.inTenant(tenant.id) {
                val dsl = tenantDsl.current()
                val type = dsl.fetchValue("select id from memo_type where key = 'general'") as UUID
                val level = dsl.fetchValue("select id from authz_classification_level where rank = 0") as UUID
                dsl.execute(
                    """
                    insert into memo (id, tenant_id, reference, memo_type_id, subject, classification_id, classification_rank,
                                      initiator_id, status, current_round, created_at, updated_at, news_at)
                    select md5('vm' || i)::uuid, '$t', 'V-2025-' || lpad(i::text, 6, '0'), '$type', 'Visited memo ' || i, '$level',
                           0, md5('vi' || (i % 50))::uuid, 'DRAFT', 0, $at, $at, $at
                    from generate_series(0, ${MEMOS - 1}) i
                    """,
                )
                type to level
            }
        TestDatabase.settle("memo")
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val definition = dsl.fetchValue(SEQUENTIAL_VERSION) as UUID
            busy = dsl.fetchValue("select md5('vbusy')::uuid") as UUID
            // Ten readers per memo: (reader i / 100,000, memo i % 100,000).
            dsl.execute(
                """
                insert into memo_last_seen (tenant_id, user_id, memo_id, seen_at, previous_seen_at, visit_id)
                select '$t', md5('vu' || (i / $MEMOS))::uuid, md5('vm' || (i % $MEMOS))::uuid, $at, $at - interval '1 day',
                       md5('vv' || i)::uuid
                from generate_series(0, ${SEEN_ROWS - 1}) i
                """,
            )
            busyMemo(dsl, t, type, level, definition)
            readers = dsl.fetch("select md5('vr' || i)::uuid from generate_series(1, $READERS) i order by i").map { it.get(0) as UUID }
        }
        TestDatabase.settle(
            "memo",
            "memo_last_seen",
            "memo_participant",
            "memo_note",
            "memo_attachment",
            "files_file",
            "files_version",
            "workflow_instance",
            "workflow_action",
        )
    }

    /** The busy memo, its readers (one per timed call, each last here an hour ago) and its history, half before that. */
    private fun busyMemo(
        dsl: DSLContext,
        t: UUID,
        type: UUID,
        level: UUID,
        definition: UUID,
    ) {
        document(dsl, t)
        dsl.execute(
            """
            insert into memo (id, tenant_id, reference, memo_type_id, subject, classification_id, classification_rank,
                              initiator_id, status, workflow_instance_id, document_file_id, current_round, created_at, updated_at,
                              news_at)
            values ('$busy', '$t', 'V-BUSY', '$type', 'Busy memo', '$level', 0, md5('vi1')::uuid, 'IN_REVIEW',
                    md5('vinst')::uuid, md5('vfile')::uuid, 1, now() - interval '3 hours', now(), now())
            """,
        )
        dsl.execute(
            """
            insert into workflow_instance (id, tenant_id, subject_type, subject_id, definition_version_id, initiator_id, status,
                                           current_round, current_step_id, current_assignees, created_at, updated_at)
            values (md5('vinst')::uuid, '$t', 'memo', '$busy', '$definition', md5('vi1')::uuid, 'RUNNING', 1, md5('vstep')::uuid,
                    array[md5('vi2')::uuid], now() - interval '3 hours', now())
            """,
        )
        history(dsl, t)
        dsl.execute(
            """
            insert into memo_participant (tenant_id, memo_id, user_id, kind, created_at)
            select '$t', '$busy', md5('vr' || i)::uuid, 'SHARED', now() - interval '3 hours' from generate_series(1, $READERS) i
            """,
        )
        dsl.execute(
            """
            insert into memo_last_seen (tenant_id, user_id, memo_id, seen_at, previous_seen_at, visit_id)
            select '$t', md5('vr' || i)::uuid, '$busy', now() - interval '1 hour', now() - interval '1 day', md5('vrv' || i)::uuid
            from generate_series(1, $READERS) i
            """,
        )
    }

    /** The document file with its versions, by others (`vi` users). */
    private fun document(
        dsl: DSLContext,
        t: UUID,
    ) {
        dsl.execute(
            """
            insert into files_file (id, tenant_id, purpose, owner_id, version_count, created_by, created_at)
            values (md5('vfile')::uuid, '$t', 'memo.document', '$busy', 0, md5('vi1')::uuid, now() - interval '3 hours')
            """,
        )
        dsl.execute(
            """
            insert into files_version (id, tenant_id, file_id, number, original_name, media_type, size_bytes, sha256, bucket,
                                       object_key, ciphertext_bytes, keyset_key_id, scan_engine, lock_state, uploaded_by, uploaded_at)
            select md5('vver' || i)::uuid, '$t', md5('vfile')::uuid, i, 'memo.docx',
                   'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 1000, sha256(i::text::bytea), 'work',
                   't/$t/' || translate(substr(md5('vkey' || i), 1, 26), '01890', 'wxyzq'), 1100, 1, 'test', 'NONE',
                   md5('vi' || (i % 3))::uuid, ${STEP.format(VERSIONS)}
            from generate_series(1, $VERSIONS) i
            """,
        )
        dsl.execute(
            "update files_file set current_version_id = md5('vver$VERSIONS')::uuid, version_count = $VERSIONS " +
                "where id = md5('vfile')::uuid",
        )
    }

    /** 200 actions, 200 notes and 30 attachments by others (`vi` users), spread over the last two hours. */
    private fun history(
        dsl: DSLContext,
        t: UUID,
    ) {
        dsl.execute(
            """
            insert into workflow_action (id, tenant_id, instance_id, seq, round, kind, actor_id, remark, occurred_at)
            select md5('vact' || i)::uuid, '$t', md5('vinst')::uuid, i, 1,
                   case when i % 10 = 0 then 'RESUBMIT' when i % 2 = 0 then 'RECOMMEND' else 'APPROVE' end,
                   md5('vi' || (i % 7))::uuid, 'Remark ' || i, ${STEP.format(ACTIONS)}
            from generate_series(1, $ACTIONS) i
            """,
        )
        dsl.execute(
            """
            insert into memo_note (id, tenant_id, memo_id, round, kind, author_id, body, body_schema, body_text, created_at)
            select md5('vnote' || i)::uuid, '$t', '$busy', 1, 'COMMENT', md5('vi' || (i % 9))::uuid,
                   jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph',
                       'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'Note ' || i))))),
                   1, 'Note ' || i, ${STEP.format(NOTES)}
            from generate_series(1, $NOTES) i
            """,
        )
        dsl.execute(
            """
            insert into memo_attachment (id, tenant_id, memo_id, file_id, title, position, added_by, added_at)
            select md5('vatt' || i)::uuid, '$t', '$busy', md5('vattf' || i)::uuid, 'Annex ' || i || '.pdf', i - 1,
                   md5('vi' || (i % 4))::uuid, ${STEP.format(ATTACHMENTS)}
            from generate_series(1, $ATTACHMENTS) i
            """,
        )
    }

    @Test
    fun `a visit to a busy memo answers within budget at 1,000,000 rows`() {
        val first = visit()
        val changes = checkNotNull(first.changes)
        assertThat(changes.decisions.size + changes.resubmissions.size).isEqualTo(ACTIONS / 2)
        assertThat(changes.notes!!.count).isEqualTo(NOTES / 2)
        assertThat(changes.attachments).hasSize(ATTACHMENTS / 2)
        assertThat(changes.document!!.to).isEqualTo(VERSIONS)
        assertThat(changes.document.from).isEqualTo(VERSIONS / 2)
        val p95 = p95 { visit() }
        println("MemoVisitPerformanceIT visit (busy memo, 1,000,000 rows) p95: $p95 ms")
        println("MemoVisitPerformanceIT plans:\n${plans()}")
        assertThat(p95).isLessThan(VISIT_BUDGET_MS * 2)
    }

    /** A new visit by the next reader who has not visited yet in this run. */
    private fun visit() =
        readers[next++].let { reader ->
            ActorContext.call(ActorScope(Actor.User(reader), null)) {
                TenantContext.call(tenant.id) { transactions.inTenant(tenant.id) { visits.visit(busy, UUID.randomUUID()) } }
            }
        }

    /** The upsert on the primary key and the notes probe on `(tenant_id, memo_id, created_at)`, as the planner runs them. */
    private fun plans(): String =
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val upsert =
                dsl.fetch(
                    """
                    explain (analyze, costs off, timing off, summary off)
                    insert into memo_last_seen (tenant_id, user_id, memo_id, seen_at, visit_id)
                    values ('${tenant.id.value}', md5('vu3')::uuid, md5('vm42')::uuid, now(), gen_random_uuid())
                    on conflict (tenant_id, user_id, memo_id) do update
                        set previous_seen_at = memo_last_seen.seen_at, seen_at = excluded.seen_at, visit_id = excluded.visit_id
                        where memo_last_seen.visit_id is distinct from excluded.visit_id
                    """,
                )
            val notes =
                dsl.fetch(
                    """
                    explain (analyze, costs off, timing off, summary off)
                    select author_id, created_at from memo_note
                    where memo_id = '$busy' and created_at > now() - interval '1 hour' and created_at <= now()
                    order by created_at
                    """,
                )
            (upsert + notes).joinToString("\n") { it.get(0).toString() }
        }

    private fun p95(call: () -> Unit): Long = Latency.p95(WARM_UP, RUNS, call = call)

    private companion object {
        const val SEQUENTIAL_VERSION =
            "select v.id from workflow_definition_version v join workflow_definition d on d.id = v.definition_id " +
                "where d.key = 'sequential-approval'"
        const val MEMOS = 100_000
        const val SEEN_ROWS = 1_000_000

        // The busy memo's times run from 2 hours ago (i = 1) to now: the first half is older than the readers' last visit.
        const val STEP = "now() - interval '2 hours' + (i || ' seconds')::interval * (7200.0 / %d)"
        const val ACTIONS = 200
        const val NOTES = 200
        const val ATTACHMENTS = 30
        const val VERSIONS = 20
        const val WARM_UP = 5
        const val RUNS = 20

        /** One reader per call: the first check, the warm-up and three rounds of runs. */
        const val READERS = 1 + WARM_UP + RUNS * Latency.ROUNDS + 10
        const val VISIT_BUDGET_MS = 100L
    }
}
