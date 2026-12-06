package com.memo.platform

import com.memo.common.authz.AccessAdministration
import com.memo.common.authz.BuiltInRole
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.Invitations
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.identity.UserId
import com.memo.identity.UserLifecycle
import com.memo.identity.UserStatus
import com.memo.identity.UserSummaries
import com.memo.identity.UserSummary
import com.memo.tenancy.TenantSettings
import org.springframework.stereotype.Service
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore

/** The tenant already has an administrator: the platform no longer invites anyone into it (ADR-0031). */
class TenantHasAdminException : RuntimeException("the tenant already has an administrator")

/**
 * The one place where platform code enters a tenant (ADR-0031, ArchUnit): the first administrator's invitation, the
 * defaults chosen at creation, and whether the tenant has an administrator. It returns nothing else from the tenant.
 *
 * An administrator is an account holding the tenant administrator role whose status is ACTIVE or LOCKED (ADR-0031
 * amendment, E08 T2): a lockout after wrong passwords is temporary, and the platform must not invite a second
 * administrator past it. One rule for the list, the single view and the invitation guard.
 */
@Service
class TenantProvisioning(
    private val transactions: TenantTransactions,
    private val settings: TenantSettings,
    private val accounts: UserAccounts,
    private val invitations: Invitations,
    private val access: AccessAdministration,
    private val users: UserSummaries,
    private val lifecycle: UserLifecycle,
) {
    /** Default language and time zone, set once when the tenant is created. */
    fun defaults(
        tenant: TenantId,
        locale: String,
        timeZone: String,
    ) = transactions.inTenant(tenant) {
        settings.put(LOCALE_SETTING, locale)
        settings.put(TIME_ZONE_SETTING, timeZone)
    }

    /**
     * Invites [email] as tenant admin, or re-sends the invitation if that account has not accepted yet. One invitation
     * at a time: every other pending holder of the role is withdrawn first, in the same transaction, so only one
     * privileged link is live (E08 T2, decision 3). Audited in the tenant's chain with the operator as actor.
     */
    fun inviteFirstAdmin(
        tenant: TenantId,
        email: String,
        displayName: String,
    ) = transactions.inTenant(tenant) {
        // The role row stays locked until commit, so two invitations cannot both pass the check.
        val holders = users.of(access.otherTenantAdminsLocked(except = NOBODY)).values
        if (administrators(holders)) throw TenantHasAdminException()
        val address = UserAccounts.normaliseEmail(email)
        holders
            .filter { it.status == UserStatus.INVITED && it.email != address }
            .forEach { lifecycle.withdrawInvitation(UserId(it.id), REPLACED) }
        invite(accounts.findByEmail(email), email, displayName)
    }

    /**
     * Whether each tenant has an administrator: one read-only, non-locking tenant transaction each, one Boolean back. Up to
     * [PARALLEL_CHECKS] run at once, each on its own virtual thread and connection, so a page of 50 is not 50 round trips
     * end to end; the tenant context is set by each transaction itself.
     */
    fun adminPresence(tenants: Collection<TenantId>): Map<TenantId, Boolean> {
        val distinct = tenants.distinct()
        if (distinct.size <= 1) return distinct.associateWith(::presence)
        val permits = Semaphore(PARALLEL_CHECKS)
        return Executors.newVirtualThreadPerTaskExecutor().use { pool ->
            distinct
                .associateWith { tenant ->
                    pool.submit<Boolean> {
                        permits.acquire()
                        try {
                            presence(tenant)
                        } finally {
                            permits.release()
                        }
                    }
                }.mapValues { it.value.get() }
        }
    }

    /** Whether the tenant has an administrator: metadata only, for the console. */
    fun hasAdmin(tenant: TenantId): Boolean = presence(tenant)

    private fun presence(tenant: TenantId): Boolean =
        transactions.readInTenant(tenant) { administrators(users.of(access.tenantAdminHolders()).values) }

    private fun invite(
        existing: UserAccount?,
        email: String,
        displayName: String,
    ) {
        when {
            existing == null -> {
                invitations.invite(email, displayName, tenantAdmin = true, inviterName = INVITER)
            }

            existing.status == UserStatus.INVITED -> {
                access.grantBuiltIn(existing.id.value, BuiltInRole.TENANT_ADMIN)
                invitations.resend(existing.id, INVITER)
            }

            // An invitation withdrawn earlier (never accepted): invited again.
            existing.status == UserStatus.DEACTIVATED && !existing.hasPassword -> {
                lifecycle.reactivate(existing.id, existing.version)
                access.grantBuiltIn(existing.id.value, BuiltInRole.TENANT_ADMIN)
                invitations.resend(existing.id, INVITER)
            }

            else -> {
                throw TenantHasAdminException()
            }
        }
    }

    private fun administrators(holders: Collection<UserSummary>): Boolean = holders.any { it.status in COUNTED }

    companion object {
        const val LOCALE_SETTING = "locale.default"
        const val TIME_ZONE_SETTING = "default.timezone"

        /** The reason on the tenant's `identity.user.deactivated` entry when a new invitation replaces a pending one. */
        const val REPLACED = "FIRST_ADMIN_REPLACED"
        private const val INVITER = "memo platform"
        private val NOBODY = UUID(0, 0)
        private val COUNTED = setOf(UserStatus.ACTIVE, UserStatus.LOCKED)

        /** Presence checks at once per request: a few of the pool's connections, never most of them. */
        private const val PARALLEL_CHECKS = 4
    }
}
