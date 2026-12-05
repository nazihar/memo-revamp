package com.memo.testsupport

import com.memo.authz.internal.RoleStore
import com.memo.common.authz.AccessAdministration
import com.memo.common.authz.BuiltInRole
import com.memo.common.authz.RoleHolders
import com.memo.org.OrgDirectory
import com.memo.org.OrgSeeding
import com.memo.workflow.internal.DoaLifecycle
import com.memo.workflow.internal.DoaMember
import com.memo.workflow.internal.DoaRule
import com.memo.workflow.internal.DoaRuleGroup
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.util.UUID

/**
 * The DoA members fixture (design E05 §13, X6; test plan E05 T6): a credit unit with a DMD (Dave), a Managing Director
 * (Frank) and a vacant Deputy MD, the organisation admin role held there by Erin alone, and a published rule whose first
 * group is the DMD or the role and whose second ends with the Managing Director or his vacant deputy.
 */
abstract class DoaMembersIntegrationTest : MemoIntegrationTest() {
    @Autowired lateinit var seeding: OrgSeeding

    @Autowired lateinit var doa: DoaLifecycle

    @Autowired lateinit var org: OrgDirectory

    @Autowired lateinit var access: AccessAdministration

    @Autowired lateinit var roles: RoleStore

    @Autowired lateinit var roleHolders: RoleHolders

    protected val credit: UUID = UUID.randomUUID()
    protected val dmd: UUID = UUID.randomUUID()
    protected val md: UUID = UUID.randomUUID()
    protected val deputy: UUID = UUID.randomUUID()
    protected lateinit var role: UUID
    protected lateinit var roleName: String
    protected lateinit var alice: Person
    protected lateinit var dave: Person
    protected lateinit var erin: Person
    protected lateinit var frank: Person

    @BeforeEach
    fun doaMembers() {
        alice = person()
        dave = person()
        erin = person()
        frank = person()
        val start = LocalDate.of(2026, 1, 1)
        val entity = UUID.randomUUID()
        asUser(admin) {
            seeding.legalEntity(entity, "Bank", start)
            seeding.unit(credit, entity, null, "CR", "Credit", start)
            seeding.position(dmd, credit, "DMD", head = false, start)
            seeding.position(md, credit, "Managing Director", head = true, start)
            seeding.position(deputy, credit, "Deputy MD", head = false, start)
            seeding.assignment(dmd, dave.id, start)
            seeding.assignment(md, frank.id, start)
            role = checkNotNull(roles.builtInRoleId(BuiltInRole.ORG_ADMIN))
            roleName = checkNotNull(roleHolders.names()[role])
            access.grantBuiltIn(erin.id, BuiltInRole.ORG_ADMIN, credit)
        }
        val rule =
            DoaRule(
                name = "Large credit",
                subjectType = "memo",
                groups =
                    listOf(
                        DoaRuleGroup(
                            1,
                            listOf(DoaMember("position", positionId = dmd), DoaMember("role", roleId = role, unit = "$credit")),
                        ),
                        DoaRuleGroup(1, listOf(DoaMember("position", positionId = md), DoaMember("position", positionId = deputy))),
                    ),
            )
        val today = asUser(admin) { org.today() }
        val draft = asUser(admin) { doa.create(today, listOf(rule)) }
        asUser(admin) { doa.submit(1, draft.version.revision) }
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        asUser(checker) { doa.approve(1, null) }
    }
}
