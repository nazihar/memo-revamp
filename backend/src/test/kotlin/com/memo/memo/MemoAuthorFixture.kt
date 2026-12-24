package com.memo.memo

import com.memo.authz.internal.GrantAdmin
import com.memo.authz.internal.RoleAdmin
import com.memo.common.authz.Permission
import com.memo.identity.MfaSeeding
import com.memo.identity.UserLifecycle
import com.memo.identity.mfa.Totp
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypeLifecycle
import com.memo.memo.internal.MemoTypeSettings
import com.memo.memo.internal.MemoTypes
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.login
import com.memo.testsupport.postJson
import com.memo.testsupport.sessionCookie
import org.assertj.core.api.Assertions.assertThat
import org.springframework.beans.factory.annotation.Autowired
import java.time.Instant
import java.util.UUID

/** Memos of a chosen type through their life over HTTP, for the tests of the owner's updates of 2026-12-24. */
abstract class MemoAuthorFixture : MemoIntegrationTest() {
    @Autowired lateinit var types: MemoTypes

    @Autowired lateinit var typeLifecycle: MemoTypeLifecycle

    @Autowired lateinit var userLifecycle: UserLifecycle

    @Autowired lateinit var roles: RoleAdmin

    @Autowired lateinit var grants: GrantAdmin

    @Autowired lateinit var mfaSeeding: MfaSeeding

    /** A type published with [change] made to its first settings: drafted by the admin, approved by a second one. */
    fun aType(
        name: String = "Purchase ${UUID.randomUUID().toString().take(6)}",
        change: (MemoTypeSettings) -> MemoTypeSettings = { it },
    ): UUID {
        val type = asUser(admin) { types.create(MemoTypeFields(name, null, false, true)) }
        publish(type.id, change)
        return type.id
    }

    /** Publishes a new version of [type] with [change] made to the current one. */
    fun publish(
        type: UUID,
        change: (MemoTypeSettings) -> MemoTypeSettings,
    ) {
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        val published = asUser(admin) { types.published(type)!! }
        val draft = asUser(admin) { typeLifecycle.newDraft(type, change(published.settings)) }
        asUser(admin) { typeLifecycle.submit(type, draft.number, draft.revision) }
        asUser(checker) { typeLifecycle.approve(type, draft.number, null) }
    }

    fun switchOff(type: UUID) {
        asUser(admin) {
            types.setActive(type, types.get(type).version, active = false)
        }
    }

    fun leaves(person: Person) {
        asUser(admin) { userLifecycle.deactivate(person.account.id, accounts.find(person.account.id)!!.version, admin.id) }
    }

    fun aDraftOf(
        type: UUID,
        initiator: Person,
        subject: String = "Memo",
        metadata: String = "{}",
        rank: Int = 0,
    ): String {
        val body =
            """{"subject":"$subject","typeId":"$type","classificationId":"${levels()[rank].id}","metadata":$metadata}"""
        return create(initiator.session, body).json()["id"].asString()
    }

    /** A memo of the General type of [initiator], sent to [approvers]. */
    fun submitted(
        initiator: Person,
        vararg approvers: Person,
        rank: Int = 0,
    ): String = send(aDraft(initiator, rank), initiator, *approvers)

    fun send(
        id: String,
        initiator: Person,
        vararg approvers: Person,
    ): String {
        uploadDocument(id, initiator.session)
        assertThat(route(id, initiator, *approvers)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    fun task(
        memo: String,
        who: Person,
    ): String = get(memo, who.session).json()["myTask"]["id"].asString()

    fun actions(
        memo: String,
        who: Person,
    ): List<String> = get(memo, who.session).json()["allowedActions"].toList().map { it.asString() }

    /** A person holding [permissions] everywhere, or for [unit]; signed in with TOTP, as privileged permissions ask (ADR-0024). */
    fun privileged(
        vararg permissions: Permission,
        unit: UUID? = null,
    ): Person {
        val password = aPassword()
        val account = accounts.anActiveUser(transactions, tenant, password)
        asUser(admin) {
            val role = roles.create("Role ${UUID.randomUUID()}", null, permissions.toSet())
            grants.grant(account.id.value, role.id, unit)
        }
        val secret = Totp.base32(Totp.newSecret())
        transactions.inTenant(tenant.id) { mfaSeeding.ensureTotp(account.id, secret) }
        val partial = requireNotNull(mvc.login(tenant, account.email, password).sessionCookie())
        val code = Totp.code(Totp.decodeBase32(secret), Totp.step(Instant.now()))
        return Person(
            account,
            requireNotNull(mvc.postJson(tenant, "/api/v1/auth/mfa", partial, """{"code":"$code"}""").sessionCookie(partial)),
        )
    }

    /** A signed-in person of another organisation, whose session is sent to this one's host. */
    fun aStrangerElsewhere(): Person {
        val here = tenant
        memoTenant()
        return person().also { tenant = here }
    }
}
