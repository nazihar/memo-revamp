package com.memo.forum

import com.memo.common.authz.AccessAdministration
import com.memo.common.authz.Clearances
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumNotFoundException
import com.memo.forum.internal.ForumSubmissions
import com.memo.forum.internal.ForumTypeLifecycle
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.forum.internal.ReferTargets
import com.memo.forum.internal.SubmissionTriage
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.Latency
import com.memo.testsupport.TestTenant
import com.memo.testsupport.TestWorkflowSubject
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.workflow.WorkflowSeeding
import com.memo.workflow.Workflows
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.assertj.core.api.Assumptions.assumeThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.util.UUID

/**
 * The refer targets (redesign E09 T2, design §6 E09-a, threat model): the secretary of a committee, or `forums.manage`,
 * lists every active committee but this one that their clearance reaches, whether or not they sit on it; a dissolved
 * committee and one classified above them (its own level or its type's default) are left out. Anyone else is forbidden,
 * a committee they cannot see is 404, and another tenant never sees the list. A referral to a listed committee goes
 * through `refer` and through a meeting's decision as before.
 */
class ReferTargetsIT : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var types: ForumTypes

    @Autowired lateinit var lifecycle: ForumTypeLifecycle

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    @Autowired lateinit var targets: ReferTargets

    @Autowired lateinit var submissions: ForumSubmissions

    @Autowired lateinit var triage: SubmissionTriage

    @Autowired lateinit var placements: SubmissionPlacements

    @Autowired lateinit var decisions: ForumDecisions

    @Autowired lateinit var seeding: WorkflowSeeding

    @Autowired lateinit var workflows: Workflows

    @Autowired lateinit var access: AccessAdministration

    @Autowired lateinit var clearances: Clearances

    private lateinit var tenant: TestTenant
    private lateinit var admin: UserAccount
    private lateinit var checker: UserAccount
    private lateinit var initiator: UserAccount
    private lateinit var reviewer: UserAccount
    private lateinit var secretary: UserAccount
    private lateinit var boardSecretary: UserAccount
    private lateinit var member: UserAccount
    private lateinit var outsider: UserAccount
    private lateinit var typeId: UUID
    private lateinit var credit: UUID
    private lateinit var risk: UUID
    private var topRank = 0

    @BeforeEach
    fun setUp() {
        tenant = registry.aTestTenant(transactions, settings, "refertargets", mfaRequired = false)
        admin = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        initiator = accounts.anActiveUser(transactions, tenant, aPassword())
        reviewer = accounts.anActiveUser(transactions, tenant, aPassword())
        secretary = accounts.anActiveUser(transactions, tenant, aPassword())
        boardSecretary = accounts.anActiveUser(transactions, tenant, aPassword())
        member = accounts.anActiveUser(transactions, tenant, aPassword())
        outsider = accounts.anActiveUser(transactions, tenant, aPassword())
        val levels = asUser(admin) { clearances.levels() }
        assumeThat(levels.size).isGreaterThan(1)
        val top = levels.last()
        topRank = top.rank
        typeId = asUser(admin) { types.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }.type.id
        credit = forum("credit-committee", "MCC", "Management Credit Committee")
        risk = forum("board-risk", "BRC", "Board Risk Committee")
        val audit = forum("audit", "AUD", "Audit Committee")
        asUser(admin) { forums.dissolve(audit, forums.get(audit).version, null, "Merged into the Board Risk Committee") }
        forum("strategy", "STR", "Strategy Committee", classificationId = top.id)
        forum("special", "SPC", "Special Committee", type = secretType(top.id))
        asUser(admin) { members.add(credit, MemberInput(userId = secretary.id.value, role = ForumRole.SECRETARY)) }
        asUser(admin) { members.add(credit, MemberInput(userId = member.id.value)) }
        asUser(admin) { members.add(risk, MemberInput(userId = boardSecretary.id.value, role = ForumRole.SECRETARY)) }
    }

    private fun forum(
        key: String,
        code: String,
        name: String,
        classificationId: UUID? = null,
        type: UUID = typeId,
    ): UUID = asUser(admin) { forums.create(ForumInput(key, code, name, code, type, classificationId = classificationId)) }.id

    /** A committee type whose published version defaults its committees to [level]. */
    private fun secretType(level: UUID): UUID {
        val type = asUser(admin) { types.create("SC", "Special committee", ForumTypePreset.MANAGEMENT_COMMITTEE) }.type.id
        val draft = asUser(admin) { lifecycle.get(type, 1) }
        val saved =
            asUser(admin) { lifecycle.replace(type, 1, draft.revision, draft.settings.copy(defaultClassificationId = level)) }
        asUser(admin) { lifecycle.submit(type, 1, saved.revision) }
        asUser(checker) { lifecycle.approve(type, 1, null) }
        return type
    }

    private fun names(
        user: UserAccount,
        forumId: UUID = credit,
    ): List<String> = asUser(user) { targets.of(forumId) }.map { it.name }

    @Test
    fun `the secretary lists every active committee but their own that they are cleared for, sitting on it or not`() {
        // The secretary does not sit on the Board Risk Committee; the Audit Committee is dissolved; the Strategy and
        // Special committees are classified above them (the second through its type's default).
        assertThat(names(secretary)).containsExactly("Board Risk Committee")
        assertThat(names(boardSecretary, risk)).containsExactly("Management Credit Committee")
        // forums.manage lists the same for any committee it sees, never the committee itself.
        assertThat(names(admin)).containsExactly("Board Risk Committee")
        assertThat(names(admin, risk)).containsExactly("Management Credit Committee")

        asUser(admin) { access.ensureClearance(secretary.id.value, topRank) }
        assertThat(asUser(secretary) { targets.of(credit) }.map { it.code }).containsExactly("BRC", "SPC", "STR")
    }

    @Test
    fun `a member, another committee's secretary and a reader are forbidden, and a committee they cannot see is 404`() {
        assertThatThrownBy { asUser(member) { targets.of(credit) } }.isInstanceOf(ForbiddenException::class.java)
        // Another committee's secretary does not see this one: 404, as GET /forums/{id}.
        assertThatThrownBy { asUser(boardSecretary) { targets.of(credit) } }.isInstanceOf(ForumNotFoundException::class.java)
        assertThatThrownBy { asUser(outsider) { targets.of(credit) } }.isInstanceOf(ForumNotFoundException::class.java)
        assertThatThrownBy { asUser(secretary) { targets.of(UUID.randomUUID()) } }.isInstanceOf(ForumNotFoundException::class.java)
        // Seeing every committee (forum.read) is not enough to triage: 403 for the reader and for another committee's secretary.
        asUser(admin) { access.grantCustom(outsider.id.value, "Committee readers", setOf(Permission.FORUM_READ)) }
        asUser(admin) { access.grantCustom(boardSecretary.id.value, "Committee readers too", setOf(Permission.FORUM_READ)) }
        assertThatThrownBy { asUser(outsider) { targets.of(credit) } }.isInstanceOf(ForbiddenException::class.java)
        assertThatThrownBy { asUser(boardSecretary) { targets.of(credit) } }.isInstanceOf(ForbiddenException::class.java)
    }

    @Test
    fun `another tenant's administrator gets 404 for this tenant's committee and never lists it`() {
        val other = registry.aTestTenant(transactions, settings, "refertargets-b", mfaRequired = false)
        val otherAdmin = accounts.anActiveUser(transactions, other, aPassword(), tenantAdmin = true)
        val type =
            asUser(otherAdmin, other) {
                types.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true)
            }.type.id
        val own = asUser(otherAdmin, other) { forums.create(ForumInput("credit-committee", "MCC", "Their Credit Committee", "C", type)) }.id
        val theirs = asUser(otherAdmin, other) { forums.create(ForumInput("board", "BOD", "Their Board", "B", type)) }.id
        assertThatThrownBy { asUser(otherAdmin, other) { targets.of(credit) } }.isInstanceOf(ForumNotFoundException::class.java)
        assertThat(asUser(otherAdmin, other) { targets.of(own) }.map { it.id }).containsExactly(theirs)
    }

    @Test
    fun `a referral to a listed committee goes through refer and through a meeting's decision`() {
        val target = asUser(secretary) { targets.of(credit) }.single().id
        assertThat(target).isEqualTo(risk)
        workflow()

        val triaged = escalated()
        val row = asUser(secretary) { submissions.get(credit, triaged) }
        val referred = asUser(secretary) { triage.refer(credit, triaged, row.version, target, "Above the committee's limit") }
        assertThat(referred.status).isEqualTo(SubmissionStatus.REFERRED)

        val decided = escalated()
        asUser(secretary) { placements.place(credit, decided, UUID.randomUUID(), LocalDate.of(2026, 12, 17)) }
        val atMeeting = asUser(secretary) { decisions.referAtMeeting(decided, target, "A risk matter") }
        assertThat(atMeeting.status).isEqualTo(SubmissionStatus.REFERRED)

        val atRisk = asUser(boardSecretary) { submissions.queue(risk, emptySet()) }
        assertThat(atRisk.map { it.previousId }).containsExactlyInAnyOrder(triaged, decided)
    }

    @Test
    fun `200 committees are listed within budget`() {
        repeat(VOLUME) { forum("bulk-$it", "B$it", "Bulk committee ${"%03d".format(it)}") }
        assertThat(asUser(secretary) { targets.of(credit) }).hasSize(VOLUME + 1)
        val p95 = Latency.p95(WARM_UP, RUNS) { asUser(secretary, read = true) { targets.of(credit) } }
        println("ReferTargetsIT p95 at ${VOLUME + 5} committees: $p95 ms")
        assertThat(p95).isLessThan(BUDGET_MS * 2)
    }

    private fun workflow() {
        val body =
            """
            {"schemaVersion":2,"start":"review","steps":[
              {"id":"review","type":"approve","name":"Review","assignee":{"kind":"person","userId":"${reviewer.id.value}"},"next":"committee"},
              {"id":"committee","type":"escalate-to-forum","forum":"credit-committee","wait":true,"next":"end"}
            ]}
            """
        asUser(admin) { seeding.submit("credit-to-committee", "Credit to committee", body) }
        asUser(checker) { seeding.approve("credit-to-committee") }
    }

    /** A new item reviewed and now queued for the credit committee: its submission. */
    private fun escalated(): UUID {
        val item = UUID.randomUUID()
        val started =
            asUser(initiator) { workflows.start(TestWorkflowSubject.TYPE, item, emptyList(), definitionKey = "credit-to-committee") }
        asUser(reviewer) { workflows.approve(checkNotNull(started.openTaskId)) }
        return asUser(secretary) { submissions.queue(credit, emptySet()) }.single { it.subjectId == item }.id
    }

    private fun <T> asUser(
        user: UserAccount,
        on: TestTenant = tenant,
        read: Boolean = false,
        block: () -> T,
    ): T =
        ActorContext.call(ActorScope(Actor.User(user.id.value), null)) {
            TenantContext.call(on.id) { if (read) transactions.readInTenant(on.id, block) else transactions.inTenant(on.id, block) }
        }

    private companion object {
        const val VOLUME = 200
        const val WARM_UP = 5
        const val RUNS = 20
        const val BUDGET_MS = 50L
    }
}
