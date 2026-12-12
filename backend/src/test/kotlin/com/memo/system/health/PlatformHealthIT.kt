package com.memo.system.health

import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.identity.operator.OperatorMfa
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.anOperator
import com.memo.testsupport.onHost
import com.memo.testsupport.operatorSession
import com.memo.testsupport.platformGet
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import tools.jackson.databind.json.JsonMapper

/**
 * The per-service status on the operator console only (ADR-0016 amendment 2026-12-12, ADR-0031): an operator gets every
 * service in the server's order; nobody else gets it, on the console's host or on an organisation's.
 */
class PlatformHealthIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var operators: OperatorMfa

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var json: JsonMapper

    @Test
    fun `an operator gets every service in order, with names and states only`() {
        val session = mvc.operatorSession(operators.anOperator())

        val result = mvc.platformGet(PATH, session)

        assertThat(result).hasStatus(HttpStatus.OK)
        assertThat(result).headers().hasValue("Cache-Control", "no-store")
        val body = result.response.contentAsString
        val tree = json.readTree(body)
        assertThat(tree.propertyNames()).containsExactlyInAnyOrder("status", "checkedAt", "components")
        assertThat(tree["status"].asString()).isEqualTo("UP")
        val components = (0 until tree["components"].size()).map { tree["components"][it] }
        val names: List<String> = components.map { it["name"].asString() }
        val states: List<String> = components.map { it["status"].asString() }
        assertThat(names).containsExactly("database", "objectStorage", "documentServer", "malwareScanner", "mail")
        // Only the database is configured in tests; the other integrations are not set up.
        assertThat(states).containsExactly("UP", "DISABLED", "DISABLED", "DISABLED", "DISABLED")
        components.forEach { assertThat(it.propertyNames()).containsExactlyInAnyOrder("name", "status") }
        assertThat(body)
            .doesNotContainIgnoringCase("version")
            .doesNotContainIgnoringCase("postgres")
            .doesNotContainIgnoringCase("localhost")
            .doesNotContainIgnoringCase("exception")
            .doesNotContain("jdbc")
    }

    @Test
    fun `anonymous callers and an organisation's users are refused, and organisation hosts do not serve it`() {
        val tenant = registry.aTestTenant(transactions, settings, "hlth", mfaRequired = false)
        val password = aPassword()
        val user = accounts.anActiveUser(transactions, tenant, password)
        val tenantCookie = mvc.signIn(tenant, user.email, password)

        assertThat(mvc.platformGet(PATH, null)).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(mvc.platformGet(PATH, tenantCookie)).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(
            mvc
                .get()
                .uri(PATH)
                .with(onHost(tenant.slug))
                .cookie(tenantCookie)
                .exchange(),
        ).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(
            mvc
                .get()
                .uri(PATH)
                .with(onHost(tenant.slug))
                .exchange(),
        ).hasStatus(HttpStatus.NOT_FOUND)
    }

    private companion object {
        const val PATH = "/api/v1/platform/health"
    }
}
