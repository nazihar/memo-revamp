package com.memo.forum

import com.memo.actions.ActionFixture
import com.memo.common.authz.Permission
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumTypeImpact
import com.memo.forum.internal.ForumTypeSettings
import com.memo.forum.internal.ImpactDeadline
import com.memo.forum.internal.MemberInput
import com.memo.identity.MfaSeeding
import com.memo.identity.UserAccount
import com.memo.identity.mfa.Totp
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.login
import com.memo.testsupport.onHost
import com.memo.testsupport.postJson
import com.memo.testsupport.sessionCookie
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.Instant
import java.util.UUID

/**
 * Who a committee type draft affects and the committees using a type (redesign E11 T3, design §3.3, decision 7, threat
 * model "the impact names committees"; the preview on any version is in ForumTypeMinutesPolicyIT). The
 * Board committee type is used by the Board Risk Committee (seven voting members, all independent, and a secretary), a
 * second committee cleared for everyone with one member, and a third classified above the administrators' clearance.
 */
class ForumTypeImpactIT : ActionFixture() {
    override fun label() = "typeimpact"

    @Autowired lateinit var impact: ForumTypeImpact

    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var mfaSeeding: MfaSeeding

    /** A committee of the Board committee type, at [classificationId] (left out: the type's default). */
    private fun committee(
        code: String,
        classificationId: UUID? = null,
    ): UUID =
        asUser(admin) {
            forums.create(ForumInput(code.lowercase(), code, "$code committee", code, typeId, classificationId = classificationId))
        }.id

    /** The type's next draft with [change] applied; its number. */
    private fun draft(change: (ForumTypeSettings) -> ForumTypeSettings): Int {
        val draft = asUser(admin) { typeVersions.newDraft(typeId) }
        asUser(admin) { typeVersions.replace(typeId, draft.number, draft.revision, change(draft.settings)) }
        return draft.number
    }

    private fun publishedSettings(): ForumTypeSettings = asUser(admin) { typeVersions.get(typeId, 1) }.settings

    /** The committees of the type: one cleared with a single member, and one above everyone's clearance here. */
    private fun twoMore(): UUID {
        val mcc = committee("MCC")
        asUser(admin) { members.add(mcc, MemberInput(userId = director.id.value, role = ForumRole.MEMBER)) }
        assertThat(levels()).hasSizeGreaterThan(1)
        committee("XRC", levels().last().id)
        return mcc
    }

    /** A signed-in session, past the second step, of a new person holding only [permissions]. */
    private fun sessionWith(vararg permissions: Permission): Pair<UserAccount, Cookie> {
        val password = aPassword()
        val account = accounts.anActiveUser(transactions, tenant, password)
        asUser(admin) { access.grantCustom(account.id.value, "Holders ${UUID.randomUUID()}", permissions.toSet()) }
        val secret = Totp.base32(Totp.newSecret())
        transactions.inTenant(tenant.id) { mfaSeeding.ensureTotp(account.id, secret) }
        val partial = requireNotNull(mvc.login(tenant, account.email, password).sessionCookie())
        val code = Totp.code(Totp.decodeBase32(secret), Totp.step(Instant.now()))
        return account to requireNotNull(mvc.postJson(tenant, "/api/v1/auth/mfa", partial, """{"code":"$code"}""").sessionCookie(partial))
    }

    private fun get(
        path: String,
        session: Cookie,
        on: TestTenant = tenant,
    ): MvcTestResult =
        mvc
            .get()
            .uri(path)
            .with(onHost(on.slug))
            .cookie(session)
            .exchange()

    private fun MvcTestResult.json() = json.readTree(response.contentAsString)

    private fun MvcTestResult.reason() = json()["reason"].asString()

    @Test
    fun `a draft raising the quorum lists each cleared committee with its next meeting, deadline and quorum, and warns`() {
        val mcc = twoMore()
        val day = today.plusDays(30)
        val next = scheduled(day)
        val was = publishedSettings().submissionPolicy.deadlineWorkingDays
        val number =
            draft {
                it.copy(
                    quorum = it.quorum.copy(minimum = 6),
                    submissionPolicy = it.submissionPolicy.copy(deadlineWorkingDays = was + 2),
                )
            }

        val view = asUser(admin) { impact.impact(typeId, number) }
        assertThat(view.committees.map { it.committee.code }).containsExactly("BRC", "MCC")
        assertThat(view.restricted).isEqualTo(1)
        assertThat(view.warnings).isEqualTo(1)

        val board = view.committees.single { it.committee.id == brc }
        assertThat(board.nextMeeting?.id).isEqualTo(next.id)
        assertThat(board.nextMeeting?.pinned).isTrue()
        assertThat(board.nextMeeting?.timeZone).isEqualTo("Asia/Dhaka")
        val date = asUser(admin) { workingDays.before(day, was + 2) }
        assertThat(board.papersDeadline).isEqualTo(ImpactDeadline(was + 2, was, date))
        assertThat(board.quorate).isTrue()
        assertThat(board.openActions).isNull()

        val management = view.committees.single { it.committee.id == mcc }
        assertThat(management.nextMeeting).isNull()
        assertThat(management.papersDeadline).isEqualTo(ImpactDeadline(was + 2, was, null))
        assertThat(management.quorate).isFalse()

        // Under a rule the board's seven independent members cannot meet, it warns too.
        val stricter = asUser(admin) { typeVersions.get(typeId, number) }
        asUser(admin) {
            val rule = stricter.settings.quorum.copy(minimum = 8)
            typeVersions.replace(typeId, number, stricter.revision, stricter.settings.copy(quorum = rule))
        }
        assertThat(asUser(admin) { impact.impact(typeId, number) }.warnings).isEqualTo(2)
    }

    @Test
    fun `open actions are counted only when the draft changes the actions policy`() {
        val running = deciding()
        issued(deciding = running)
        raise(running.meeting.id, running.credit)
        val number = draft { it.copy(quorum = it.quorum.copy(minimum = 3)) }
        assertThat(asUser(admin) { impact.impact(typeId, number) }.committees.single().openActions).isNull()

        val saved = asUser(admin) { typeVersions.get(typeId, number) }
        val actions = saved.settings.actions
        asUser(admin) {
            val amber = actions.copy(amberWorkingDays = actions.amberWorkingDays + 1)
            typeVersions.replace(typeId, number, saved.revision, saved.settings.copy(actions = amber))
        }
        // The issued action is open; the one only raised is a draft, not counted.
        assertThat(asUser(admin) { impact.impact(typeId, number) }.committees.single().openActions).isEqualTo(1)
    }

    @Test
    fun `over HTTP, managers and approvers only, open versions only, the list's count, and nothing across tenants`() {
        twoMore()
        val number = draft { it.copy(quorum = it.quorum.copy(minimum = 3)) }
        val manager = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val (_, approver) = sessionWith(Permission.FORUM_TYPES_APPROVE)
        val password = aPassword()
        val nobody = mvc.signIn(tenant, accounts.anActiveUser(transactions, tenant, password).email, password)
        val path = "/api/v1/admin/forum-types/$typeId/versions/$number/impact"

        val asManager = get(path, manager)
        assertThat(asManager).hasStatusOk()
        assertThat(asManager.response.getHeader("Cache-Control")).contains("no-store")
        assertThat(asManager.json()["committees"].size()).isEqualTo(2)
        assertThat(asManager.json()["restricted"].asInt()).isEqualTo(1)
        assertThat(asManager.response.contentAsString).doesNotContain("XRC")
        assertThat(get(path, approver)).hasStatusOk()
        assertThat(get(path, nobody)).hasStatus(HttpStatus.FORBIDDEN)

        // The list counts every active committee of the type; "Used by" names the cleared ones.
        val list = get("/api/v1/admin/forum-types", manager).json()
        assertThat((0 until list.size()).map { list[it] }.single { it["id"].asString() == "$typeId" }["committees"].asInt()).isEqualTo(3)
        val usedBy = get("/api/v1/admin/forum-types/$typeId/committees", approver)
        assertThat(usedBy).hasStatusOk()
        val codes = usedBy.json()["committees"].let { c -> (0 until c.size()).map { c[it]["code"].asString() } }
        assertThat(codes).containsExactly("BRC", "MCC")
        assertThat(usedBy.json()["restricted"].asInt()).isEqualTo(1)
        assertThat(get("/api/v1/admin/forum-types/$typeId/committees", nobody)).hasStatus(HttpStatus.FORBIDDEN)

        // A published version, and one retired when its successor was published, have no impact to show.
        assertThat(get("/api/v1/admin/forum-types/$typeId/versions/1/impact", manager).reason()).isEqualTo("WRONG_STATE")
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        asUser(admin) { typeVersions.submit(typeId, number, typeVersions.get(typeId, number).revision) }
        assertThat(get(path, manager)).hasStatusOk()
        asUser(checker) { typeVersions.approve(typeId, number, null) }
        val published = get(path, manager)
        assertThat(published).hasStatus(HttpStatus.CONFLICT)
        assertThat(published.reason()).isEqualTo("WRONG_STATE")
        assertThat(get("/api/v1/admin/forum-types/$typeId/versions/1/impact", manager).reason()).isEqualTo("WRONG_STATE")

        // Another tenant's administrator finds no such type.
        val other = registry.aTestTenant(transactions, settings, "typeimpactb", mfaRequired = false)
        val theirs = mvc.adminSession(other, accounts, transactions, mfaSeeding)
        assertThat(get(path, theirs, other)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(get("/api/v1/admin/forum-types/$typeId/committees", theirs, other)).hasStatus(HttpStatus.NOT_FOUND)
    }
}
