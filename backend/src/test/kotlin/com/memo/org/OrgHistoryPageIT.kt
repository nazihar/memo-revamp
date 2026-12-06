package com.memo.org

import com.memo.common.authz.AccessAdministration
import com.memo.common.authz.BuiltInRole
import com.memo.common.authz.ForbiddenException
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.MfaSeeding
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.org.internal.Assignments
import com.memo.org.internal.HistoryEntryResponse
import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgHistory
import com.memo.org.internal.OrgUnits
import com.memo.org.internal.OrgViews
import com.memo.org.internal.Period
import com.memo.org.internal.Positions
import com.memo.org.internal.ReportingLines
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.assertj.MockMvcTester
import java.time.LocalDate
import java.util.UUID

/**
 * The position's history page (E06-e, E06-f, E06-g, design E06 §5): the position's own entries with its assignments' and
 * reporting lines' (`objectType`), newest first, by cursor; the reader rule of the first contract (`audit.read`, or
 * `org.manage` on the unit), which stays as it was; and the unit's path on the position.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OrgHistoryPageIT : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var access: AccessAdministration

    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    @Autowired lateinit var positions: Positions

    @Autowired lateinit var assignments: Assignments

    @Autowired lateinit var lines: ReportingLines

    @Autowired lateinit var history: OrgHistory

    @Autowired lateinit var views: OrgViews

    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var mfaSeeding: MfaSeeding

    private val jan1: LocalDate = LocalDate.of(2026, 1, 1)
    private val jun1: LocalDate = LocalDate.of(2026, 6, 1)

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "orghist", mfaRequired = false) }

    private val admin: UserAccount by lazy { accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true) }

    /** A top unit and a unit below it, and a second top unit. */
    private val tree: Triple<UUID, UUID, UUID> by lazy {
        asUser(admin) {
            val entity = entities.create("Bank ${code()}", null, null, jan1)
            val top = units.createUnit(entity.id, null, code(), "Head Office", jan1).id
            val below = units.createUnit(entity.id, top, code(), "Credit Risk", jan1).id
            val other = units.createUnit(entity.id, null, code(), "Branches", jan1).id
            Triple(top, below, other)
        }
    }

    private fun <T> asUser(
        user: UserAccount,
        block: () -> T,
    ): T =
        ActorContext.call(ActorScope(Actor.User(user.id.value), null)) {
            TenantContext.call(tenant.id) { transactions.inTenant(tenant.id, block) }
        }

    private fun code() = "H" + UUID.randomUUID().toString().take(8)

    private fun aPerson(): UserAccount = accounts.anActiveUser(transactions, tenant, aPassword())

    /** A position whose holder changed on 1 June and whose reporting line moved on 1 June: its id. */
    private fun aBusyPosition(): UUID =
        asUser(admin) {
            val unit = tree.second
            val seat = positions.create(unit, code(), "Analyst", false, jan1)
            val boss = positions.create(unit, code(), "Head of credit", false, jan1)
            val other = positions.create(tree.first, code(), "Chief risk officer", false, jan1)
            val first = assignments.assign(seat.id, aPerson().id.value, Period(jan1, null))
            assignments.changeDates(first.id, first.version, Period(jan1, jun1))
            assignments.assign(seat.id, aPerson().id.value, Period(jun1, null))
            val line = lines.create(seat.id, boss.id, Period(jan1, null))
            lines.changeDates(line.id, line.version, Period(jan1, jun1))
            lines.create(seat.id, other.id, Period(jun1, null))
            positions.update(seat.id, seat.version, null, "Senior analyst", false)
            seat.id
        }

    private fun all(
        position: UUID,
        size: Int,
    ): List<HistoryEntryResponse> {
        val found = mutableListOf<HistoryEntryResponse>()
        var cursor: String? = null
        do {
            val page = asUser(admin) { history.page("position", position, cursor, size) }
            assertThat(page.items.size).isLessThanOrEqualTo(size)
            found += page.items
            cursor = page.next
        } while (cursor != null)
        return found
    }

    @Test
    fun `a position's page lists its holders and reporting lines with their object types, newest first, by cursor`() {
        val seat = aBusyPosition()

        val entries = all(seat, size = 2)

        assertThat(entries.map { it.objectType }.toSet()).containsExactlyInAnyOrder("org.position", "org.assignment", "org.reporting_line")
        assertThat(entries.count { it.objectType == "org.assignment" }).isEqualTo(3)
        assertThat(entries.count { it.objectType == "org.reporting_line" }).isEqualTo(3)
        assertThat(entries.count { it.objectType == "org.position" }).isEqualTo(2)
        assertThat(entries.map { it.occurredAt }).isSortedAccordingTo(Comparator.reverseOrder())
        assertThat(entries.first().action).isEqualTo("org.position.updated")
        assertThat(entries.last().action).isEqualTo("org.position.created")
        assertThat(all(seat, size = 50)).containsExactlyElementsOf(entries)
        // The first contract is unchanged: the position's own entries only, now with their object type.
        val old = asUser(admin) { history.list("position", seat, 50) }
        assertThat(old.map { it.action }).containsExactly("org.position.updated", "org.position.created")
        assertThat(old.map { it.objectType }).containsOnly("org.position")
    }

    @Test
    fun `a unit's page holds the unit's own entries`() {
        val (top, _, _) = tree

        val page = asUser(admin) { history.page("unit", top, null, 50) }

        assertThat(page.items.map { it.objectType }).containsOnly("org.unit")
        assertThat(page.items.map { it.action }).contains("org.unit.created")
        assertThat(page.next).isNull()
    }

    @Test
    fun `audit read or org manage on the unit reads it, elsewhere or a plain reader is refused`() {
        val seat = aBusyPosition()
        val auditor = aPerson()
        val unitAdmin = aPerson()
        val elsewhere = aPerson()
        val reader = aPerson()
        transactions.inTenant(tenant.id) {
            access.grantBuiltIn(auditor.id.value, BuiltInRole.AUDITOR, null)
            access.grantBuiltIn(unitAdmin.id.value, BuiltInRole.ORG_ADMIN, tree.second)
            access.grantBuiltIn(elsewhere.id.value, BuiltInRole.ORG_ADMIN, tree.third)
        }

        assertThat(asUser(auditor) { history.page("position", seat, null, 5) }.items).hasSize(5)
        assertThat(asUser(unitAdmin) { history.page("position", seat, null, 5) }.items).hasSize(5)
        assertThatThrownBy { asUser(elsewhere) { history.page("position", seat, null, 5) } }.isInstanceOf(ForbiddenException::class.java)
        assertThatThrownBy { asUser(reader) { history.page("position", seat, null, 5) } }.isInstanceOf(ForbiddenException::class.java)
    }

    @Test
    fun `through the API a reader gets 403, an administrator the page, and a bad cursor 400`() {
        val seat = aBusyPosition()
        val password = aPassword()
        val reader = accounts.anActiveUser(transactions, tenant, password)
        val uri = "/api/v1/org/history/position/$seat/page"
        val readerSession = mvc.signIn(tenant, reader.email, password)
        val adminSession = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)

        assertThat(
            mvc
                .get()
                .uri(uri)
                .with(onHost(tenant.slug))
                .cookie(readerSession)
                .exchange(),
        ).hasStatus(403)
        val page =
            mvc
                .get()
                .uri("$uri?limit=3")
                .with(onHost(tenant.slug))
                .cookie(adminSession)
                .exchange()
        assertThat(page).hasStatusOk()
        assertThat(page).bodyJson().extractingPath("$.items.length()").isEqualTo(3)
        assertThat(page).bodyJson().extractingPath("$.next").isNotNull()
        assertThat(
            mvc
                .get()
                .uri("$uri?cursor=nope")
                .with(onHost(tenant.slug))
                .cookie(adminSession)
                .exchange(),
        ).hasStatus(400)
    }

    @Test
    fun `a position names its unit's path, the top unit first`() {
        val seat = asUser(admin) { positions.create(tree.second, code(), "Clerk", false, jan1) }

        val detail = asUser(admin) { views.positionDetail(seat.id) }

        assertThat(detail.unit.name).isEqualTo("Credit Risk")
        assertThat(detail.unitPath.map { it.name }).containsExactly("Head Office")
        assertThat(asUser(admin) { views.positionDetail(positions.create(tree.first, code(), "Clerk", false, jan1).id) }.unitPath).isEmpty()
    }
}
