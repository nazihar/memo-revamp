package com.memo.identity.app

import com.memo.audit.AuditLog
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.identity.UserAccounts
import com.memo.identity.UserId
import com.memo.identity.app.AppDevices.Companion.utc
import com.memo.identity.auth.AuthSettings
import com.memo.identity.recipient
import com.memo.identity.session.Factor
import com.memo.identity.session.SessionPrincipal
import com.memo.jooq.tables.records.IdentityAppCodeRecord
import com.memo.jooq.tables.references.IDENTITY_APP_CODE
import com.memo.notification.NotificationKind
import com.memo.notification.Notifications
import com.memo.tenancy.TenantRegistry
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

/** What a phone asked for on the connect page, checked by the caller. */
data class AppConnectionRequest(
    val codeChallenge: String,
    val keyThumbprint: String,
    val name: String,
    val platform: AppPlatform,
)

/** The tokens of one answer, as the phone gets them. */
data class IssuedTokens(
    val access: String,
    val accessExpiresAt: Instant,
    val refresh: String,
    val refreshExpiresAt: Instant,
)

/**
 * Connecting and renewing a phone's sign-in (ADR-0089). [AppAuthorizations] speaks OAuth; the rules are here. Inside a
 * tenant transaction, except where a method says otherwise.
 */
@Service
class AppConnections(
    private val tenantDsl: TenantDsl,
    private val devices: AppDevices,
    private val endings: AppDeviceEndings,
    private val tokens: AppTokens,
    private val accounts: UserAccounts,
    private val settings: AuthSettings,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val audit: AuditLog,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    /** The person allowed the connection: a code for the phone. What they proved in the browser goes with it. */
    fun allow(
        principal: SessionPrincipal,
        request: AppConnectionRequest,
    ): String {
        val c = IDENTITY_APP_CODE
        val now = clock.instant()
        val code = AppSecrets.next()
        val dsl = tenantDsl.current()
        dsl
            .deleteFrom(c)
            .where(c.USER_ID.eq(principal.userId))
            .and(c.EXPIRES_AT.lt(utc(now.minus(AppProperties.REFRESH_LIFETIME))))
            .execute()
        dsl
            .insertInto(c)
            .set(c.ID, ids.next())
            .set(c.TENANT_ID, tenantDsl.tenant().value)
            .set(c.USER_ID, principal.userId)
            .set(c.CODE_HASH, AppSecrets.hash(code))
            .set(c.CODE_CHALLENGE, request.codeChallenge)
            .set(c.KEY_THUMBPRINT, request.keyThumbprint)
            .set(c.NAME, request.name)
            .set(c.PLATFORM, request.platform.name)
            .set(c.FACTORS, devices.factors(principal.factors))
            .set(c.MFA_REQUIRED, principal.mfaRequired)
            .set(c.CREATED_AT, utc(now))
            .set(c.EXPIRES_AT, utc(now.plus(AppProperties.CODE_LIFETIME)))
            .execute()
        audit.record(
            "identity.app_device.allowed",
            "identity.user",
            principal.userId.toString(),
            after = mapOf("name" to request.name, "platform" to request.platform.name),
        )
        return code
    }

    /** The pending connection behind [code]. A code that was used already ends the device it became (RFC 9700 §2.1.1). */
    fun pending(code: String): IdentityAppCodeRecord? {
        val c = IDENTITY_APP_CODE
        val row =
            tenantDsl
                .current()
                .selectFrom(c)
                .where(c.CODE_HASH.eq(AppSecrets.hash(code)))
                .fetchOne()
        val device = row?.deviceId
        if (device != null) asUser(row.userId) { endings.end(row.userId, device, AppEnding.TOKEN_REUSED) }
        return row?.takeIf { it.deviceId == null && it.expiresAt.toInstant() > clock.instant() }
    }

    /** Turns the pending connection [id] into a device with its first tokens; false when it was used meanwhile. */
    fun connect(
        id: UUID,
        issued: IssuedTokens,
    ): Boolean {
        val c = IDENTITY_APP_CODE
        val code =
            tenantDsl
                .current()
                .selectFrom(c)
                .where(c.ID.eq(id))
                .and(c.DEVICE_ID.isNull)
                .forUpdate()
                .fetchOne()
        val account = code?.let { accounts.find(UserId(it.userId)) }?.takeIf { it.status.canSignIn } ?: return false
        val now = clock.instant()
        val device =
            AppDevice(
                id = ids.next(),
                userId = code.userId,
                name = code.name,
                platform = AppPlatform.valueOf(code.platform),
                keyThumbprint = code.keyThumbprint,
                biometricKey = null,
                factors = devices.factors(code.factors),
                mfaRequired = code.mfaRequired,
                connectedAt = now,
                lastUsedAt = now,
            )
        devices.insert(device)
        tenantDsl
            .current()
            .update(c)
            .set(c.DEVICE_ID, device.id)
            .where(c.ID.eq(id))
            .execute()
        add(device, issued)
        asUser(device.userId) {
            audit.record(
                "identity.app_device.connected",
                AppDevices.OBJECT,
                device.id.toString(),
                after = mapOf("userId" to device.userId.toString(), "name" to device.name, "platform" to device.platform.name),
            )
            notifications.notify(
                account.recipient(),
                NotificationKind.SIGN_IN_ALERT,
                mapOf(
                    "organisation" to registry.current()?.name.orEmpty(),
                    "device" to device.name,
                    "time" to TIME.format(now),
                ),
            )
        }
        return true
    }

    /**
     * The device that may renew with [refresh]; null when it may not. A used token is accepted again for
     * [AppProperties.RETRY_WINDOW] (the answer was lost); later it ends the device. So does an account that now needs a
     * second factor this sign-in never had.
     */
    fun renewable(refresh: String): AppDevice? {
        val token = tokens.find(refresh, AppTokenKind.REFRESH)
        val device = token?.let { devices.find(it.deviceId) }
        val account = device?.let { accounts.find(UserId(it.userId)) } ?: return null
        val used = token.usedAt
        val why =
            when {
                used != null && used.plus(AppProperties.RETRY_WINDOW) < clock.instant() -> AppEnding.TOKEN_REUSED
                settings.mfaRequired(account) && device.factors.none { it.type == Factor.TOTP } -> AppEnding.SECOND_FACTOR_NEEDED
                else -> null
            }
        if (why != null) asUser(device.userId) { endings.end(device.userId, device.id, why) }
        return device.takeIf { why == null }
    }

    /** The next tokens of [id] in place of the ones before; false when the device ended meanwhile. */
    fun renew(
        id: UUID,
        issued: IssuedTokens,
    ): Boolean {
        val device = devices.find(id) ?: return false
        tokens.retire(id)
        add(device, issued)
        devices.used(id)
        return true
    }

    private fun add(
        device: AppDevice,
        issued: IssuedTokens,
    ) {
        val last = device.connectedAt.plus(AppProperties.SIGN_IN_LIFETIME)
        tokens.add(device.id, AppTokenKind.ACCESS, issued.access, minOf(issued.accessExpiresAt, last))
        tokens.add(device.id, AppTokenKind.REFRESH, issued.refresh, minOf(issued.refreshExpiresAt, last))
    }

    /** The token address has no signed-in user; what happens there is the device's owner's. */
    private fun <T> asUser(
        user: UUID,
        block: () -> T,
    ): T = ActorContext.call(ActorScope(Actor.User(user), ActorContext.currentOrNull()?.client), block)

    private companion object {
        val TIME: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.ENGLISH).withZone(ZoneOffset.UTC)
    }
}
