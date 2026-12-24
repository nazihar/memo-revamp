package com.memo.identity.admin

import com.memo.authz.internal.ClassificationAdmin
import com.memo.authz.internal.GrantAdmin
import com.memo.authz.internal.RoleCatalog
import com.memo.common.authz.BuiltInRole
import com.memo.common.authz.Permission
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.crypto.DataKeys
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.MfaSeeding
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.identity.UserStatus
import com.memo.identity.UserSummaries
import com.memo.identity.mfa.Totp
import com.memo.org.internal.Assignments
import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgUnits
import com.memo.org.internal.OrgViews
import com.memo.org.internal.Positions
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.MailOutbox
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.login
import com.memo.testsupport.postJson
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Setting a person up with the invitation, sending it again, and correcting a name or address (feature update 23). */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class UserCorrectionsIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var summaries: UserSummaries

    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var roles: RoleCatalog

    @Autowired lateinit var grants: GrantAdmin

    @Autowired lateinit var classification: ClassificationAdmin

    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    @Autowired lateinit var positions: Positions

    @Autowired lateinit var assignments: Assignments

    @Autowired lateinit var views: OrgViews

    @Autowired lateinit var keys: DataKeys

    @Autowired lateinit var json: JsonMapper

    private val password = aPassword()

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "correct", mfaRequired = false) }

    private val outbox by lazy { MailOutbox(keys, json) }

    private val session: Cookie by lazy { mvc.adminSession(tenant, accounts, transactions, mfaSeeding) }

    private val admin: UserAccount by lazy { accounts.anActiveUser(transactions, tenant, password, tenantAdmin = true) }

    private fun <T> asAdmin(block: () -> T): T =
        ActorContext.call(ActorScope(Actor.User(admin.id.value), null)) {
            TenantContext.call(tenant.id) { transactions.inTenant(tenant.id, block) }
        }

    private fun anEmail() = "person-${UUID.randomUUID().toString().take(8)}@bank.example"

    private fun MvcTestResult.json(): JsonNode = json.readTree(response.contentAsString)

    private fun invite(
        email: String,
        extra: Map<String, Any?> = emptyMap(),
    ): MvcTestResult =
        mvc.sendJson(
            HttpMethod.POST,
            tenant,
            "/api/v1/admin/users",
            session,
            json.writeValueAsString(mapOf("email" to email, "displayName" to "Leila Nasser", "tenantAdmin" to false) + extra),
            mapOf("Idempotency-Key" to UUID.randomUUID().toString()),
        )

    private fun invited(): UserAccount = asAdmin { accounts.create(anEmail(), "Leila Naser") }

    private fun update(
        user: UserAccount,
        name: String = user.displayName,
        email: String = user.email,
        version: Long? = user.version,
        cookie: Cookie = session,
        on: TestTenant = tenant,
    ): MvcTestResult =
        mvc.sendJson(
            HttpMethod.PUT,
            on,
            "/api/v1/admin/users/${user.id}",
            cookie,
            json.writeValueAsString(mapOf("displayName" to name, "email" to email)),
            listOfNotNull(version?.let { "If-Match" to "\"$it\"" }).toMap(),
        )

    private fun resend(user: UserAccount) = mvc.postJson(tenant, "/api/v1/admin/users/${user.id}/invitation/resend", session)

    private fun lookUp(token: String) = mvc.postJson(tenant, "/api/v1/auth/email-change/lookup", null, """{"token":"$token"}""")

    private fun confirm(token: String) = mvc.postJson(tenant, "/api/v1/auth/email-change/confirm", null, """{"token":"$token"}""")

    private fun invitation(token: String) = mvc.postJson(tenant, "/api/v1/auth/invitations/lookup", null, """{"token":"$token"}""")

    private fun reload(user: UserAccount) = transactions.inTenant(tenant.id) { accounts.find(user.id)!! }

    private fun tokenTo(
        template: String,
        email: String,
    ) = outbox.token(outbox.last(tenant, template, email))

    @Test
    fun `an invitation can give a role, a clearance and a position at once, and mails only the invitation`() {
        val role = asAdmin { roles.all().first { it.builtIn == BuiltInRole.ORG_ADMIN } }
        val level = asAdmin { classification.list().last() }
        val (unit, seat) = aSeat()
        val email = anEmail()

        val created =
            invite(
                email,
                mapOf(
                    "roleId" to role.id,
                    "roleUnitId" to unit,
                    "clearanceLevelId" to level.id,
                    "positionId" to seat,
                ),
            )

        assertThat(created).hasStatus(HttpStatus.CREATED)
        val id = UUID.fromString(created.json().at("/id").asString())
        asAdmin {
            assertThat(grants.grantsOf(id).map { it.roleId to it.scopeUnit }).containsExactly(role.id to unit)
            assertThat(classification.clearanceOf(id).id).isEqualTo(level.id)
            assertThat(views.positionDetail(seat).assignments.map { it.person.id }).containsExactly(id)
        }
        assertThat(outbox.all(tenant).filter { it.to == email }.map { it.template }).containsExactly("INVITATION")
        Audit.assertAudited(tenant.id, "org.assignment.created", assignmentOf(seat))
        // The position is taken now: a second person is not invited at all.
        val second = anEmail()
        val refused = invite(second, mapOf("clearanceLevelId" to level.id, "positionId" to seat))
        assertThat(refused).hasStatus(HttpStatus.CONFLICT)
        assertThat(refused).bodyJson().extractingPath("$.reason").isEqualTo("OVERLAP")
        assertThat(transactions.inTenant(tenant.id) { accounts.findByEmail(second) }).isNull()
        assertThat(outbox.all(tenant).map { it.to }).doesNotContain(second)
    }

    @Test
    fun `an invitation with a role, clearance or position that does not exist invites nobody`() {
        mapOf("roleId" to "ROLE_GONE", "clearanceLevelId" to "CLEARANCE_GONE", "positionId" to "POSITION_GONE").forEach { (field, reason) ->
            val email = anEmail()
            val refused = invite(email, mapOf(field to UUID.randomUUID()))
            assertThat(refused).hasStatus(HttpStatus.CONFLICT)
            assertThat(refused).bodyJson().extractingPath("$.reason").isEqualTo(reason)
            assertThat(transactions.inTenant(tenant.id) { accounts.findByEmail(email) }).isNull()
        }
    }

    @Test
    fun `someone who may only manage users cannot give a role with an invitation`() {
        val userManager =
            asAdmin {
                val person = accounts.create(anEmail(), "User Manager")
                accounts.setPassword(person.id, password)
                val role = roles.insert("User manager ${UUID.randomUUID()}", null, setOf(Permission.IDENTITY_USERS_MANAGE))
                grants.grant(person.id.value, role, null)
                person
            }
        val secret = Totp.base32(Totp.newSecret())
        asAdmin { mfaSeeding.ensureTotp(userManager.id, secret) }
        val cookie = signInWithCode(userManager, secret)
        val role = asAdmin { roles.all().first { it.builtIn == BuiltInRole.TENANT_ADMIN } }
        val email = anEmail()

        val refused =
            mvc.sendJson(
                HttpMethod.POST,
                tenant,
                "/api/v1/admin/users",
                cookie,
                """{"email":"$email","displayName":"X","tenantAdmin":false,"roleId":"${role.id}"}""",
                mapOf("Idempotency-Key" to UUID.randomUUID().toString()),
            )

        assertThat(refused).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(transactions.inTenant(tenant.id) { accounts.findByEmail(email) }).isNull()
    }

    @Test
    fun `an invitation is sent again with a new link, and the earlier link stops working`() {
        val email = anEmail()
        val id = UUID.fromString(invite(email).json().at("/id").asString())
        val user = transactions.inTenant(tenant.id) { accounts.findByEmail(email)!! }
        val first = tokenTo("INVITATION", email)

        assertThat(resend(user)).hasStatus(HttpStatus.NO_CONTENT)

        val second = tokenTo("INVITATION", email)
        assertThat(second).isNotEqualTo(first)
        assertThat(invitation(first)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(invitation(second)).hasStatus(HttpStatus.OK)
        Audit.assertAudited(tenant.id, "identity.user.invitation_resent", id.toString())
        // A flood of emails to one person ends at the limit.
        assertThat((1..5).map { resend(user).response.status }).contains(HttpStatus.TOO_MANY_REQUESTS.value())
    }

    @Test
    fun `an accepted invitation cannot be sent again, and an unknown person is not found`() {
        val active = accounts.anActiveUser(transactions, tenant, password)
        assertThat(resend(active)).hasStatus(HttpStatus.CONFLICT)
        assertThat(resend(active)).bodyJson().extractingPath("$.reason").isEqualTo("STATUS")
        assertThat(mvc.postJson(tenant, "/api/v1/admin/users/${UUID.randomUUID()}/invitation/resend", session))
            .hasStatus(HttpStatus.NOT_FOUND)
        assertThat(outbox.all(tenant).none { it.to == active.email && it.template == "INVITATION" }).isTrue()
    }

    @Test
    fun `a corrected name shows from now on, and the earlier one stays known for what was approved under it`() {
        val user = accounts.anActiveUser(transactions, tenant, password)
        val before = Instant.now()

        val renamed = update(user, name = "  Nadia Karim ")

        assertThat(renamed).hasStatus(HttpStatus.OK)
        assertThat(renamed).bodyJson().extractingPath("$.displayName").isEqualTo("Nadia Karim")
        assertThat(renamed.response.getHeader("ETag")).isEqualTo("\"${user.version + 1}\"")
        val between = Instant.now()
        assertThat(update(reload(user), name = "Nadia Karim-Haq")).hasStatus(HttpStatus.OK)
        transactions.inTenant(tenant.id) {
            val ids = listOf(user.id.value)
            assertThat(summaries.namesAt(ids, before)).containsEntry(user.id.value, user.displayName)
            assertThat(summaries.namesAt(ids, between)).containsEntry(user.id.value, "Nadia Karim")
            assertThat(summaries.namesAt(ids, Instant.now())).containsEntry(user.id.value, "Nadia Karim-Haq")
            assertThat(summaries.names(ids)).containsEntry(user.id.value, "Nadia Karim-Haq")
        }
        val entry = Audit.assertAudited(tenant.id, "identity.user.renamed", user.id.toString())
        assertThat(entry.canonical).contains("Nadia Karim", "Nadia Karim-Haq")
    }

    @Test
    fun `corrections need the current version, a fresh step-up, a valid name and address, and their own organisation`() {
        val user = accounts.anActiveUser(transactions, tenant, password)
        assertThat(update(user, name = "X", version = null)).hasStatus(HttpStatus.PRECONDITION_REQUIRED)
        assertThat(update(user, name = "X", version = user.version + 5)).hasStatus(HttpStatus.PRECONDITION_FAILED)
        assertThat(update(user, name = " ")).bodyJson().extractingPath("$.errors[0].field").isEqualTo("displayName")
        assertThat(update(user, email = "nonsense")).bodyJson().extractingPath("$.errors[0].field").isEqualTo("email")
        val same = update(user)
        assertThat(same).hasStatus(HttpStatus.OK)
        assertThat(same).bodyJson().extractingPath("$.version").isEqualTo(user.version.toInt())

        val other = registry.aTestTenant(transactions, settings, "correct-other", mfaRequired = false)
        val stranger = accounts.anActiveUser(transactions, other, password)
        assertThat(update(stranger, name = "Taken over")).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(transactions.inTenant(other.id) { accounts.find(stranger.id)!!.displayName }).isEqualTo(stranger.displayName)
        val plain = mvc.signIn(tenant, user.email, password)
        assertThat(update(user, name = "Self service", cookie = plain)).hasStatus(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `a new address signs in only once its owner confirms it, and the old address hears of both steps`() {
        val user = accounts.anActiveUser(transactions, tenant, password)
        val email = anEmail()

        val asked = update(user, email = email.uppercase())

        assertThat(asked).hasStatus(HttpStatus.OK)
        assertThat(asked).bodyJson().extractingPath("$.email").isEqualTo(user.email)
        assertThat(asked).bodyJson().extractingPath("$.pendingEmail").isEqualTo(email)
        assertThat(mvc.login(tenant, user.email, password)).hasStatus(HttpStatus.OK)
        assertThat(mvc.login(tenant, email, password)).hasStatus(HttpStatus.UNAUTHORIZED)
        val notice = outbox.last(tenant, "EMAIL_CHANGE_REQUESTED", user.email)
        assertThat(notice.params.getValue("email")).isEqualTo("p***@bank.example")
        val link = outbox.last(tenant, "EMAIL_CHANGE_CONFIRM", email)
        assertThat(link.params.getValue("link")).startsWith("https://${tenant.slug}.localhost/confirm-email#")
        val token = outbox.token(link)
        assertThat(lookUp(token)).bodyJson().extractingPath("$.email").isEqualTo("p***@bank.example")
        mvc.postJson(tenant, "/api/v1/auth/password-reset", null, """{"email":"${user.email}"}""")
        val oldReset = tokenTo("PASSWORD_RESET", user.email)

        assertThat(confirm(token)).hasStatus(HttpStatus.NO_CONTENT)

        assertThat(mvc.login(tenant, email, password)).hasStatus(HttpStatus.OK)
        assertThat(mvc.login(tenant, user.email, password)).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(outbox.all(tenant).map { it.template to it.to }).contains("EMAIL_CHANGED" to user.email)
        // The links sent before are spent, a password reset to the old address among them.
        assertThat(confirm(token)).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(lookUp(token)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(
            mvc.postJson(
                tenant,
                "/api/v1/auth/password-reset/complete",
                null,
                """{"token":"$oldReset","newPassword":"${aPassword()}"}""",
            ),
        ).hasStatus(HttpStatus.BAD_REQUEST)
        Audit.assertAudited(tenant.id, "identity.user.email_change_requested", user.id.toString())
        Audit.assertAudited(tenant.id, "identity.user.email_changed", user.id.toString(), user.id.toString())
    }

    @Test
    fun `a waiting address can be withdrawn or replaced, and its link then does nothing`() {
        val user = accounts.anActiveUser(transactions, tenant, password)
        val first = anEmail()
        val second = anEmail()
        update(user, email = first)
        update(reload(user), email = second)
        assertThat(confirm(tokenTo("EMAIL_CHANGE_CONFIRM", first))).hasStatus(HttpStatus.BAD_REQUEST)

        val withdrawn =
            mvc.sendJson(
                HttpMethod.DELETE,
                tenant,
                "/api/v1/admin/users/${user.id}/pending-email",
                session,
                headers = mapOf("If-Match" to "\"${reload(user).version}\""),
            )

        assertThat(withdrawn).hasStatus(HttpStatus.OK)
        assertThat(withdrawn.json().at("/pendingEmail").let { it.isMissingNode || it.isNull }).isTrue()
        assertThat(confirm(tokenTo("EMAIL_CHANGE_CONFIRM", second))).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(reload(user).email).isEqualTo(user.email)
        Audit.assertAudited(tenant.id, "identity.user.email_change_cancelled", user.id.toString())
    }

    @Test
    fun `an address of another account is refused, also when it was taken while waiting`() {
        val user = accounts.anActiveUser(transactions, tenant, password)
        val other = accounts.anActiveUser(transactions, tenant, password)
        val taken = update(user, email = other.email)
        assertThat(taken).hasStatus(HttpStatus.CONFLICT)
        assertThat(taken).bodyJson().extractingPath("$.errors[0].field").isEqualTo("email")

        val email = anEmail()
        update(user, email = email)
        asAdmin { accounts.create(email, "Someone Faster") }
        assertThat(confirm(tokenTo("EMAIL_CHANGE_CONFIRM", email))).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(reload(user).email).isEqualTo(user.email)
    }

    @Test
    fun `an expired link and a deactivated account confirm nothing`() {
        val user = accounts.anActiveUser(transactions, tenant, password)
        val email = anEmail()
        update(user, email = email)
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("update identity_action_token set expires_at = now() - interval '1 second' where user_id = ?").use {
                it.setObject(1, user.id.value)
                it.executeUpdate()
            }
            c.commit()
        }
        assertThat(confirm(tokenTo("EMAIL_CHANGE_CONFIRM", email))).hasStatus(HttpStatus.BAD_REQUEST)

        val leaver = accounts.anActiveUser(transactions, tenant, password)
        val next = anEmail()
        update(leaver, email = next)
        mvc.sendJson(
            HttpMethod.POST,
            tenant,
            "/api/v1/admin/users/${leaver.id}/deactivate",
            session,
            headers = mapOf("If-Match" to "\"${reload(leaver).version}\""),
        )
        assertThat(confirm(tokenTo("EMAIL_CHANGE_CONFIRM", next))).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(update(reload(leaver), email = anEmail())).bodyJson().extractingPath("$.reason").isEqualTo("STATUS")
        assertThat(update(reload(leaver), name = "Corrected Leaver")).hasStatus(HttpStatus.OK)
    }

    @Test
    fun `someone who has not accepted yet gets a new invitation at the corrected address at once`() {
        val wrong = anEmail()
        invite(wrong)
        val user = transactions.inTenant(tenant.id) { accounts.findByEmail(wrong)!! }
        val oldToken = tokenTo("INVITATION", wrong)
        val right = anEmail()

        val corrected = update(user, name = "Leila Nasser-Omar", email = right)

        assertThat(corrected).hasStatus(HttpStatus.OK)
        assertThat(corrected).bodyJson().extractingPath("$.email").isEqualTo(right)
        assertThat(corrected).bodyJson().extractingPath("$.status").isEqualTo(UserStatus.INVITED.name)
        assertThat(invitation(oldToken)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(invitation(tokenTo("INVITATION", right))).bodyJson().extractingPath("$.displayName").isEqualTo("Leila Nasser-Omar")
        assertThat(outbox.all(tenant).map { it.template to it.to }).doesNotContain("EMAIL_CHANGE_REQUESTED" to wrong)
    }

    @Test
    fun `two corrections of the same version at once - only one wins`() {
        val user = invited()
        val statuses = listOf("First", "Second").map { update(user, name = it).response.status }
        assertThat(statuses).containsExactly(HttpStatus.OK.value(), HttpStatus.PRECONDITION_FAILED.value())
    }

    private fun signInWithCode(
        user: UserAccount,
        secret: String,
    ): Cookie {
        val partial = mvc.login(tenant, user.email, password).response.getCookie("MEMO_SESSION")!!
        val code = Totp.code(Totp.decodeBase32(secret), Totp.step(Instant.now()))
        return mvc.postJson(tenant, "/api/v1/auth/mfa", partial, """{"code":"$code"}""").response.getCookie("MEMO_SESSION") ?: partial
    }

    /** A unit and a vacant position in it. */
    private fun aSeat(): Pair<UUID, UUID> =
        asAdmin {
            val start = LocalDate.of(2026, 1, 1)
            val entity = entities.create("Entity ${UUID.randomUUID()}", null, null, start)
            val unit = units.createUnit(entity.id, null, "U" + UUID.randomUUID().toString().take(8), "Credit", start)
            unit.id to positions.create(unit.id, null, "Officer", false, start).id
        }

    private fun assignmentOf(position: UUID) =
        asAdmin {
            views
                .positionDetail(position)
                .assignments
                .single()
                .id
                .toString()
        }
}
