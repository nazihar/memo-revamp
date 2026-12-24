package com.memo.identity.admin

import com.memo.identity.EmailChanges
import com.memo.identity.UserAccounts
import com.memo.identity.UserId
import com.memo.identity.mfa.MfaService
import org.springframework.stereotype.Component

/** One account as user administration shows it. Inside a tenant transaction. */
@Component
class AdminUserViews(
    private val accounts: UserAccounts,
    private val mfa: MfaService,
    private val emailChanges: EmailChanges,
) {
    fun of(id: UserId): AdminUserResponse? =
        accounts.find(id)?.let { account ->
            AdminUserResponse(
                account.id.value,
                account.email,
                account.displayName,
                account.status,
                accounts.isTenantAdmin(account.id),
                mfa.isEnrolled(account.id),
                account.lastLoginAt,
                emailChanges.pending(account.id),
                account.version,
            )
        }
}
