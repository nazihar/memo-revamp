package com.memo.platform

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.identity.UserStatus
import com.memo.identity.operator.OperatorMfa
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantLifecycle
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.aPassword
import com.memo.testsupport.anOperator
import com.memo.testsupport.operatorSession
import com.memo.testsupport.platformGet
import com.memo.testsupport.platformPost
import com.memo.testsupport.platformSend
import com.memo.testsupport.query
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/** Operators create and manage tenants (ADR-0031; test plan T2). */
class PlatformTenantsIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var mfa: OperatorMfa

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var json: JsonMapper

    @Autowired lateinit var lifecycle: TenantLifecycle

    @Autowired lateinit var tenancy: TenancyProperties

    private fun slug() = "acme-${UUID.randomUUID().toString().take(8)}"

    private fun create(
        session: Cookie,
        slug: String,
        adminEmail: String = "first-${UUID.randomUUID().toString().take(8)}@acme.example",
    ) = mvc.platformPost(
        "/api/v1/platform/tenants",
        session,
        """{"slug":"$slug","name":"Acme Bank","locale":"en","timeZone":"Asia/Dhaka","adminEmail":"$adminEmail","adminName":"Ada Admin"}""",
    )

    @Test
    fun `creating a tenant invites its first admin, records both chains and keeps the admin's address out of the platform chain`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val slug = slug()
        val email = "first-${UUID.randomUUID().toString().take(8)}@acme.example"

        val created = create(session, slug, email)

        assertThat(created).hasStatus(HttpStatus.CREATED)
        val id = TenantId(UUID.fromString(json.readTree(created.response.contentAsString)["id"].asString()))
        val admin = transactions.inTenant(id) { requireNotNull(accounts.findByEmail(email)) }
        assertThat(admin.status).isEqualTo(UserStatus.INVITED)
        val mails = AppRoleJdbc.inTransaction(id) { c -> c.query("select template from notification_mail_outbox") { it.getString(1) } }
        assertThat(mails).contains("INVITATION")
        val settings = AppRoleJdbc.inTransaction(id) { c -> c.query("select key || '=' || value from tenancy_setting") { it.getString(1) } }
        assertThat(settings).contains("locale.default=en", "default.timezone=Asia/Dhaka")

        val tenantChain = Audit.entries(id)
        assertThat(tenantChain.map { it.action }).contains("tenant.created", "identity.user.invited")
        assertThat(tenantChain.single { it.action == "identity.user.invited" }.actorType).isEqualTo("PLATFORM_OPERATOR")
        val platformChain = Audit.platformEntries().filter { it.objectId == id.toString() }
        assertThat(platformChain.map { it.action }).contains("tenant.created", "tenant.first_admin.invited")
        assertThat(platformChain.joinToString { it.canonical }).doesNotContain(email)

        val view = mvc.platformGet("/api/v1/platform/tenants/$id", session)
        assertThat(json.readTree(view.response.contentAsString)["hasAdmin"].asBoolean()).isFalse()
        val listed = mvc.platformGet("/api/v1/platform/tenants?q=$slug", session)
        assertThat(listed.response.contentAsString).contains(slug)
    }

    @Test
    fun `reserved, malformed and taken slugs are refused`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val taken = slug()
        assertThat(create(session, taken)).hasStatus(HttpStatus.CREATED)

        listOf("admin" to "RESERVED", "Bad_Slug" to "FORMAT", taken to "TAKEN").forEach { (slug, code) ->
            val refused = create(session, slug)
            assertThat(refused).hasStatus(HttpStatus.BAD_REQUEST)
            assertThat(refused.response.contentAsString).contains(code)
        }
    }

    @Test
    fun `the first admin cannot be invited again once the tenant has an active admin`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val email = "first-${UUID.randomUUID().toString().take(8)}@acme.example"
        val id = json.readTree(create(session, slug(), email).response.contentAsString)["id"].asString()
        val tenant = TenantId(UUID.fromString(id))
        val body = """{"email":"$email","displayName":"Ada Admin"}"""

        // Still INVITED: a new link is sent.
        assertThat(mvc.platformPost("/api/v1/platform/tenants/$id/first-admin", session, body)).hasStatus(HttpStatus.NO_CONTENT)

        transactions.inTenant(tenant) { accounts.setPassword(requireNotNull(accounts.findByEmail(email)).id, aPassword()) }

        val refused =
            mvc.platformPost(
                "/api/v1/platform/tenants/$id/first-admin",
                session,
                """{"email":"x@acme.example","displayName":"X"}""",
            )
        assertThat(refused).hasStatus(HttpStatus.CONFLICT)
        assertThat(json.readTree(mvc.platformGet("/api/v1/platform/tenants/$id", session).response.contentAsString)["hasAdmin"].asBoolean())
            .isTrue()
    }

    @Test
    fun `renaming needs the current version, and the tenant's own chain shows the change`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val created = json.readTree(create(session, slug()).response.contentAsString)
        val id = created["id"].asString()
        val version = created["version"].asLong()

        val stale =
            mvc.platformSend(
                HttpMethod.PATCH,
                "/api/v1/platform/tenants/$id",
                session,
                """{"name":"Acme"}""",
                mapOf("If-Match" to "\"${version + 7}\""),
            )
        val renamed =
            mvc.platformSend(
                HttpMethod.PATCH,
                "/api/v1/platform/tenants/$id",
                session,
                """{"name":"Acme"}""",
                mapOf("If-Match" to "\"$version\""),
            )

        assertThat(stale.response.status).isIn(HttpStatus.CONFLICT.value(), HttpStatus.PRECONDITION_FAILED.value())
        assertThat(renamed).hasStatus(HttpStatus.OK)
        assertThat(Audit.entries(TenantId(UUID.fromString(id))).map { it.action }).contains("tenant.renamed")
    }

    @Test
    fun `every item carries hasAdmin and the address, and the list filters by status and administrator`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val prefix = "e08-${UUID.randomUUID().toString().take(6)}"
        val active = tenantWithAdmin(session, "$prefix-a", UserStatus.ACTIVE)
        val locked = tenantWithAdmin(session, "$prefix-b", UserStatus.LOCKED)
        val invited = tenantWithAdmin(session, "$prefix-c", UserStatus.INVITED)
        val deactivated = tenantWithAdmin(session, "$prefix-d", UserStatus.DEACTIVATED)
        val none = ActorContext.asSystem("test") { lifecycle.create("$prefix-e", "Nobody Bank") }.id
        val suspended = tenantWithAdmin(session, "$prefix-f", UserStatus.ACTIVE)
        val version = json.readTree(mvc.platformGet("/api/v1/platform/tenants/$suspended", session).response.contentAsString)["version"]
        assertThat(
            mvc.platformSend(
                HttpMethod.POST,
                "/api/v1/platform/tenants/$suspended/suspend",
                session,
                headers = mapOf("If-Match" to "\"$version\""),
            ),
        ).hasStatus(HttpStatus.OK)

        val all = items(session, "q=$prefix")
        assertThat(all.map { it["slug"].asString() }).containsExactly(
            "$prefix-a",
            "$prefix-b",
            "$prefix-c",
            "$prefix-d",
            "$prefix-e",
            "$prefix-f",
        )
        assertThat(all.associate { it["id"].asString() to it["hasAdmin"].asBoolean() }).isEqualTo(
            mapOf(
                active.toString() to true,
                locked.toString() to true,
                invited.toString() to false,
                deactivated.toString() to false,
                none.toString() to false,
                suspended.toString() to true,
            ),
        )
        all.forEach { item ->
            assertThat(item.propertyNames()).containsAll(REQUIRED_FIELDS).isSubsetOf(REQUIRED_FIELDS + "statusChangedAt")
            assertThat(item["address"].asString()).isEqualTo(tenancy.publicUrl(item["slug"].asString()))
        }
        assertThat(items(session, "q=$prefix&status=SUSPENDED").map { it["id"].asString() }).containsExactly(suspended.toString())
        assertThat(items(session, "q=$prefix&status=ACTIVE").map { it["id"].asString() }).doesNotContain(suspended.toString()).hasSize(5)
        assertThat(items(session, "q=$prefix&hasAdmin=false").map { it["id"].asString() })
            .containsExactly(invited.toString(), deactivated.toString(), none.toString())
        assertThat(items(session, "q=$prefix&hasAdmin=true&status=ACTIVE").map { it["id"].asString() })
            .containsExactly(active.toString(), locked.toString())
        val single = json.readTree(mvc.platformGet("/api/v1/platform/tenants/$locked", session).response.contentAsString)
        assertThat(single["hasAdmin"].asBoolean()).isTrue()
        assertThat(single["address"].asString()).isEqualTo(tenancy.publicUrl("$prefix-b"))
    }

    @Test
    fun `the administrator filter pages with a cursor, and the limit is at most 100`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val prefix = "e08-${UUID.randomUUID().toString().take(6)}"
        val slugs = (1..3).map { "$prefix-$it" }
        slugs.forEach { assertThat(create(session, it)).hasStatus(HttpStatus.CREATED) }

        val first =
            json.readTree(
                mvc.platformGet("/api/v1/platform/tenants?q=$prefix&hasAdmin=false&limit=2", session).response.contentAsString,
            )
        assertThat(first["items"].toList().map { it["slug"].asString() }).containsExactly(slugs[0], slugs[1])
        val cursor = first["nextCursor"].asString()
        val second =
            json.readTree(
                mvc
                    .platformGet(
                        "/api/v1/platform/tenants?q=$prefix&hasAdmin=false&limit=2&cursor=$cursor",
                        session,
                    ).response.contentAsString,
            )
        assertThat(second["items"].toList().map { it["slug"].asString() }).containsExactly(slugs[2])
        assertThat(second.has("nextCursor")).isFalse()

        val clamped = json.readTree(mvc.platformGet("/api/v1/platform/tenants?limit=1000", session).response.contentAsString)
        assertThat(clamped["items"].size()).isLessThanOrEqualTo(100)
    }

    @Test
    fun `an invitation to another address withdraws the pending one in the tenant's chain, and the first address can be invited again`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val first = "first-${UUID.randomUUID().toString().take(8)}@acme.example"
        val second = "second-${UUID.randomUUID().toString().take(8)}@acme.example"
        val id = json.readTree(create(session, slug(), first).response.contentAsString)["id"].asString()
        val tenant = TenantId(UUID.fromString(id))
        val a = transactions.inTenant(tenant) { requireNotNull(accounts.findByEmail(first)) }
        assertThat(openLinks(tenant, a.id.value)).isEqualTo(1)

        val invited =
            mvc.platformPost("/api/v1/platform/tenants/$id/first-admin", session, """{"email":"$second","displayName":"Bea Admin"}""")

        assertThat(invited).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(transactions.inTenant(tenant) { accounts.find(a.id)?.status }).isEqualTo(UserStatus.DEACTIVATED)
        assertThat(openLinks(tenant, a.id.value)).isZero()
        val b = transactions.inTenant(tenant) { requireNotNull(accounts.findByEmail(second)) }
        assertThat(b.status).isEqualTo(UserStatus.INVITED)
        assertThat(transactions.inTenant(tenant) { accounts.isTenantAdmin(b.id) }).isTrue()
        assertThat(openLinks(tenant, b.id.value)).isEqualTo(1)
        val withdrawal = Audit.entries(tenant).single { it.action == "identity.user.deactivated" && it.objectId == a.id.toString() }
        assertThat(withdrawal.actorType).isEqualTo("PLATFORM_OPERATOR")
        assertThat(withdrawal.canonical).contains(TenantProvisioning.REPLACED)
        assertThat(Audit.platformEntries().filter { it.objectId == id }.joinToString { it.canonical }).doesNotContain(first, second)

        val again =
            mvc.platformPost("/api/v1/platform/tenants/$id/first-admin", session, """{"email":"$first","displayName":"Ada Admin"}""")

        assertThat(again).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(transactions.inTenant(tenant) { accounts.find(a.id)?.status }).isEqualTo(UserStatus.INVITED)
        assertThat(openLinks(tenant, a.id.value)).isEqualTo(1)
        assertThat(transactions.inTenant(tenant) { accounts.find(b.id)?.status }).isEqualTo(UserStatus.DEACTIVATED)
        assertThat(openLinks(tenant, b.id.value)).isZero()
    }

    @Test
    fun `a locked administrator is an administrator, so a new invitation gets 409`() {
        val session = mvc.operatorSession(mfa.anOperator())
        val id = tenantWithAdmin(session, slug(), UserStatus.LOCKED)

        val refused =
            mvc.platformPost("/api/v1/platform/tenants/$id/first-admin", session, """{"email":"x@acme.example","displayName":"X"}""")

        assertThat(refused).hasStatus(HttpStatus.CONFLICT)
        assertThat(json.readTree(mvc.platformGet("/api/v1/platform/tenants/$id", session).response.contentAsString)["hasAdmin"].asBoolean())
            .isTrue()
    }

    private fun items(
        session: Cookie,
        query: String,
    ): List<JsonNode> {
        val result = mvc.platformGet("/api/v1/platform/tenants?$query", session)
        assertThat(result).hasStatus(HttpStatus.OK)
        return json.readTree(result.response.contentAsString)["items"].toList()
    }

    /** A tenant created through the console whose first administrator is then put in [status]. */
    private fun tenantWithAdmin(
        session: Cookie,
        slug: String,
        status: UserStatus,
    ): TenantId {
        val email = "first-${UUID.randomUUID().toString().take(8)}@acme.example"
        val created = create(session, slug, email)
        assertThat(created).hasStatus(HttpStatus.CREATED)
        val tenant = TenantId(UUID.fromString(json.readTree(created.response.contentAsString)["id"].asString()))
        if (status != UserStatus.INVITED) {
            val admin = transactions.inTenant(tenant) { accounts.setPassword(requireNotNull(accounts.findByEmail(email)).id, aPassword()) }
            if (status != UserStatus.ACTIVE) setStatus(tenant, admin.id.value, status)
        }
        return tenant
    }

    private fun setStatus(
        tenant: TenantId,
        user: UUID,
        status: UserStatus,
    ) = AppRoleJdbc.inTransaction(tenant) { c ->
        c.prepareStatement("update identity_user set status = ? where id = ?").use {
            it.setString(1, status.name)
            it.setObject(2, user)
            it.executeUpdate()
        }
        c.commit()
    }

    private fun openLinks(
        tenant: TenantId,
        user: UUID,
    ): Long =
        AppRoleJdbc.inTransaction(tenant) { c ->
            c.long("select count(*) from identity_action_token where user_id = ? and purpose = 'INVITATION' and used_at is null", user)
        }

    private companion object {
        val REQUIRED_FIELDS = listOf("id", "slug", "name", "status", "version", "createdAt", "hasAdmin", "address")
    }
}
