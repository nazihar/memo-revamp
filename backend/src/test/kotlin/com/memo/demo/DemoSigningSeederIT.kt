package com.memo.demo

import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.signature.AnchorKind
import com.memo.signature.SignerCredentials
import com.memo.signature.internal.CredentialStore
import com.memo.signature.internal.NoCredentials
import com.memo.signature.internal.TrustAnchors
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import io.mockk.mockk
import io.mockk.verify
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.DefaultApplicationArguments
import java.time.Instant
import java.util.UUID

/**
 * The demo signers (test plan E06 T2 `DemoSigningSeederIT`, acceptance "Demo signers"): seeded twice, each of the chairs,
 * vice-chair and secretary of BRC and MCC has one ACTIVE credential and the tenant two TEST anchors; nobody else has one;
 * a gap (a retired credential) is filled by one new test PKI run that retires the earlier anchors; with signing off the
 * start-up runner seeds nothing.
 */
class DemoSigningSeederIT : com.memo.testsupport.IntegrationTest() {
    @Autowired lateinit var tenantSeeder: DemoTenantSeeder

    @Autowired lateinit var seeder: DemoSigningSeeder

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var credentials: CredentialStore

    @Autowired lateinit var anchors: TrustAnchors

    private fun signers(): List<UUID> =
        transactions.readInTenant(DemoTenant.ID) { DemoSigningSeeder.SIGNERS.map { accounts.findByEmail(it)!!.id.value } }

    private fun activeCredentials(user: UUID): Long =
        AppRoleJdbc.inTransaction(DemoTenant.ID) { c ->
            c.long("select count(*) from signature_credential where user_id = ? and state = 'ACTIVE'", user)
        }

    private fun assertSeeded() {
        val users = signers()
        users.forEach { assertThat(activeCredentials(it)).describedAs("ACTIVE credentials of $it").isEqualTo(1) }
        transactions.readInTenant(DemoTenant.ID) {
            val active = anchors.active()
            assertThat(active).hasSize(2)
            assertThat(active.map { it.kind }).containsOnly(AnchorKind.TEST)
            assertThat(active.map { it.root }).containsExactlyInAnyOrder(true, false)
            val activeIds = active.map { it.id }.toSet()
            users.forEach { user ->
                val credential = checkNotNull(credentials.active(user))
                assertThat(credential.anchorId).isIn(activeIds)
                assertThat(credential.chain.last()).isEqualTo(active.single { it.root }.certificate)
            }
        }
    }

    @Test
    fun `seeded twice, every demo signer has one ACTIVE credential and the tenant two TEST anchors, and a gap is filled by a new run`() {
        tenantSeeder.seed()
        seeder.seed()
        assertThat(seeder.seed()).isZero()
        assertSeeded()
        // The secretary signs for both committees with one certificate; the Head of Finance (an MCC member) has none.
        val finance = transactions.readInTenant(DemoTenant.ID) { accounts.findByEmail(DemoForumSeeder.HEAD_FINANCE)!!.id.value }
        assertThat(activeCredentials(finance)).isZero()
        val email =
            transactions.readInTenant(DemoTenant.ID) {
                credentials.active(signers().last())!!.email
            }
        assertThat(email).isEqualTo(DemoForumSeeder.SECRETARY)

        // A gap: the director's credential retired. One new run issues all four again under a new root.
        val director = signers()[1]
        val before = transactions.readInTenant(DemoTenant.ID) { anchors.active().map { it.id } }
        transactions.inTenant(DemoTenant.ID) { credentials.retire(credentials.active(director)!!, Instant.now()) }
        assertThat(seeder.seed()).isEqualTo(DemoSigningSeeder.SIGNERS.size)
        assertThat(seeder.seed()).isZero()
        assertSeeded()
        transactions.readInTenant(DemoTenant.ID) {
            assertThat(anchors.active().map { it.id }).doesNotContainAnyElementsOf(before)
            // The earlier anchors are kept, retired: signatures made under them still validate.
            assertThat(anchors.all().map { it.id }).containsAll(before)
        }
    }

    @Test
    fun `with signing off the start-up runner seeds nothing`() {
        val mocked = mockk<DemoSigningSeeder>()
        DemoSigningSeedOnStartup(mocked, NoCredentials as SignerCredentials).run(DefaultApplicationArguments())
        verify(exactly = 0) { mocked.seed() }
    }
}
