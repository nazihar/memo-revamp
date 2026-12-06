package com.memo.platform

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccounts
import com.memo.identity.UserStatus
import com.memo.tenancy.TenantLifecycle
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.aPassword
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/** What counts as an administrator (ADR-0031 amendment, E08 T2): ACTIVE or LOCKED; INVITED and DEACTIVATED do not. */
class TenantProvisioningIT : IntegrationTest() {
    @Autowired lateinit var provisioning: TenantProvisioning

    @Autowired lateinit var lifecycle: TenantLifecycle

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    private fun newTenant(): TenantId =
        ActorContext.asSystem("test") { lifecycle.create("prov-${UUID.randomUUID().toString().take(8)}", "Provisioned") }.id

    private fun invite(
        tenant: TenantId,
        email: String,
    ) = ActorContext.asSystem("test") { provisioning.inviteFirstAdmin(tenant, email, "First Admin") }

    @Test
    fun `presence follows the administrator's status`() {
        val tenant = newTenant()
        assertThat(provisioning.hasAdmin(tenant)).describedAs("no account").isFalse()
        val email = "admin-${UUID.randomUUID().toString().take(8)}@prov.example"
        invite(tenant, email)
        assertThat(provisioning.hasAdmin(tenant)).describedAs("INVITED").isFalse()
        val admin = transactions.inTenant(tenant) { accounts.setPassword(requireNotNull(accounts.findByEmail(email)).id, aPassword()) }

        val seen =
            listOf(UserStatus.ACTIVE, UserStatus.LOCKED, UserStatus.DEACTIVATED).associateWith { status ->
                setStatus(tenant, admin.id.value, status)
                provisioning.adminPresence(listOf(tenant)).getValue(tenant)
            }

        assertThat(seen).isEqualTo(mapOf(UserStatus.ACTIVE to true, UserStatus.LOCKED to true, UserStatus.DEACTIVATED to false))
    }

    @Test
    fun `the guard refuses while the administrator is active or locked, and lets a deactivated one be replaced`() {
        val tenant = newTenant()
        val email = "admin-${UUID.randomUUID().toString().take(8)}@prov.example"
        invite(tenant, email)
        val admin = transactions.inTenant(tenant) { accounts.setPassword(requireNotNull(accounts.findByEmail(email)).id, aPassword()) }

        listOf(UserStatus.ACTIVE, UserStatus.LOCKED).forEach { status ->
            setStatus(tenant, admin.id.value, status)
            assertThatThrownBy { invite(tenant, "other-$status@prov.example") }
                .describedAs(status.name)
                .isInstanceOf(TenantHasAdminException::class.java)
        }
        setStatus(tenant, admin.id.value, UserStatus.DEACTIVATED)
        val replacement = "replacement-${UUID.randomUUID().toString().take(8)}@prov.example"

        invite(tenant, replacement)

        assertThat(transactions.inTenant(tenant) { accounts.findByEmail(replacement)?.status }).isEqualTo(UserStatus.INVITED)
        assertThat(Audit.entries(tenant).map { it.action }).contains("identity.user.invited")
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
}
