package com.memo.identity

import com.memo.audit.AuditLog
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantDsl
import com.memo.identity.tokens.ActionTokens
import com.memo.identity.tokens.TokenPurpose
import com.memo.jooq.tables.references.IDENTITY_EMAIL_CHANGE
import com.memo.jooq.tables.references.IDENTITY_USER
import com.memo.notification.Mail
import com.memo.notification.MailTemplate
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneOffset

/** What the owner of a new address sees before confirming it. */
data class EmailChangeDetails(
    val organisation: String,
    val displayName: String,
    val maskedEmail: String,
)

/**
 * A new email address for a person who already signs in (feature update 23): it waits until its owner uses the link sent
 * to it. Until then the old address signs in, and it is told about the change when it is asked for and when it happens.
 * Every method runs inside a tenant transaction.
 */
@Service
class EmailChanges(
    private val tenantDsl: TenantDsl,
    private val accounts: UserAccounts,
    private val tokens: ActionTokens,
    private val mail: Mail,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    /** The address waiting for confirmation; null when there is none or its link has expired. */
    fun pending(id: UserId): String? =
        tenantDsl
            .current()
            .select(IDENTITY_EMAIL_CHANGE.EMAIL)
            .from(IDENTITY_EMAIL_CHANGE)
            .where(IDENTITY_EMAIL_CHANGE.USER_ID.eq(id.value))
            .and(IDENTITY_EMAIL_CHANGE.EXPIRES_AT.gt(now()))
            .fetchOne(IDENTITY_EMAIL_CHANGE.EMAIL)

    /** Sends the confirming link to [email] (normalised) and tells the current address; replaces an earlier request. */
    internal fun request(
        account: UserAccount,
        email: String,
    ) {
        forget(account.id)
        val now = now()
        tenantDsl
            .current()
            .insertInto(IDENTITY_EMAIL_CHANGE)
            .set(IDENTITY_EMAIL_CHANGE.USER_ID, account.id.value)
            .set(IDENTITY_EMAIL_CHANGE.TENANT_ID, tenantDsl.tenant().value)
            .set(IDENTITY_EMAIL_CHANGE.EMAIL, email)
            .set(IDENTITY_EMAIL_CHANGE.REQUESTED_AT, now)
            .set(IDENTITY_EMAIL_CHANGE.EXPIRES_AT, now.plus(TokenPurpose.EMAIL_CHANGE.lifetime))
            .execute()
        audit.record(
            "identity.user.email_change_requested",
            OBJECT_TYPE,
            account.id.toString(),
            mapOf("email" to account.email),
            mapOf("email" to email),
        )
        val token = tokens.issue(account.id, TokenPurpose.EMAIL_CHANGE)
        val tenant = requireNotNull(registry.current()) { "no tenant" }
        val link = "${tenancy.publicUrl(tenant.slug)}/confirm-email#$token"
        mail.enqueue(
            MailTemplate.EMAIL_CHANGE_CONFIRM,
            email,
            mapOf("name" to account.displayName, "organisation" to tenant.name, "link" to link),
            account.locale,
        )
        tellOldAddress(MailTemplate.EMAIL_CHANGE_REQUESTED, account, email)
    }

    /** Withdraws a waiting change: its link stops working. False when nothing waits. */
    fun cancel(id: UserId): Boolean {
        val email = pending(id)
        forget(id)
        if (email != null) {
            audit.record("identity.user.email_change_cancelled", OBJECT_TYPE, id.toString(), mapOf("email" to email), null)
        }
        return email != null
    }

    fun details(token: String): EmailChangeDetails? {
        val account = tokens.peek(token, TokenPurpose.EMAIL_CHANGE)?.let { accounts.find(it) }
        return account?.let { a ->
            pending(a.id)?.let { EmailChangeDetails(registry.current()?.name.orEmpty(), a.displayName, Invitations.mask(it)) }
        }
    }

    /**
     * Makes the waiting address the one that signs in. Null when the link is unknown, used, expired or withdrawn, or the
     * address has meanwhile become another account's. Open password reset links, sent to the old address, stop working.
     */
    fun confirm(token: String): UserAccount? {
        val before = tokens.peek(token, TokenPurpose.EMAIL_CHANGE)?.let { accounts.find(it) }
        val email = before?.let { pending(it.id) }
        val free = before != null && email != null && accounts.findByEmail(email) == null
        if (!free || tokens.consume(token, TokenPurpose.EMAIL_CHANGE) == null) return null
        tenantDsl
            .current()
            .update(IDENTITY_USER)
            .set(IDENTITY_USER.EMAIL, email)
            .set(IDENTITY_USER.VERSION, IDENTITY_USER.VERSION.plus(1))
            .set(IDENTITY_USER.UPDATED_AT, now())
            .where(IDENTITY_USER.ID.eq(before.id.value))
            .execute()
        forget(before.id)
        tokens.retire(before.id, TokenPurpose.PASSWORD_RESET)
        ActorContext.call(ActorScope(Actor.User(before.id.value), ActorContext.currentOrNull()?.client)) {
            audit.record(
                "identity.user.email_changed",
                OBJECT_TYPE,
                before.id.toString(),
                mapOf("email" to before.email),
                mapOf("email" to email),
            )
        }
        tellOldAddress(MailTemplate.EMAIL_CHANGED, before, email)
        return accounts.find(before.id)
    }

    /** A person who leaves cannot confirm an address any more. */
    @EventListener
    fun onUserDeactivated(event: UserDeactivated) = forget(UserId(event.userId))

    private fun forget(id: UserId) {
        tenantDsl
            .current()
            .deleteFrom(IDENTITY_EMAIL_CHANGE)
            .where(IDENTITY_EMAIL_CHANGE.USER_ID.eq(id.value))
            .execute()
        tokens.retire(id, TokenPurpose.EMAIL_CHANGE)
    }

    /** The new address is masked: the old mailbox may no longer be the person's own. */
    private fun tellOldAddress(
        template: MailTemplate,
        account: UserAccount,
        newEmail: String,
    ) {
        val params =
            mapOf(
                "name" to account.displayName,
                "organisation" to registry.current()?.name.orEmpty(),
                "email" to Invitations.mask(newEmail),
            )
        mail.enqueue(template, account.email, params, account.locale)
    }

    private fun now() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    private companion object {
        const val OBJECT_TYPE = "identity.user"
    }
}
