package com.memo.identity.session

import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.identity.operator.OperatorMfa
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.OPERATOR_COOKIE
import com.memo.testsupport.SESSION_COOKIE
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.anOperator
import com.memo.testsupport.login
import com.memo.testsupport.onHost
import com.memo.testsupport.operatorSession
import com.memo.testsupport.platformGet
import com.memo.testsupport.platformPost
import com.memo.testsupport.postJson
import com.memo.testsupport.sendJson
import com.memo.testsupport.sessionIdOf
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.security.SecureRandom
import java.util.Base64

/**
 * NOTES 9 (redesign E03 T6, research Q3): a request that carries the session cookie but has no session behind it gets
 * 401 `session-ended` with `reason SESSION_ENDED`, so the web says "You were signed out". The answer depends only on
 * whether the cookie came, never on its value: an ended session and a made-up id read the same (threat model, V7.4).
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SessionEndedIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var operators: OperatorMfa

    private val password = aPassword()

    /** MFA relaxed for non-admins, so a password completes the sign-in. */
    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "ended", mfaRequired = false) }

    private fun signedIn(): Cookie = mvc.signIn(tenant, accounts.anActiveUser(transactions, tenant, password).email, password)

    private fun me(vararg cookies: Cookie): MvcTestResult =
        mvc
            .get()
            .uri(ME)
            .with(onHost(tenant.slug))
            .apply { if (cookies.isNotEmpty()) cookie(*cookies) }
            .exchange()

    private fun assertSessionEnded(result: MvcTestResult) {
        assertThat(result).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(result).hasContentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON)
        assertThat(result).bodyJson().extractingPath("$.type").isEqualTo("urn:memo:problem:session-ended")
        assertThat(result).bodyJson().extractingPath("$.reason").isEqualTo("SESSION_ENDED")
        assertThat(result).bodyJson().extractingPath("$.title").isEqualTo("Your session ended.")
        assertThat(result).bodyJson().extractingPath("$.status").isEqualTo(401)
    }

    private fun madeUp(name: String = SESSION_COOKIE) =
        Cookie(name, Base64.getEncoder().encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) }))

    private fun updateSession(
        cookie: Cookie,
        sql: String,
    ) = AppRoleJdbc.connect { c ->
        c.prepareStatement(sql).use {
            it.setString(1, sessionIdOf(cookie))
            assertThat(it.executeUpdate()).isOne()
        }
    }

    @Test
    fun `a session past its idle timeout ends with session-ended`() {
        val cookie = signedIn()
        // Last used in 1970: Spring Session finds it expired and drops it.
        updateSession(cookie, "update identity_http_session set last_access_time = 0, expiry_time = 0 where session_id = ?")

        assertSessionEnded(me(cookie))
    }

    @Test
    fun `a session past its absolute timeout ends with session-ended`() {
        val cookie = signedIn()
        updateSession(
            cookie,
            """
            update identity_http_session_attributes
            set attribute_bytes = convert_to(jsonb_set(convert_from(attribute_bytes, 'UTF8')::jsonb, '{expiresAt}', '"2000-01-01T00:00:00Z"')::text, 'UTF8')
            where attribute_name = 'memo.principal'
              and session_primary_id = (select primary_id from identity_http_session where session_id = ?)
            """,
        )

        assertSessionEnded(me(cookie))
    }

    @Test
    fun `a session signed out from another device in My security ends with session-ended`() {
        val user = accounts.anActiveUser(transactions, tenant, password)
        val mine = mvc.signIn(tenant, user.email, password)
        val other = mvc.signIn(tenant, user.email, password)
        val list =
            mvc
                .get()
                .uri("/api/v1/me/sessions")
                .with(onHost(tenant.slug))
                .cookie(mine)
                .exchange()
        val otherHandle = Regex("\"id\":\"([^\"]+)\",\"current\":false").find(list.response.contentAsString)!!.groupValues[1]
        assertThat(mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/me/sessions/$otherHandle", mine)).hasStatus(HttpStatus.NO_CONTENT)

        assertSessionEnded(me(other))
        assertThat(me(mine)).hasStatus(HttpStatus.OK)
    }

    @Test
    fun `a session signed out elsewhere ends with session-ended, for reads and for writes`() {
        val cookie = signedIn()
        assertThat(mvc.postJson(tenant, "/api/v1/auth/logout", cookie)).hasStatus(HttpStatus.NO_CONTENT)

        assertSessionEnded(me(cookie))
        assertSessionEnded(mvc.postJson(tenant, "/api/v1/me/recovery-codes", cookie))
    }

    @Test
    fun `a made-up cookie value gets exactly the answer an ended session gets`() {
        val ended = signedIn()
        assertThat(mvc.postJson(tenant, "/api/v1/auth/logout", ended)).hasStatus(HttpStatus.NO_CONTENT)

        val forEnded = me(ended)
        val forMadeUp = me(madeUp())
        val forEmptyish = me(Cookie(SESSION_COOKIE, "x"))
        // Decodes to bytes with NULs, which PostgreSQL refuses in a text column: still the 401, never a 500.
        val forBinary = me(Cookie(SESSION_COOKIE, Base64.getEncoder().encodeToString(byteArrayOf(0, 65, 0, 66, -1))))

        assertSessionEnded(forMadeUp)
        assertThat(forMadeUp.response.contentAsString).isEqualTo(forEnded.response.contentAsString)
        assertThat(forEmptyish.response.contentAsString).isEqualTo(forEnded.response.contentAsString)
        assertThat(forBinary.response.contentAsString).isEqualTo(forEnded.response.contentAsString)
    }

    @Test
    fun `without the session cookie it is the plain 401`() {
        val result = me(Cookie("SOMETHING_ELSE", "value"))

        assertThat(result).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(result).bodyJson().extractingPath("$.detail").isEqualTo("Authentication is required.")
        assertThat(result.response.contentAsString).doesNotContain("session-ended", "SESSION_ENDED")
        assertThat(me()).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(me().response.contentAsString).doesNotContain("session-ended", "SESSION_ENDED")
    }

    @Test
    fun `a partial session keeps mfa-required`() {
        val admin = accounts.anActiveUser(transactions, tenant, password, tenantAdmin = true)
        val partial = requireNotNull(mvc.login(tenant, admin.email, password).response.getCookie(SESSION_COOKIE))

        val result = me(partial)

        assertThat(result).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(result).bodyJson().extractingPath("$.type").isEqualTo("urn:memo:problem:mfa-required")
    }

    @Test
    fun `a public endpoint still answers with a dead cookie`() {
        val result =
            mvc
                .get()
                .uri("/api/v1/auth/session")
                .with(onHost(tenant.slug))
                .cookie(madeUp())
                .exchange()

        assertThat(result).hasStatus(HttpStatus.OK)
        assertThat(result).bodyJson().extractingPath("$.state").isEqualTo("ANONYMOUS")
    }

    @Test
    fun `on the operator console a dead operator cookie ends with session-ended, a tenant cookie does not`() {
        val operator = mvc.operatorSession(operators.anOperator())
        assertThat(mvc.platformGet(TENANTS, operator)).hasStatus(HttpStatus.OK)
        assertThat(mvc.platformPost("/api/v1/platform/auth/logout", operator)).hasStatus(HttpStatus.NO_CONTENT)

        assertSessionEnded(mvc.platformGet(TENANTS, operator))
        assertSessionEnded(mvc.platformGet(TENANTS, madeUp(OPERATOR_COOKIE)))
        assertSessionEnded(mvc.platformGet(TENANTS, Cookie(OPERATOR_COOKIE, Base64.getEncoder().encodeToString(byteArrayOf(0, 0, 0)))))
        val tenantCookieThere = mvc.platformGet(TENANTS, madeUp(SESSION_COOKIE))
        assertThat(tenantCookieThere).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(tenantCookieThere.response.contentAsString).doesNotContain("SESSION_ENDED")
    }

    @Test
    fun `on an organisation's host an operator cookie is no session cookie`() {
        val result = me(madeUp(OPERATOR_COOKIE))

        assertThat(result).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(result.response.contentAsString).doesNotContain("SESSION_ENDED")
    }

    private companion object {
        const val ME = "/api/v1/me"
        const val TENANTS = "/api/v1/platform/tenants"
    }
}
