package com.memo.identity.mfa

import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.ageSessionFactors
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.login
import com.memo.testsupport.postJson
import com.memo.testsupport.sessionCookie
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.json.JsonMapper
import java.time.Instant

/**
 * Replacing the authenticator needs a fresh step-up (E06-i, threat model "a stolen session replaces the authenticator"):
 * the first enrolment during sign-in is unchanged; from a complete session whose second factor is older than the window,
 * starting and confirming a new enrolment answer 401 `step-up-required`; with a fresh step-up the new authenticator and
 * codes replace the old ones.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class MfaReenrolStepUpIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var json: JsonMapper

    private val password = aPassword()

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "reenrol") }

    private fun MvcTestResult.path(path: String): String = json.readTree(response.contentAsString).at(path).asString()

    private fun code(
        secret: String,
        offset: Long = 0,
    ) = Totp.code(Totp.decodeBase32(secret), Totp.step(Instant.now()) + offset)

    /** A user who enrolled during sign-in (the first enrolment, no step-up): the secret, the codes and the complete session. */
    private fun enrolled(): Triple<String, List<String>, Cookie> {
        val user = accounts.anActiveUser(transactions, tenant, password)
        val partial = mvc.login(tenant, user.email, password).sessionCookie()!!
        val enrolment = mvc.postJson(tenant, "/api/v1/auth/mfa/enrolment", partial)
        assertThat(enrolment).hasStatus(HttpStatus.OK)
        val secret = enrolment.path("/secret")
        val confirmed = mvc.postJson(tenant, "/api/v1/auth/mfa/enrolment/confirm", partial, """{"code":"${code(secret)}"}""")
        assertThat(confirmed).hasStatus(HttpStatus.OK)
        val node = json.readTree(confirmed.response.contentAsString).at("/recoveryCodes")
        return Triple(secret, (0 until node.size()).map { node.get(it).asString() }, confirmed.sessionCookie()!!)
    }

    @Test
    fun `without a fresh step-up a complete session cannot start or confirm a new enrolment`() {
        val (_, _, session) = enrolled()
        ageSessionFactors(session)

        val started = mvc.postJson(tenant, "/api/v1/auth/mfa/enrolment", session)
        assertThat(started).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(started.path("/type")).isEqualTo("urn:memo:problem:step-up-required")
        val confirmed = mvc.postJson(tenant, "/api/v1/auth/mfa/enrolment/confirm", session, """{"code":"123456"}""")
        assertThat(confirmed).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(confirmed.path("/type")).isEqualTo("urn:memo:problem:step-up-required")
    }

    @Test
    fun `with a fresh step-up the new authenticator and codes replace the old ones`() {
        val (oldSecret, oldCodes, stale) = enrolled()
        ageSessionFactors(stale)
        // Step-up with a recovery code: a TOTP code would spend the time step the new authenticator's confirmation needs
        // (each time step is usable once per person).
        val stepped = mvc.postJson(tenant, "/api/v1/auth/step-up", stale, """{"code":"${oldCodes.last()}"}""")
        assertThat(stepped).hasStatus(HttpStatus.NO_CONTENT)
        val session = stepped.sessionCookie(stale)!!

        val started = mvc.postJson(tenant, "/api/v1/auth/mfa/enrolment", session)
        assertThat(started).hasStatus(HttpStatus.OK)
        val newSecret = started.path("/secret")
        assertThat(newSecret).isNotEqualTo(oldSecret)
        val confirmed = mvc.postJson(tenant, "/api/v1/auth/mfa/enrolment/confirm", session, """{"code":"${code(newSecret, 1)}"}""")
        assertThat(confirmed).hasStatus(HttpStatus.OK)
        val node = json.readTree(confirmed.response.contentAsString).at("/recoveryCodes")
        val newCodes = (0 until node.size()).map { node.get(it).asString() }
        assertThat(newCodes).doesNotContainAnyElementsOf(oldCodes)

        // The old codes are refused at the next sign-in; a new one works.
        val user = json.readTree(confirmed.response.contentAsString).at("/session/user/email").asString()
        val partial = mvc.login(tenant, user, password).sessionCookie()!!
        assertThat(
            mvc.postJson(tenant, "/api/v1/auth/mfa", partial, """{"code":"${oldCodes.first()}"}"""),
        ).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(mvc.postJson(tenant, "/api/v1/auth/mfa", partial, """{"code":"${newCodes.first()}"}""")).hasStatus(HttpStatus.OK)
    }

    @Test
    fun `a person who never enrolled may enrol from a complete session without a step-up`() {
        val relaxed = registry.aTestTenant(transactions, settings, "reenrol-relaxed", mfaRequired = false)
        val user = accounts.anActiveUser(transactions, relaxed, password)
        val session = mvc.login(relaxed, user.email, password).sessionCookie()!!
        ageSessionFactors(session)

        assertThat(mvc.postJson(relaxed, "/api/v1/auth/mfa/enrolment", session)).hasStatus(HttpStatus.OK)
    }
}
