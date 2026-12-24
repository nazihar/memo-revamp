package com.memo.identity

import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.IDENTITY_NAME_HISTORY
import com.memo.jooq.tables.references.IDENTITY_USER
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneOffset

/**
 * Corrections of a person's name and email address by an administrator (feature update 23). The name changes at once and
 * the old one is kept for what was approved under it ([UserSummaries.namesAt]). The address of someone who has not
 * accepted their invitation changes at once too, with a new invitation; anyone else's waits for a confirmation
 * ([EmailChanges]). Every method runs inside a tenant transaction.
 */
@Service
class UserCorrections(
    private val tenantDsl: TenantDsl,
    private val ids: IdGenerator,
    private val accounts: UserAccounts,
    private val invitations: Invitations,
    private val emailChanges: EmailChanges,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    /** Null when there is no such person. [email] equal to the current one leaves the address as it is. */
    fun correct(
        id: UserId,
        expectedVersion: Long,
        displayName: String,
        email: String,
        adminName: String,
    ): UserAccount? {
        val name = displayName.trim()
        require(UserAccounts.validName(name)) { "invalid display name" }
        val before = atVersion(id, expectedVersion)
        val address = UserAccounts.normaliseEmail(email)
        return if (before == null ||
            (name == before.displayName && address == before.email)
        ) {
            before
        } else {
            apply(before, name, address, adminName)
        }
    }

    private fun apply(
        before: UserAccount,
        name: String,
        address: String,
        adminName: String,
    ): UserAccount {
        val id = before.id
        val moved = address != before.email
        if (moved) checkAddress(before, address)
        val invited = before.status == UserStatus.INVITED
        save(before, name, if (moved && invited) address else before.email)
        if (name != before.displayName) rename(before, name)
        val after = checkNotNull(accounts.find(id))
        if (moved && invited) {
            audit.record("identity.user.email_changed", OBJECT_TYPE, "$id", mapOf("email" to before.email), mapOf("email" to address))
            invitations.resend(id, adminName)
        } else if (moved) {
            emailChanges.request(after, address)
        }
        return after
    }

    /** Withdraws a new address that waits for its confirmation; null when there is no such person. */
    fun cancelEmailChange(
        id: UserId,
        expectedVersion: Long,
    ): UserAccount? {
        val before = atVersion(id, expectedVersion)
        if (before == null || !emailChanges.cancel(id)) return before
        save(before, before.displayName, before.email)
        return accounts.find(id)
    }

    private fun atVersion(
        id: UserId,
        expected: Long,
    ): UserAccount? =
        accounts.find(id)?.also {
            if (it.version != expected) throw ConcurrentModificationException("user $id", expected)
        }

    private fun checkAddress(
        account: UserAccount,
        address: String,
    ) {
        require(UserAccounts.validEmail(address)) { "invalid email" }
        if (account.status == UserStatus.DEACTIVATED) {
            throw LifecycleRefusedException("STATUS", "The address of a deactivated account cannot change.")
        }
        if (accounts.findByEmail(address) != null) throw DuplicateEmailException()
    }

    private fun save(
        before: UserAccount,
        name: String,
        email: String,
    ) {
        val updated =
            tenantDsl
                .current()
                .update(IDENTITY_USER)
                .set(IDENTITY_USER.DISPLAY_NAME, name)
                .set(IDENTITY_USER.EMAIL, email)
                .set(IDENTITY_USER.VERSION, IDENTITY_USER.VERSION.plus(1))
                .set(IDENTITY_USER.UPDATED_AT, now())
                .where(IDENTITY_USER.ID.eq(before.id.value))
                .and(IDENTITY_USER.VERSION.eq(before.version))
                .execute()
        if (updated == 0) throw ConcurrentModificationException("user ${before.id}", before.version)
    }

    private fun rename(
        before: UserAccount,
        name: String,
    ) {
        tenantDsl
            .current()
            .insertInto(IDENTITY_NAME_HISTORY)
            .set(IDENTITY_NAME_HISTORY.ID, ids.next())
            .set(IDENTITY_NAME_HISTORY.TENANT_ID, tenantDsl.tenant().value)
            .set(IDENTITY_NAME_HISTORY.USER_ID, before.id.value)
            .set(IDENTITY_NAME_HISTORY.DISPLAY_NAME, before.displayName)
            .set(IDENTITY_NAME_HISTORY.VALID_UNTIL, now())
            .execute()
        audit.record(
            "identity.user.renamed",
            OBJECT_TYPE,
            before.id.toString(),
            mapOf("displayName" to before.displayName),
            mapOf("displayName" to name),
        )
    }

    private fun now() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    private companion object {
        const val OBJECT_TYPE = "identity.user"
    }
}
