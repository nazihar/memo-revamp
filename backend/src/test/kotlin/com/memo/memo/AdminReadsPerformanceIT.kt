package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.identity.MfaSeeding
import com.memo.testsupport.Latency
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.aPassword
import com.memo.testsupport.aSetting
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.workflow.internal.SubstitutesInForce
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/**
 * Redesign E07's admin reads at the design's volumes (design §6): the check before a reassign for 20 candidates on a
 * 40-step route, the simulator's acting-for lookup for 100 members with 30 substitutions in force, the running counts
 * of a definition at 50,000 instances over 10 versions, and the distribution lists at 200 lists of 50 members. The
 * volumes are made with SQL; budgets have 2x headroom for shared CI runners, and the p95 values are printed for the log.
 */
class AdminReadsPerformanceIT : MemoIntegrationTest() {
    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var substitutes: SubstitutesInForce

    @Autowired lateinit var recorder: SqlRecorder

    @Test
    fun `the check before a reassign answers within budget for 20 candidates on a 40-step route`() {
        transactions.aSetting(settings, tenant.id, "workflow.route.max", ROUTE.toString())
        val alice = person()
        val approvers = List(ROUTE) { accounts.anActiveUser(transactions, tenant, aPassword()).id.value }
        val id = aDraft(alice)
        uploadDocument(id, alice.session)
        val version = get(id, alice.session).json()["version"].asLong()
        assertThat(put("/api/v1/memos/$id/route", alice.session, routeBody(approvers), version)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val task = read("/api/v1/admin/workflow/tasks", session).json()["items"][0]["taskId"].asString()
        // Five people later on the route and fifteen others.
        val candidates = approvers.takeLast(5) + List(CANDIDATES - 5) { accounts.anActiveUser(transactions, tenant, aPassword()).id.value }
        val body = """{"candidateIds":[${candidates.joinToString(",") { "\"$it\"" }}]}"""
        val path = "/api/v1/admin/workflow/tasks/$task/reassign-check"

        val answers = post(path, session, body).json()["candidates"]
        assertThat(answers.size()).isEqualTo(CANDIDATES)
        val statements = recorder.record { post(path, session, body) }.second
        println("AdminReadsPerformanceIT reassign-check statements (${statements.size}):\n${statements.joinToString("\n")}")

        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(post(path, session, body)).hasStatusOk() }
        println("AdminReadsPerformanceIT reassign-check, $CANDIDATES candidates, $ROUTE steps, p95: $p95 ms")
        assertThat(p95).isLessThan(CHECK_BUDGET_MS * 2)
    }

    @Test
    fun `the simulator's acting-for lookup adds little for 100 members with 30 substitutions in force`() {
        val people = List(MEMBERS) { UUID.randomUUID() }
        val t = tenant.id.value
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()

            fun substitutions(
                from: String,
                until: String,
                range: IntRange,
            ) = dsl.execute(
                """
                insert into workflow_substitution (id, tenant_id, principal_id, substitute_id, valid_from, valid_to, created_by, created_at)
                select gen_random_uuid(), '$t', (array[${people.joinToString(",") { "'$it'::uuid" }}])[i], gen_random_uuid(),
                       $from, $until, '${admin.id.value}', now()
                from generate_series(${range.first}, ${range.last}) i
                """,
            )
            // 30 in force (10 of them open-ended), 20 that ended, 20 that start later.
            substitutions("current_date - 10", "current_date + 10", 1..20)
            substitutions("current_date - 10", "null", 21..30)
            substitutions("current_date - 30", "current_date - 5", 31..50)
            substitutions("current_date + 5", "current_date + 30", 51..70)
        }
        TestDatabase.settle("workflow_substitution")

        val acting = asUser(admin) { substitutes.inForce(people) }
        assertThat(acting).hasSize(IN_FORCE)
        val p95 = Latency.p95(WARM_UP, RUNS) { asUser(admin) { substitutes.inForce(people) } }
        println("AdminReadsPerformanceIT simulator acting-for, $MEMBERS members, $IN_FORCE in force, p95: $p95 ms")
        assertThat(p95).isLessThan(ACTING_FOR_BUDGET_MS * 2)
    }

    @Test
    fun `a definition's running counts answer within budget at 50,000 instances over 10 versions`() {
        val t = tenant.id.value
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val published = dsl.fetchValue(SEQUENTIAL_VERSION) as UUID
            // Nine retired versions beside the published one, copied from it.
            dsl.execute(
                """
                insert into workflow_definition_version (id, tenant_id, definition_id, number, body, schema_version, state,
                                                         created_at, compiled)
                select gen_random_uuid(), tenant_id, definition_id, number + n, body, schema_version, 'RETIRED', created_at, compiled
                from workflow_definition_version, generate_series(1, ${VERSIONS - 1}) n where id = '$published'
                """,
            )
            // Instance i: on version (i / 10) % 10; six in ten running, one returned, three ended.
            dsl.execute(
                """
                with v as (
                    select array_agg(v.id order by v.number) ids from workflow_definition_version v
                    join workflow_definition d on d.id = v.definition_id where d.key = 'sequential-approval'
                )
                insert into workflow_instance (id, tenant_id, subject_type, subject_id, definition_version_id, initiator_id, status,
                                               current_round, current_step_id, current_assignees, created_at, updated_at)
                select gen_random_uuid(), '$t', 'memo', gen_random_uuid(), v.ids[1 + (i / 10) % $VERSIONS], '${admin.id.value}',
                       case when i % 10 < 6 then 'RUNNING' when i % 10 = 6 then 'RETURNED' else 'APPROVED' end, 1,
                       case when i % 10 < 6 then gen_random_uuid() end, '{}', now(), now()
                from v, generate_series(1, $INSTANCES) i
                """,
            )
        }
        TestDatabase.settle("workflow_definition_version", "workflow_instance")
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val path = "/api/v1/admin/workflow-definitions/sequential-approval"

        val versions = read(path, session).json()["versions"]
        assertThat(versions.size()).isEqualTo(VERSIONS)
        assertThat((0 until versions.size()).sumOf { versions[it]["running"].asInt() }).isEqualTo(INSTANCES * 7 / 10)
        val (_, statements) = recorder.record { read(path, session) }
        val running = statements.single { it.contains("group by") && it.contains("workflow_instance") }
        println("AdminReadsPerformanceIT running counts plan:\n${explain(running)}")

        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(read(path, session)).hasStatusOk() }
        println("AdminReadsPerformanceIT definition with running counts, $INSTANCES instances, p95: $p95 ms")
        assertThat(p95).isLessThan(RUNNING_BUDGET_MS * 2)
    }

    @Test
    fun `the distribution lists answer within budget at 200 lists of 50 members, without a query per list`() {
        val t = tenant.id.value
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            dsl.execute(
                """
                insert into memo_distribution_list (id, tenant_id, name, created_by, created_at)
                select md5('$t:l' || l)::uuid, '$t', 'List ' || lpad(l::text, 3, '0'), '${admin.id.value}', now()
                from generate_series(1, $LISTS) l
                """,
            )
            // Forty people from a pool of 1,000 and ten positions from a pool of 200 on each list.
            dsl.execute(
                """
                insert into memo_distribution_member (tenant_id, list_id, kind, member_id)
                select '$t', md5('$t:l' || l)::uuid, case when j <= 40 then 'USER' else 'POSITION' end,
                       case when j <= 40 then md5('$t:u' || ((l * 40 + j) % 1000)) else md5('$t:p' || ((l * 10 + j) % 200)) end::uuid
                from generate_series(1, $LISTS) l, generate_series(1, $LIST_MEMBERS) j
                """,
            )
        }
        TestDatabase.settle("memo_distribution_list", "memo_distribution_member")
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val path = "/api/v1/distribution-lists"

        val lists = read(path, session).json()
        assertThat(lists.size()).isEqualTo(LISTS)
        assertThat(lists[0]["members"].size()).isEqualTo(LIST_MEMBERS)
        val (_, statements) = recorder.record { read(path, session) }
        val shown = statements.joinToString("\n") { it.take(300) }
        println("AdminReadsPerformanceIT distribution lists statements (${statements.size}):\n$shown")
        assertThat(statements.size).isLessThan(LISTS / 10)

        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(read(path, session)).hasStatusOk() }
        println("AdminReadsPerformanceIT distribution lists, $LISTS x $LIST_MEMBERS, p95: $p95 ms")
        assertThat(p95).isLessThan(LISTS_BUDGET_MS * 2)
    }

    private fun explain(sql: String): String =
        transactions.readInTenant(tenant.id) {
            tenantDsl.current().fetch("explain (analyze, buffers) $sql").joinToString("\n") { it.get(0, String::class.java) }
        }

    private companion object {
        const val SEQUENTIAL_VERSION =
            "select v.id from workflow_definition_version v join workflow_definition d on d.id = v.definition_id " +
                "where d.key = 'sequential-approval' and v.state = 'PUBLISHED'"
        const val WARM_UP = 5
        const val RUNS = 20
        const val ROUTE = 40
        const val CANDIDATES = 20
        const val CHECK_BUDGET_MS = 100L
        const val MEMBERS = 100
        const val IN_FORCE = 30
        const val ACTING_FOR_BUDGET_MS = 20L
        const val VERSIONS = 10
        const val INSTANCES = 50_000
        const val RUNNING_BUDGET_MS = 100L
        const val LISTS = 200
        const val LIST_MEMBERS = 50
        const val LISTS_BUDGET_MS = 100L
    }
}
