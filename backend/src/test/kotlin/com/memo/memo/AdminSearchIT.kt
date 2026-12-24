package com.memo.memo

import com.memo.authz.internal.GrantAdmin
import com.memo.authz.internal.RoleCatalog
import com.memo.common.authz.BuiltInRole
import com.memo.common.authz.Permission
import com.memo.common.tenant.TenantDsl
import com.memo.identity.MfaSeeding
import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgUnits
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.signInWithCode
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/** The searches and filters of the admin lists, names in the audit and keys made from names (feature updates 17 and 20). */
class AdminSearchIT : MemoIntegrationTest() {
    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var roles: RoleCatalog

    @Autowired lateinit var grants: GrantAdmin

    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    private val session by lazy { mvc.adminSession(tenant, accounts, transactions, mfaSeeding) }

    private fun submitted(
        from: Person,
        to: Person,
        subject: String,
        rank: Int = 0,
    ): String {
        val body = """{"subject":"$subject","typeId":"${generalType(from.session)}","classificationId":"${levels()[rank].id}"}"""
        val memo = create(from.session, body).json()["id"].asString()
        uploadDocument(memo, from.session)
        route(memo, from, to)
        assertThat(post("/api/v1/memos/$memo/submit", from.session)).hasStatusOk()
        return memo
    }

    private fun due(
        memo: String,
        interval: String,
    ) = transactions.inTenant(tenant.id) {
        tenantDsl.current().execute(
            "update workflow_task set due_at = now() + interval '$interval' where instance_id = " +
                "(select id from workflow_instance where subject_id = '$memo')",
        )
    }

    private fun search(body: String) = post("/api/v1/admin/workflow/tasks/query", session, body)

    private fun titles(page: JsonNode) = page["items"].toList().map { it["subject"]["title"]?.asString() }

    @Test
    fun `open tasks are found by words, number, memo type and due time, with their count`() {
        val alice = person()
        val bob = person()
        val valuation = submitted(alice, bob, "Valuation of 100% of the plant")
        val lease = submitted(alice, bob, "Lease renewal")
        due(valuation, "-1 day")
        due(lease, "60 days")

        val found = search("""{"filter":"OPEN","q":"100% OF"}""").json()
        assertThat(titles(found)).containsExactly("Valuation of 100% of the plant")
        assertThat(found["matching"].asInt()).isEqualTo(1)
        assertThat(found["total"].asInt()).isEqualTo(2)
        val number = get(lease, alice.session).json()["reference"].asString()
        assertThat(titles(search("""{"filter":"OPEN","q":"${number.lowercase()}"}""").json())).containsExactly("Lease renewal")

        val kinds = read("/api/v1/admin/workflow/tasks/kinds", session).json().toList()
        val general = kinds.single { it["name"].asString() == "General memo" }["id"].asString()
        assertThat(search("""{"filter":"OPEN","kinds":["$general"]}""").json()["matching"].asInt()).isEqualTo(2)
        assertThat(search("""{"filter":"OPEN","kinds":["${UUID.randomUUID()}"]}""").json()["matching"].asInt()).isZero()

        assertThat(titles(search("""{"filter":"OPEN","due":"OVERDUE"}""").json())).containsExactly("Valuation of 100% of the plant")
        assertThat(titles(search("""{"filter":"OPEN","due":"LATER"}""").json())).containsExactly("Lease renewal")
        assertThat(search("""{"filter":"OPEN","due":"NONE"}""").json()["matching"].asInt()).isZero()
        assertThat(search("""{"filter":"BLOCKED"}""").json()["matching"].asInt()).isZero()
        assertThat(search("""{"filter":"OVERDUE","q":"lease"}""").json()["matching"].asInt()).isZero()
        assertThat(search("""{"filter":"OPEN","assigneeId":"${bob.id}"}""").json()["matching"].asInt()).isEqualTo(2)
    }

    @Test
    fun `a search pages without gaps, and counts on its first page only`() {
        val alice = person()
        val bob = person()
        (1..3).forEach { submitted(alice, bob, "Paged $it") }

        val first = search("""{"filter":"OPEN","q":"paged","limit":2}""").json()
        val next = first["nextCursor"].asString()
        val second = search("""{"filter":"OPEN","q":"paged","limit":2,"cursor":"$next"}""").json()

        assertThat(titles(first) + titles(second)).containsExactly("Paged 3", "Paged 2", "Paged 1")
        assertThat(first["matching"].asInt()).isEqualTo(3)
        assertThat(second.absent("matching")).isTrue()
    }

    @Test
    fun `words never find a title above the administrator's clearance, and only administrators search`() {
        val alice = person(clearance = 3)
        val bob = person(clearance = 3)
        val memo = submitted(alice, bob, "Acquisition of Northwind", rank = 3)

        assertThat(search("""{"filter":"OPEN","q":"northwind"}""").json()["matching"].asInt()).isZero()
        val kind = generalType(alice.session)
        assertThat(search("""{"filter":"OPEN","kinds":["$kind"]}""").json()["matching"].asInt()).isZero()
        // Its number is shown in the list, so it finds the task; the title stays hidden.
        val number = get(memo, alice.session).json()["reference"].asString()
        val byNumber = search("""{"filter":"OPEN","q":"$number"}""").json()
        assertThat(byNumber["matching"].asInt()).isEqualTo(1)
        assertThat(byNumber["items"][0]["subject"]["restricted"].asBoolean()).isTrue()

        assertThat(post("/api/v1/admin/workflow/tasks/query", alice.session, """{"filter":"OPEN"}""")).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(read("/api/v1/admin/workflow/tasks/kinds", alice.session)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(search("""{"filter":"OPEN","q":"${"x".repeat(201)}"}""")).hasStatus(HttpStatus.BAD_REQUEST)
    }

    @Test
    fun `users are filtered by role and two-step sign-in, and counted`() {
        val alice = person()
        val bob = person()
        val role = asUser(admin) { roles.all().first { it.builtIn == BuiltInRole.ORG_ADMIN } }
        asUser(admin) {
            val start = LocalDate.of(2026, 1, 1)
            val entity = entities.create("Entity ${UUID.randomUUID()}", null, null, start)
            val unit = units.createUnit(entity.id, null, "U" + UUID.randomUUID().toString().take(8), "Credit", start)
            grants.grant(alice.id, role.id, unit.id)
            grants.grant(bob.id, role.id, null)
        }

        val holders = read("/api/v1/admin/users?role=${role.id}", session).json()
        assertThat(holders["items"].toList().map { it["id"].asString() }).containsExactlyInAnyOrder("${alice.id}", "${bob.id}")
        assertThat(holders["total"].asInt()).isEqualTo(2)
        val paged = read("/api/v1/admin/users?role=${role.id}&limit=1", session).json()
        assertThat(paged["total"].asInt()).isEqualTo(2)
        assertThat(paged["items"].size()).isEqualTo(1)
        assertThat(read("/api/v1/admin/users?role=${UUID.randomUUID()}", session).json()["total"].asInt()).isZero()

        // Only the session's own administrator has set up an authenticator.
        val enrolled = read("/api/v1/admin/users?mfa=true", session).json()
        assertThat(enrolled["items"].toList()).hasSize(1).allMatch { it["mfaEnrolled"].asBoolean() }
        val without = read("/api/v1/admin/users?mfa=false&limit=100", session).json()
        assertThat(without["items"].toList()).noneMatch { it["mfaEnrolled"].asBoolean() }
        assertThat(without["total"].asInt()).isEqualTo(without["items"].size())
        // The start of any word of the name finds a person, not only the first.
        assertThat(read("/api/v1/admin/users?q=user&role=${role.id}", session).json()["total"].asInt()).isEqualTo(2)
    }

    @Test
    fun `the email log is searched by address, within the tenant`() {
        val other = registry.aTestTenant(transactions, settings, "mail-s", mfaRequired = false)
        mail(tenant, "nadia_k@bank.example", "SENT")
        mail(tenant, "nadia_k@bank.example", "FAILED")
        mail(tenant, "omar@bank.example", "SENT")
        mail(other, "nadia_k@bank.example", "SENT")
        val find = { body: String -> post("/api/v1/admin/mail-log/query", session, body) }

        val found = find("""{"address":"NADIA_K"}""").json()
        assertThat(found["total"].asInt()).isEqualTo(2)
        assertThat(found["entries"].toList().map { it["to"].asString() }).containsOnly("nadia_k@bank.example")
        assertThat(find("""{"address":"nadia","status":"FAILED"}""").json()["total"].asInt()).isEqualTo(1)
        assertThat(find("""{"address":"n%k"}""").json()["total"].asInt()).isZero()
        assertThat(find("""{"status":"LOST"}""")).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(post("/api/v1/admin/mail-log/query", person().session, "{}")).hasStatus(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `import batches are found by name`() {
        val importer = holderOf(Permission.MEMO_IMPORT)
        listOf("Archive 2019" to "A19", "Archive 2020" to "A20", "Board papers" to "BRD").forEach { (name, code) ->
            val created =
                post("/api/v1/admin/imports", importer, """{"name":"$name","sourceCode":"$code","timeZone":"Asia/Dhaka"}""")
            assertThat(created.response.status).describedAs(created.response.contentAsString).isLessThan(300)
        }
        val found = read("/api/v1/admin/imports?q=archive&limit=1", importer).json()
        assertThat(found["total"].asInt()).isEqualTo(2)
        assertThat(found["batches"].toList().map { it["name"].asString() }).containsExactly("Archive 2020")
        assertThat(read("/api/v1/admin/imports", importer).json()["total"].asInt()).isEqualTo(3)
    }

    @Test
    fun `queues and workflows get a key made from their name, and a name twice is refused`() {
        val queue = """{"name":"Credit Desk","members":[]}"""
        assertThat(post("/api/v1/admin/workflow/queues", session, queue).json()["key"].asString()).isEqualTo("credit-desk")
        val again = post("/api/v1/admin/workflow/queues", session, queue)
        assertThat(again).hasStatus(HttpStatus.CONFLICT)
        assertThat(again.json()["reason"].asString()).isEqualTo("NAME_TAKEN")
        val near = post("/api/v1/admin/workflow/queues", session, """{"name":"Credit: desk","members":[]}""")
        assertThat(near.json()["key"].asString()).isEqualTo("credit-desk-2")
        val given = post("/api/v1/admin/workflow/queues", session, """{"key":"own-key","name":"Own","members":[]}""")
        assertThat(given.json()["key"].asString()).isEqualTo("own-key")

        val workflow = """{"name":"Large loans","body":{"schema":2}}"""
        val created = post("/api/v1/admin/workflow-definitions", session, workflow)
        assertThat(created).hasStatus(HttpStatus.CREATED)
        assertThat(read("/api/v1/admin/workflow-definitions/large-loans", session)).hasStatusOk()
        assertThat(post("/api/v1/admin/workflow-definitions", session, workflow).json()["reason"].asString()).isEqualTo("NAME_TAKEN")
    }

    @Test
    fun `the builder offers the memo types by name`() {
        val catalogue = read("/api/v1/admin/workflow-builder/catalogue", session).json()
        val memo = catalogue["subjectTypes"].toList().single { it["type"].asString() == "memo" }
        assertThat(memo["kinds"].toList().map { it["name"].asString() }).contains("General memo")
    }

    @Test
    fun `who drafts or approves the authority reads the builder's lists, and nobody else does`() {
        for (permission in listOf(Permission.WORKFLOW_DOA_MANAGE, Permission.WORKFLOW_DOA_APPROVE)) {
            assertThat(read("/api/v1/admin/workflow-builder/catalogue", holderOf(permission))).hasStatusOk()
        }
        assertThat(read("/api/v1/admin/workflow-builder/catalogue", person().session)).hasStatus(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `the audit names the people its entries are about`() {
        val alice = person()
        val role = asUser(admin) { roles.all().first { it.builtIn == BuiltInRole.AUDITOR } }
        asUser(admin) { grants.grant(alice.id, role.id, null) }

        val page = read("/api/v1/admin/audit?action=authz.grant.created", session).json()

        assertThat(page["people"]["${alice.id}"].asString()).isEqualTo(alice.account.displayName)
        assertThat(page["people"]["${role.id}"]).isNull()
    }

    /** Someone signed in with a role of just [permission]. The grant comes first: a new role ends the person's sessions. */
    private fun holderOf(permission: Permission) =
        aPassword().let { password ->
            val account = accounts.anActiveUser(transactions, tenant, password)
            asUser(admin) { grants.grant(account.id.value, roles.insert("Holder of ${permission.key}", null, setOf(permission)), null) }
            mvc.signInWithCode(tenant, account, password) { secret ->
                transactions.inTenant(tenant.id) { mfaSeeding.ensureTotp(account.id, secret) }
            }
        }

    private fun mail(
        where: TestTenant,
        address: String,
        status: String,
    ) = transactions.inTenant(where.id) {
        tenantDsl.current().execute(
            """
            insert into notification_mail_outbox (id, tenant_id, template, to_address, status, attempts, created_at)
            values (gen_random_uuid(), '${where.id.value}', 'TEST', '$address', '$status', 1, now())
            """,
        )
    }
}
