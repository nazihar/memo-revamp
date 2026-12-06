package com.memo.notification

import com.memo.authz.internal.GrantAdmin
import com.memo.authz.internal.RoleAdmin
import com.memo.common.authz.Permission
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantDsl
import com.memo.identity.recipient
import com.memo.memo.internal.MemoNotificationContexts
import com.memo.notification.internal.Inbox
import com.memo.notification.internal.NotificationContexts
import com.memo.notification.internal.NotificationView
import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgUnits
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/**
 * The second line of a notice (E06-a, ADR-0074): worked out when the list is read, by the reader's access now. A task
 * names the memo and its step; a mention quotes the note as it reads now and who wrote it; a role names its unit. Access
 * taken away takes the line away; a failing source costs only its own lines; nothing of it is stored with the notice or
 * in the mail.
 */
class NotificationContextIT : MemoIntegrationTest() {
    @Autowired internal lateinit var inbox: Inbox

    @Autowired lateinit var notifications: Notifications

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var memoContexts: MemoNotificationContexts

    @Autowired lateinit var roles: RoleAdmin

    @Autowired lateinit var grants: GrantAdmin

    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    private fun text(value: String) = """{"type":"text","text":"$value"}"""

    private fun note(vararg inlines: String) =
        """{"type":"doc","content":[{"type":"paragraph","content":[${inlines.joinToString(",")}]}]}"""

    private fun mention(who: Person) = """{"type":"mention","attrs":{"id":"${who.id}","label":"Person ${who.id.toString().take(4)}"}}"""

    private fun aMemo(
        initiator: Person,
        subject: String,
    ): String =
        create(
            initiator.session,
            """{"subject":"$subject","typeId":"${generalType(initiator.session)}","classificationId":"${levels()[0].id}"}""",
        ).json()["id"].asString()

    /** The reader's notices over HTTP, newest first. */
    private fun notices(who: Person): List<JsonNode> =
        read("/api/v1/me/notifications?limit=50", who.session).json()["items"].let { items -> (0 until items.size()).map { items[it] } }

    private fun JsonNode.context(): JsonNode? = get("context")?.takeUnless { it.isNull }

    @Test
    fun `a task names the memo and the step the reader holds, and a stranger's copy of the link names nothing`() {
        val alice = person()
        val bob = person()
        val memo = aMemo(alice, "Branch rent review")
        uploadDocument(memo, alice.session)
        route(memo, alice, bob)
        assertThat(post("/api/v1/memos/$memo/submit", alice.session, """{"remark":"For approval"}""")).hasStatusOk()

        val task = notices(bob).first { it["kind"].asString() == "TASK_ASSIGNED" }
        val context = task.context()
        assertThat(context).isNotNull
        assertThat(context!!["subject"].asString()).isEqualTo("Branch rent review")
        // A route of named people has unnamed steps: `step` is the step's name when it has one, else absent.
        assertThat(context.get("step")?.takeUnless { it.isNull }).isNull()

        // The same link in a notice of somebody who cannot read the memo says nothing of it.
        val carol = person()
        transactions.inTenant(tenant.id) {
            ActorContext.asSystem("test") {
                notifications.notify(carol.account.recipient(), NotificationKind.TASK_ASSIGNED, emptyMap(), "/memos/$memo")
            }
        }
        assertThat(notices(carol).single().context()).isNull()
    }

    @Test
    fun `a mention quotes the note as it reads now and its author, until the share is revoked`() {
        val alice = person()
        val bob = person()
        val memo = aMemo(alice, "Branch rent review")
        val share = post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${bob.id}","reason":"For the rent"}""")
        assertThat(share.response.status).isLessThan(300)
        val posted =
            post("/api/v1/memos/$memo/notes", alice.session, """{"body":${note(text("Please look at the rent, "), mention(bob))}}""")
        assertThat(posted).hasStatus(HttpStatus.CREATED)
        val noteId = posted.json()["id"].asString()

        val mentioned = notices(bob).single { it["kind"].asString() == "MEMO_MENTIONED" }
        assertThat(mentioned.context()!!["subject"].asString()).isEqualTo("Branch rent review")
        assertThat(mentioned.context()!!["excerpt"].asString()).startsWith("Please look at the rent, @Person")
        assertThat(mentioned.context()!!["excerptBy"].asString()).isEqualTo(alice.account.displayName)
        assertThat(mentioned["params"]["noteId"].asString()).isEqualTo(noteId)

        val fix = ""","correctsId":"$noteId","reason":"Wrong branch""""
        assertThat(post("/api/v1/memos/$memo/notes", alice.session, """{"body":${note(text("Please look at the Gulshan rent."))}$fix}"""))
            .hasStatus(HttpStatus.CREATED)
        val corrected = notices(bob).single { it["kind"].asString() == "MEMO_MENTIONED" }
        assertThat(corrected.context()!!["excerpt"].asString()).isEqualTo("Please look at the Gulshan rent.")

        val shareId =
            read("/api/v1/memos/$memo/shares", alice.session).json().let { list ->
                (0 until list.size()).map { list[it] }.single { it["person"]["id"].asString() == bob.id.toString() }["id"].asString()
            }
        assertThat(mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/memos/$memo/shares/$shareId", alice.session, "{}", emptyMap()))
            .hasStatus(HttpStatus.NO_CONTENT)
        assertThat(notices(bob).map { it.context() }).containsOnlyNulls()
    }

    @Test
    fun `a role granted for a unit names the unit by its name now`() {
        val bob = person()
        val unit =
            asUser(admin) {
                val code = "U" + UUID.randomUUID().toString().take(6)
                val entity = entities.create("Bank $code", null, null, JAN1)
                units.createUnit(entity.id, null, code, "Credit Risk", JAN1).id
            }
        asUser(admin) {
            val role = roles.create("Division reader ${UUID.randomUUID()}", null, setOf(Permission.MEMO_READ_UNIT))
            grants.grant(bob.id, role.id, unit)
        }

        val granted = asUser(bob.account) { inbox.page(bob.id, null, 50).items }.single { it.kind == "ROLE_GRANTED" }
        assertThat(granted.params["unitId"]).isEqualTo(unit.toString())
        assertThat(granted.context?.unit).isEqualTo("Credit Risk")
    }

    @Test
    fun `a failing source costs only its own lines`() {
        val alice = person()
        val bob = person()
        val memo = aMemo(alice, "Branch rent review")
        uploadDocument(memo, alice.session)
        route(memo, alice, bob)
        assertThat(post("/api/v1/memos/$memo/submit", alice.session, """{"remark":"For approval"}""")).hasStatusOk()
        val broken =
            object : NotificationContextSource {
                override val kinds = setOf(NotificationKind.TASK_ASSIGNED)

                override fun contexts(
                    reader: UUID,
                    items: List<NotificationRef>,
                ): Map<UUID, NotificationContext> {
                    // A failed statement aborts the transaction; the savepoint keeps it to this source.
                    tenantDsl.current().execute("select * from no_such_table")
                    return emptyMap()
                }
            }
        val contexts = NotificationContexts(listOf(broken, memoContexts), tenantDsl)

        val items: List<NotificationView> =
            asUser(bob.account) {
                val page = inbox.page(bob.id, null, 50).items.map { it.copy(context = null) }
                contexts.withContext(bob.id, page).also {
                    // The transaction is still usable after the failure.
                    assertThat(tenantDsl.current().fetchOne("select 1")).isNotNull
                }
            }
        val task = items.single { it.kind == "TASK_ASSIGNED" }
        assertThat(task.context?.subject).isEqualTo("Branch rent review")
    }

    @Test
    fun `the notice and its mail hold no subject or note text`() {
        val alice = person()
        val bob = person()
        val memo = aMemo(alice, "Confidential takeover of Rupali")
        post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${bob.id}","reason":"For the bid"}""")
        assertThat(post("/api/v1/memos/$memo/notes", alice.session, """{"body":${note(text("Bid at 40 taka, "), mention(bob))}}"""))
            .hasStatus(HttpStatus.CREATED)

        val stored =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.prepareStatement("select params::text from notification_item where user_id = ?").use {
                    it.setObject(1, bob.id)
                    it.executeQuery().use { rs -> generateSequence { if (rs.next()) rs.getString(1) else null }.toList() }
                }
            }
        assertThat(stored).isNotEmpty
        assertThat(stored.joinToString()).doesNotContain("Rupali").doesNotContain("40 taka")
        assertThat(notices(bob).first()["context"]["excerpt"].asString()).contains("40 taka")
    }

    private companion object {
        val JAN1: LocalDate = LocalDate.of(2026, 1, 1)
    }
}
