package com.memo.identity

import com.memo.common.tenant.TenantTransactions
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aClientIp
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.fromIp
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.json.JsonMapper

/**
 * The password's minimum (E06-h, design E06 §5): `GET /auth/password-rules` answers the organisation's minimum to anyone
 * on its host, rate-limited per address, and a too-short password is refused with `TOO_SHORT` and that `minLength`.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PasswordRulesIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var json: JsonMapper

    /** An organisation whose minimum is 15. */
    private val tenant: TestTenant by lazy {
        registry.aTestTenant(transactions, settings, "pwrules", mfaRequired = false).also { t ->
            transactions.inTenant(t.id) { settings.put(UserAccounts.MIN_LENGTH_SETTING, "15") }
        }
    }

    private fun rules(
        slug: String,
        ip: String = aClientIp(),
    ): MvcTestResult =
        mvc
            .get()
            .uri("/api/v1/auth/password-rules")
            .with(onHost(slug))
            .with(fromIp(ip))
            .exchange()

    @Test
    fun `anyone on the host reads the organisation's minimum`() {
        val answer = rules(tenant.slug)

        assertThat(answer).hasStatusOk()
        assertThat(answer).bodyJson().extractingPath("$.minLength").isEqualTo(15)
        assertThat(answer).bodyJson().extractingPath("$.maxLength").isEqualTo(128)
        assertThat(answer.response.getHeader("Cache-Control")).contains("no-store")
    }

    @Test
    fun `an organisation that set nothing answers the default`() {
        val plain = registry.aTestTenant(transactions, settings, "pwrules-default")

        assertThat(rules(plain.slug)).bodyJson().extractingPath("$.minLength").isEqualTo(12)
    }

    @Test
    fun `an unknown host is refused as for every sign-in call`() {
        assertThat(rules("nobody-here").response.status).isNotEqualTo(200)
    }

    @Test
    fun `the read is rate-limited per address`() {
        val ip = aClientIp()
        repeat(60) { assertThat(rules(tenant.slug, ip)).hasStatusOk() }

        // The bucket refills smoothly (one a second), so a few more may pass while the first 60 were sent.
        val refused = generateSequence { rules(tenant.slug, ip).response.status }.take(60).firstOrNull { it != 200 }
        assertThat(refused).isEqualTo(429)
        assertThat(rules(tenant.slug)).hasStatusOk()
    }

    @Test
    fun `a password one character short is refused with TOO_SHORT and the minimum`() {
        val password = aPassword()
        val user = accounts.anActiveUser(transactions, tenant, password)
        val session = mvc.signIn(tenant, user.email, password)

        val refused =
            mvc.sendJson(
                HttpMethod.PUT,
                tenant,
                "/api/v1/me/password",
                session,
                """{"currentPassword":"$password","newPassword":"${"q7#Lm2&vX9!pT4z".take(14)}"}""",
            )

        assertThat(refused).hasStatus(400)
        val error = json.readTree(refused.response.contentAsString).at("/errors").first { it.at("/code").asString() == "TOO_SHORT" }
        assertThat(error.at("/field").asString()).isEqualTo("newPassword")
        assertThat(error.at("/minLength").asInt()).isEqualTo(15)
    }
}
