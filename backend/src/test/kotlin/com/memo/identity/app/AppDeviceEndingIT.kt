package com.memo.identity.app

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.MfaSeeding
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.identity.auth.AuthSettings
import com.memo.tenancy.TenantLifecycle
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.Audit
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestPhone
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import com.memo.testsupport.signInWithCode
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester

/** Every way a connected phone's sign-in ends (phase 6 E01 design §4; ADR-0089). */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AppDeviceEndingIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var lifecycle: TenantLifecycle

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var dsl: DSLContext

    private val password = aPassword()
    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "app-end", mfaRequired = false) }
    private val admin: Cookie by lazy { mvc.adminSession(tenant, accounts, transactions, mfaSeeding) }

    private inner class Connected(
        on: TestTenant = tenant,
    ) {
        val account: UserAccount = accounts.anActiveUser(transactions, on, password)
        val session: Cookie = mvc.signIn(on, account.email, password)
        val phone = TestPhone(mvc, on).connect(session)
        val id = phone.deviceId()
    }

    private fun assertEnded(
        connected: Connected,
        why: AppEnding,
    ) {
        assertThat(connected.phone.get("/api/v1/me")).hasStatus(HttpStatus.UNAUTHORIZED)
        val renewal = connected.phone.renew()
        assertThat(renewal).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(renewal).bodyJson().extractingPath("$.error").isEqualTo("invalid_grant")
        val tenant = connected.phone.tenant.id
        val entry = Audit.entries(tenant).single { it.action == "identity.app_device.ended" && it.objectId == connected.id.toString() }
        assertThat(entry.canonical).contains(why.name)
    }

    private fun asAdmin(
        method: HttpMethod,
        path: String,
        headers: Map<String, String> = emptyMap(),
    ) = mvc.sendJson(method, tenant, path, admin, headers = headers)

    private fun ifMatch(account: UserAccount): Map<String, String> {
        val version = transactions.inTenant(tenant.id) { requireNotNull(accounts.find(account.id)).version }
        return mapOf("If-Match" to "\"$version\"")
    }

    @Test
    fun `the person sees their phones and removes one, and nobody else's`() {
        val mine = Connected()
        val theirs = Connected()
        val list =
            mvc
                .get()
                .uri("/api/v1/me/app-devices")
                .with(onHost(tenant.slug))
                .cookie(mine.session)
                .exchange()
        assertThat(list).hasStatusOk()
        assertThat(TestPhone.json(list)).hasSize(1)
        assertThat(list).bodyJson().extractingPath("$[0].name").isEqualTo("Test phone")
        val code =
            TestPhone.json(
                mvc
                    .get()
                    .uri("/api/v1/me/app-devices/connect-code")
                    .with(onHost(tenant.slug))
                    .cookie(mine.session)
                    .exchange(),
            )
        assertThat(code["address"].asString()).startsWith("http").contains(tenant.slug).doesNotContain("?", "#")
        assertThat(code["qrSvg"].asString()).startsWith("<svg")

        fun remove(connected: Connected) = mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/me/app-devices/${connected.id}", mine.session)
        assertThat(remove(theirs)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(theirs.phone.get("/api/v1/me")).hasStatusOk()
        assertThat(remove(mine)).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(remove(mine)).hasStatus(HttpStatus.NOT_FOUND)
        assertEnded(mine, AppEnding.REMOVED)
    }

    @Test
    fun `a phone signs itself out`() {
        val one = Connected()
        assertThat(one.phone.call(HttpMethod.DELETE, "/api/v1/app/device")).hasStatus(HttpStatus.NO_CONTENT)
        assertEnded(one, AppEnding.SIGNED_OUT)
    }

    @Test
    fun `an administrator removes a person's phone`() {
        val one = Connected()
        val path = "/api/v1/admin/users/${one.account.id}/app-devices"
        assertThat(TestPhone.json(asAdmin(HttpMethod.GET, path))).hasSize(1)
        assertThat(asAdmin(HttpMethod.DELETE, "$path/${one.id}")).hasStatus(HttpStatus.NO_CONTENT)
        assertEnded(one, AppEnding.REMOVED_BY_ADMIN)
    }

    @Test
    fun `whatever signs a person out everywhere ends their phones`() {
        val signedOut = Connected()
        assertThat(asAdmin(HttpMethod.POST, "/api/v1/admin/users/${signedOut.account.id}/sessions/revoke")).hasStatus(HttpStatus.NO_CONTENT)
        assertEnded(signedOut, AppEnding.SIGNED_OUT_EVERYWHERE)

        val reset = Connected()
        assertThat(asAdmin(HttpMethod.POST, "/api/v1/admin/users/${reset.account.id}/mfa-reset", ifMatch(reset.account))).hasStatusOk()
        assertEnded(reset, AppEnding.SIGNED_OUT_EVERYWHERE)

        val changed = Connected()
        val body = """{"currentPassword":"$password","newPassword":"${aPassword()}"}"""
        assertThat(mvc.sendJson(HttpMethod.PUT, tenant, "/api/v1/me/password", changed.session, body)).hasStatus(HttpStatus.NO_CONTENT)
        assertEnded(changed, AppEnding.SIGNED_OUT_EVERYWHERE)
    }

    @Test
    fun `deactivation ends the phones and a connection not yet finished`() {
        val one = Connected()
        val second = TestPhone(mvc, tenant, "Second phone")
        val code = second.codeFrom(second.allow(one.session))
        assertThat(asAdmin(HttpMethod.POST, "/api/v1/admin/users/${one.account.id}/deactivate", ifMatch(one.account))).hasStatusOk()
        assertEnded(one, AppEnding.SIGNED_OUT_EVERYWHERE)
        assertThat(second.exchange(code)).hasStatus(HttpStatus.BAD_REQUEST)
    }

    @Test
    fun `suspending the organisation ends every phone for good`() {
        val own = registry.aTestTenant(transactions, settings, "app-susp", mfaRequired = false)
        val one = Connected(own)

        fun version() = requireNotNull(registry.summary(own.id)).version
        ActorContext.asSystem("test") { lifecycle.suspend(own.id, version()) }
        assertThat(one.phone.get("/api/v1/me")).hasStatus(HttpStatus.FORBIDDEN)
        ActorContext.asSystem("test") { lifecycle.resume(own.id, version()) }
        assertEnded(one, AppEnding.SUSPENDED)
    }

    @Test
    fun `a sign-in without a second factor ends when the organisation starts to require one`() {
        val own = registry.aTestTenant(transactions, settings, "app-mfa-on", mfaRequired = false)
        val without = Connected(own)
        transactions.inTenant(own.id) { settings.put(AuthSettings.MFA_REQUIRED, "all") }
        assertThat(without.phone.renew()).hasStatus(HttpStatus.BAD_REQUEST)
        assertEnded(without, AppEnding.SECOND_FACTOR_NEEDED)

        val account = accounts.anActiveUser(transactions, own, password)
        val session =
            mvc.signInWithCode(own, account, password) { secret ->
                transactions.inTenant(own.id) { mfaSeeding.ensureTotp(account.id, secret) }
            }
        TestPhone(mvc, own).connect(session).run { keep(renew()) }
    }
}
