package com.memo.notification

import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.Latency
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.assertj.MockMvcTester
import java.util.UUID

/**
 * The notification list at volume (E06-a, design E06 §11): one person's 20,000 notices over 13 months, 5% unread, a
 * mix of tasks, mentions, invitations, actions and roles. A page of 50 with the filters and the context answers within
 * the design's 80 ms p95, with 2x headroom for shared CI runners. The p95s are printed for the log.
 */
class NotificationPerformanceIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var tenantDsl: TenantDsl

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "notify-volume", mfaRequired = false) }

    @Test
    fun `a page of 50 of 20,000 notices, filtered and with context, answers within budget`() {
        val password = aPassword()
        val reader = accounts.anActiveUser(transactions, tenant, password)
        fill(reader.id.value)
        val cookie = mvc.signIn(tenant, reader.email, password)

        val queries =
            mapOf(
                "first page" to "",
                "unread" to "&unread=true",
                "workflow" to "&category=WORKFLOW",
                "unread calendar and administration" to "&unread=true&category=CALENDAR,ADMINISTRATION",
            )
        queries.forEach { (name, query) ->
            val uri = "/api/v1/me/notifications?limit=$PAGE$query"
            val call = {
                assertThat(
                    mvc
                        .get()
                        .uri(uri)
                        .with(onHost(tenant.slug))
                        .cookie(cookie)
                        .exchange(),
                ).hasStatusOk()
            }
            val p95 = Latency.p95(WARM_UP, RUNS) { call() }
            println("NotificationPerformanceIT $name (20,000 notices, 50 a page) p95: $p95 ms")
            assertThat(p95).describedAs(name).isLessThan(BUDGET_MS * 2)
        }
        assertThat(second(cookie)).isTrue()
    }

    /** The cursor's second page is served too (the keyset holds at volume). */
    private fun second(cookie: Cookie): Boolean {
        val first =
            mvc
                .get()
                .uri("/api/v1/me/notifications?limit=$PAGE&unread=true")
                .with(onHost(tenant.slug))
                .cookie(cookie)
                .exchange()
        val cursor = Regex("\"nextCursor\":\"([^\"]+)\"").find(first.response.contentAsString)?.groupValues?.get(1) ?: return false
        val next =
            mvc
                .get()
                .uri("/api/v1/me/notifications?limit=$PAGE&unread=true&cursor=$cursor")
                .with(onHost(tenant.slug))
                .cookie(cookie)
                .exchange()
        return next.response.status == 200
    }

    /** 20,000 notices of [user]'s over 13 months, 1 in 20 unread, written straight into the table and analysed. */
    private fun fill(user: UUID) {
        val kinds = KINDS.joinToString(",") { (kind, _) -> "('${kind.name}', '${kind.category.name}')" }
        val links = KINDS.joinToString(",") { (kind, link) -> "('${kind.name}', '$link')" }
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            dsl.execute(
                """
                insert into notification_item (id, tenant_id, user_id, kind, category, params, link, created_at, read_at)
                select gen_random_uuid(), '${tenant.id.value}', '$user', k.kind, k.category,
                       jsonb_build_object('reference', 'M' || i || '/2026', 'unitId', md5('unit' || i % 40)::uuid::text),
                       l.link || md5('obj' || i % 500)::uuid,
                       now() - (i * interval '29 minutes'),
                       case when i % 20 = 0 then null else now() - (i * interval '28 minutes') end
                from generate_series(1, $ROWS) i
                join (select row_number() over () - 1 as n, kind, category from (values $kinds) v(kind, category)) k
                  on k.n = i % ${KINDS.size}
                join (values $links) l(kind, link) on l.kind = k.kind
                """,
            )
        }
        TestDatabase.settle("notification_item")
    }

    private companion object {
        const val ROWS = 20_000
        const val PAGE = 50
        const val WARM_UP = 10
        const val RUNS = 30

        /** The design's p95 for a page of 50 with the filters and the context (design E06 §11). */
        const val BUDGET_MS = 80L

        val KINDS =
            listOf(
                NotificationKind.TASK_ASSIGNED to "/memos/",
                NotificationKind.MEMO_MENTIONED to "/memos/",
                NotificationKind.MEMO_APPROVED to "/memos/",
                NotificationKind.MEETING_INVITATION to "/meetings/",
                NotificationKind.ACTION_DUE_SOON to "/actions/",
                NotificationKind.ROLE_GRANTED to "/admin/roles/",
            )
    }
}
