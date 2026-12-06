package com.memo.platform

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.identity.UserStatus
import com.memo.identity.operator.OperatorMfa
import com.memo.jooq.tables.references.IDENTITY_USER
import com.memo.tenancy.TenantLifecycle
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.Latency
import com.memo.testsupport.anOperator
import com.memo.testsupport.operatorSession
import com.memo.testsupport.platformGet
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/**
 * The console's list at the design's volume (design E08 §7): 500 organisations, a tenth without an administrator. Budgets
 * are checked with 2x headroom for shared CI runners; the measured p95 values are printed for the log.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PlatformTenantsPerformanceIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var mfa: OperatorMfa

    @Autowired lateinit var lifecycle: TenantLifecycle

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var json: JsonMapper

    private val prefix = "perf-${UUID.randomUUID().toString().take(6)}"
    private lateinit var session: Cookie

    @BeforeAll
    fun volume() {
        ActorContext.asSystem("test") {
            (1..ORGANISATIONS).forEach { i ->
                val tenant = lifecycle.create("$prefix-%03d".format(i), "Perf Organisation $i").id
                transactions.inTenant(tenant) {
                    val admin = accounts.create("admin$i@perf.example", "Admin $i", tenantAdmin = true)
                    if (i % WITHOUT_ADMIN != 0) {
                        tenantDsl
                            .current()
                            .update(IDENTITY_USER)
                            .set(IDENTITY_USER.STATUS, UserStatus.ACTIVE.name)
                            .where(IDENTITY_USER.ID.eq(admin.id.value))
                            .execute()
                    }
                }
            }
        }
        session = mvc.operatorSession(mfa.anOperator())
    }

    @Test
    fun `a page of 50 and the No administrator filter stay within budget at 500 organisations`() {
        val page = p95 { list("q=$prefix&limit=50", expected = 50) }
        val noAdmin = p95(runs = 10) { list("q=$prefix&hasAdmin=false&limit=50", expected = ORGANISATIONS / WITHOUT_ADMIN) }
        println("PLATFORM TENANTS PERF p95 ms: page50=$page noAdmin=$noAdmin")

        assertThat(page).isLessThan(PAGE_BUDGET * HEADROOM)
        assertThat(noAdmin).isLessThan(NO_ADMIN_BUDGET * HEADROOM)
    }

    @Test
    fun `a page of the platform audit with names stays within budget`() {
        // The platform chain as the suite leaves it, not 100,000 entries: the labels add two IN reads of at most 50 ids each
        // to the chain query, which is unchanged.
        val audit =
            p95 {
                val result = mvc.platformGet("/api/v1/platform/audit?limit=50", session)
                assertThat(result).hasStatus(HttpStatus.OK)
            }
        println("PLATFORM AUDIT PERF p95 ms: page50=$audit")

        assertThat(audit).isLessThan(AUDIT_BUDGET * HEADROOM)
    }

    private fun list(
        query: String,
        expected: Int,
    ) {
        val result = mvc.platformGet("/api/v1/platform/tenants?$query", session)
        assertThat(result).hasStatus(HttpStatus.OK)
        assertThat(json.readTree(result.response.contentAsString)["items"].size()).isEqualTo(expected)
    }

    private fun p95(
        runs: Int = 20,
        block: () -> Unit,
    ): Double = Latency.p95Millis(warmUp = 2, runs = runs, call = block)

    private companion object {
        const val ORGANISATIONS = 500
        const val WITHOUT_ADMIN = 10
        const val PAGE_BUDGET = 250.0
        const val NO_ADMIN_BUDGET = 800.0
        const val AUDIT_BUDGET = 200.0
        const val HEADROOM = 2
    }
}
