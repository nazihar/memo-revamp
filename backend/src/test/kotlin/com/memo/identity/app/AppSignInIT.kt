package com.memo.identity.app

import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestPhone
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.ageSessionFactors
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.login
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import com.nimbusds.jose.jwk.Curve
import com.nimbusds.jose.jwk.gen.ECKeyGenerator
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.sql.Connection
import java.time.Instant
import java.util.UUID

/** Connecting a phone, calling the API with it and renewing (phase 6 E01 design §1, §2; ADR-0089). */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AppSignInIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var dsl: DSLContext

    private val password = aPassword()
    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "app", mfaRequired = false) }
    private val other: TestTenant by lazy { registry.aTestTenant(transactions, settings, "app-other", mfaRequired = false) }

    private inner class Person(
        val on: TestTenant = tenant,
    ) {
        val account = accounts.anActiveUser(transactions, on, password)
        val session: Cookie by lazy { mvc.signIn(on, account.email, password) }

        fun phone(name: String = "Test phone") = TestPhone(mvc, on, name)
    }

    private fun assertRefused(result: MvcTestResult) {
        assertThat(result).describedAs(result.response.contentAsString).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(result).bodyJson().extractingPath("$.type").isEqualTo("urn:memo:problem:app-token-invalid")
    }

    private fun assertOAuthError(
        result: MvcTestResult,
        error: String,
    ) {
        assertThat(result).describedAs(result.response.contentAsString).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(result).bodyJson().extractingPath("$.error").isEqualTo(error)
    }

    /** Moves the tokens' times back, as if [seconds] had passed. */
    private fun age(
        phone: TestPhone,
        column: String,
        seconds: Long,
    ) = change(phone.tenant, "update identity_app_token set $column = $column - interval '$seconds seconds'")

    /** Committed, unlike [AppRoleJdbc]. */
    private fun change(
        on: TestTenant,
        sql: String,
    ) = assertThat(transactions.inTenant(on.id) { dsl.execute(sql) }).isPositive()

    @Test
    fun `a phone connects, reads and renews`() {
        val person = Person()
        val server =
            mvc
                .get()
                .uri("/api/v1/app/server")
                .with(onHost(tenant.slug))
                .exchange()
        assertThat(server).hasStatusOk()
        assertThat(server).bodyJson().extractingPath("$.product").isEqualTo("memo")
        assertThat(server).bodyJson().extractingPath("$.tokenPath").isEqualTo(TestPhone.TOKEN)

        val phone = person.phone("Farhana's iPhone")
        val answer = phone.keep(phone.exchange(phone.codeFrom(phone.allow(person.session))))
        assertThat(answer["token_type"].asString()).isEqualTo("DPoP")
        assertThat(answer["expires_in"].asLong()).isBetween(590, 600)

        val me = phone.get("/api/v1/me")
        assertThat(me).hasStatusOk()
        assertThat(me).bodyJson().extractingPath("$.email").isEqualTo(person.account.email)
        assertThat(me.response.getCookie("MEMO_SESSION")).isNull()

        val (access, refresh) = phone.access to phone.refresh
        phone.keep(phone.renew())
        assertThat(phone.access).isNotEqualTo(access)
        assertThat(phone.refresh).isNotEqualTo(refresh)
        assertThat(phone.get("/api/v1/me")).hasStatusOk()
        // The code is spent, and no token or code is readable in the database.
        val user = person.account.id.toString()
        Audit.assertAudited(tenant.id, "identity.app_device.allowed", user, actorId = user)
        Audit.assertAudited(tenant.id, "identity.app_device.connected", phone.deviceId().toString(), actorId = user)
    }

    @Test
    fun `connecting needs a recent confirmation and exactly what our app sends`() {
        val person = Person()
        val phone = person.phone()
        mapOf(
            "clientId" to "another-app",
            "redirectUri" to "com.evil.app:/connected",
            "codeChallenge" to "short",
            "state" to "short",
            "keyThumbprint" to "short",
            "deviceName" to " ",
        ).forEach { (field, value) ->
            val refused = phone.allow(person.session, mapOf(field to value))
            assertThat(refused).describedAs(field).hasStatus(HttpStatus.BAD_REQUEST)
            assertThat(refused).bodyJson().extractingPath("$.errors[0].field").isEqualTo(field)
        }
        ageSessionFactors(person.session)
        val stale = phone.allow(person.session)
        assertThat(stale).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(stale).bodyJson().extractingPath("$.type").isEqualTo("urn:memo:problem:step-up-required")
    }

    @Test
    fun `a session that still owes its second step cannot connect a phone`() {
        val strict = registry.aTestTenant(transactions, settings, "app-mfa")
        val account = accounts.anActiveUser(transactions, strict, password)
        val partial = mvc.login(strict, account.email, password).response.getCookie("MEMO_SESSION")!!
        assertThat(TestPhone(mvc, strict).allow(partial)).hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `a stolen code is worth nothing without the phone's key and verifier`() {
        val person = Person()
        val phone = person.phone()
        val code = phone.codeFrom(phone.allow(person.session))
        assertOAuthError(phone.exchange(code, signedWith = null), "invalid_dpop_proof")
        assertOAuthError(phone.exchange(code, signedWith = ECKeyGenerator(Curve.P_256).generate()), "invalid_dpop_proof")
        assertOAuthError(phone.exchange(code, verifier = "a".repeat(43)), "invalid_grant")
        assertOAuthError(phone.exchange(code, redirect = "com.evil.app:/connected"), "invalid_grant")
        phone.keep(phone.exchange(code))
        // Used a second time, it ends the phone it connected.
        assertOAuthError(phone.exchange(code), "invalid_grant")
        assertRefused(phone.get("/api/v1/me"))
    }

    @Test
    fun `a code expires after a minute`() {
        val person = Person(registry.aTestTenant(transactions, settings, "app-code", mfaRequired = false))
        val phone = person.phone()
        val code = phone.codeFrom(phone.allow(person.session))
        change(person.on, "update identity_app_code set expires_at = expires_at - interval '61 seconds'")
        assertOAuthError(phone.exchange(code), "invalid_grant")
    }

    @Test
    fun `an access token works only with a fresh proof from its own phone, for that very request`() {
        val phone = Person().let { it.phone().connect(it.session) }
        val path = "/api/v1/me"
        val get = HttpMethod.GET
        val used = phone.proof("GET", path, phone.access)
        assertThat(phone.call(get, path, proof = used)).hasStatusOk()
        assertRefused(phone.call(get, path, proof = used))
        assertRefused(phone.call(get, path, proof = null))
        assertRefused(phone.call(get, path, proof = "nonsense"))
        assertRefused(phone.call(get, path, proof = phone.proof("GET", path, phone.access, ECKeyGenerator(Curve.P_256).generate())))
        assertRefused(phone.call(get, path, proof = phone.proof("POST", path, phone.access)))
        assertRefused(phone.call(get, path, proof = phone.proof("GET", "/api/v1/memos", phone.access)))
        assertRefused(phone.call(get, path, proof = phone.proof("GET", path, "another-token")))
        assertRefused(phone.call(get, path, proof = phone.proof("GET", path, null)))
        assertRefused(phone.call(get, path, proof = phone.proof("GET", path, phone.access, at = Instant.now().minusSeconds(120))))
        assertRefused(phone.call(get, path, token = "made-up"))
        assertRefused(phone.call(get, path, token = phone.refresh))
        val asBearer =
            mvc
                .get()
                .uri(path)
                .with(onHost(tenant.slug))
                .header("Authorization", "Bearer ${phone.access}")
                .exchange()
        assertThat(asBearer).hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `a request is a phone's or a browser's, never both`() {
        val person = Person()
        val phone = person.phone().connect(person.session)
        assertRefused(phone.call(HttpMethod.GET, "/api/v1/me", cookies = listOf(person.session)))
        // The header alone does not get a browser's session past the CSRF check.
        assertRefused(phone.call(HttpMethod.POST, "/api/v1/me/notifications/read-all", token = "x", cookies = listOf(person.session)))
    }

    @Test
    fun `an app reaches what is listed and nothing else`() {
        val person = Person()
        val phone = person.phone().connect(person.session)
        assertThat(phone.call(HttpMethod.POST, "/api/v1/me/notifications/read-all")).hasStatus2xxSuccessful()
        assertThat(phone.get("/api/v1/memos/${UUID.randomUUID()}")).hasStatus(HttpStatus.NOT_FOUND)
        listOf(
            HttpMethod.GET to "/api/v1/admin/users",
            HttpMethod.PUT to "/api/v1/me/password",
            HttpMethod.POST to "/api/v1/me/recovery-codes",
            HttpMethod.GET to "/api/v1/me/sessions",
            HttpMethod.GET to "/api/v1/me/app-devices",
            HttpMethod.POST to "/api/v1/app/connections",
            HttpMethod.POST to "/api/v1/auth/logout",
            HttpMethod.POST to "/api/v1/files/uploads",
            HttpMethod.GET to "/api/v1/meetings",
            // Of memos an app reads all and changes only what its screens do.
            HttpMethod.POST to "/api/v1/memos",
            HttpMethod.PUT to "/api/v1/memos/${UUID.randomUUID()}",
            HttpMethod.DELETE to "/api/v1/memos/${UUID.randomUUID()}",
            HttpMethod.POST to "/api/v1/saved-searches",
            HttpMethod.GET to "/api/v1/live",
        ).forEach { (method, path) ->
            val refused = phone.call(method, path)
            assertThat(refused).describedAs("$method $path").hasStatus(HttpStatus.FORBIDDEN)
            assertThat(refused).bodyJson().extractingPath("$.type").isEqualTo("urn:memo:problem:not-in-app")
        }
    }

    @Test
    fun `a token of one organisation is unknown to another`() {
        val phone = Person().let { it.phone().connect(it.session) }
        val id = phone.deviceId()
        val proof = phone.proof("GET", "/api/v1/me", phone.access, host = other)
        assertRefused(phone.call(HttpMethod.GET, "/api/v1/me", proof = proof, host = other))
        assertThat(
            AppRoleJdbc.inTransaction(other.id) { c -> count(c, "select count(*) from identity_app_device where id = '$id'") },
        ).isZero()
    }

    @Test
    fun `an expired access token is refused until the phone renews`() {
        val phone = Person(other).let { it.phone().connect(it.session) }
        age(phone, "expires_at", 601)
        assertRefused(phone.get("/api/v1/me"))
        phone.keep(phone.renew())
        assertThat(phone.get("/api/v1/me")).hasStatusOk()
    }

    @Test
    fun `renewing needs the phone's own key`() {
        val phone = Person().let { it.phone().connect(it.session) }
        assertOAuthError(phone.renew(signedWith = null), "invalid_dpop_proof")
        assertOAuthError(phone.renew(signedWith = ECKeyGenerator(Curve.P_256).generate()), "invalid_dpop_proof")
        assertOAuthError(phone.renew(refresh = "made-up"), "invalid_grant")
        phone.keep(phone.renew())
    }

    @Test
    fun `a lost answer can be asked for again, an old token ends the phone`() {
        val person = Person(registry.aTestTenant(transactions, settings, "app-reuse", mfaRequired = false))
        val phone = person.phone().connect(person.session)
        val first = phone.refresh
        assertThat(phone.renew(first)).hasStatusOk()
        phone.keep(phone.renew(first))
        assertThat(phone.get("/api/v1/me")).hasStatusOk()

        val id = phone.deviceId()
        age(phone, "used_at", 61)
        assertOAuthError(phone.renew(first), "invalid_grant")
        assertRefused(phone.get("/api/v1/me"))
        assertOAuthError(phone.renew(), "invalid_grant")
        val ended = Audit.entries(person.on.id).last { it.action == "identity.app_device.ended" && it.objectId == id.toString() }
        assertThat(ended.canonical).contains("TOKEN_REUSED")
    }

    @Test
    fun `a sign-in lasts 90 days at most, however often it is renewed`() {
        val person = Person(registry.aTestTenant(transactions, settings, "app-90", mfaRequired = false))
        val phone = person.phone().connect(person.session)
        change(person.on, "update identity_app_device set connected_at = connected_at - interval '89 days 23 hours 55 minutes'")
        phone.keep(phone.renew())
        val soon = "select count(*) from identity_app_token where used_at is null and expires_at < now() + interval '6 minutes'"
        assertThat(AppRoleJdbc.inTransaction(person.on.id) { c -> count(c, soon) }).isEqualTo(2)
    }

    private fun count(
        c: Connection,
        sql: String,
    ): Int =
        c.createStatement().executeQuery(sql).use {
            it.next()
            it.getInt(1)
        }
}
