package com.memo.identity.app

import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantDsl
import com.memo.identity.UserStatus
import com.memo.identity.app.AppDevices.Companion.utc
import com.memo.jooq.tables.references.IDENTITY_APP_DEVICE
import com.memo.jooq.tables.references.IDENTITY_APP_TOKEN
import com.memo.jooq.tables.references.IDENTITY_USER
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.util.UUID

enum class AppTokenKind { ACCESS, REFRESH }

/** A stored token of a connected device whose account is not deactivated. */
data class AppToken(
    val id: UUID,
    val deviceId: UUID,
    val expiresAt: Instant,
    /** When a refresh token was first exchanged; null until then. */
    val usedAt: Instant?,
)

/** The tokens of connected devices, by their hash (ADR-0089). Inside a tenant transaction. */
@Component
class AppTokens(
    private val tenantDsl: TenantDsl,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    /** The unexpired token [secret] of [kind]; null when there is none. */
    fun find(
        secret: String,
        kind: AppTokenKind,
    ): AppToken? {
        val t = IDENTITY_APP_TOKEN
        val d = IDENTITY_APP_DEVICE
        return tenantDsl
            .current()
            .select(t.ID, t.DEVICE_ID, t.EXPIRES_AT, t.USED_AT)
            .from(t)
            .join(d)
            .on(d.TENANT_ID.eq(t.TENANT_ID).and(d.ID.eq(t.DEVICE_ID)))
            .join(IDENTITY_USER)
            .on(IDENTITY_USER.TENANT_ID.eq(d.TENANT_ID).and(IDENTITY_USER.ID.eq(d.USER_ID)))
            .where(t.TOKEN_HASH.eq(AppSecrets.hash(secret)))
            .and(t.KIND.eq(kind.name))
            .and(t.EXPIRES_AT.gt(utc(clock.instant())))
            .and(d.ENDED_AT.isNull)
            .and(IDENTITY_USER.STATUS.ne(UserStatus.DEACTIVATED.name))
            .fetchOne { AppToken(it.value1()!!, it.value2()!!, it.value3()!!.toInstant(), it.value4()?.toInstant()) }
    }

    fun add(
        device: UUID,
        kind: AppTokenKind,
        secret: String,
        expiresAt: Instant,
    ) {
        val t = IDENTITY_APP_TOKEN
        tenantDsl
            .current()
            .insertInto(t)
            .set(t.ID, ids.next())
            .set(t.TENANT_ID, tenantDsl.tenant().value)
            .set(t.DEVICE_ID, device)
            .set(t.KIND, kind.name)
            .set(t.TOKEN_HASH, AppSecrets.hash(secret))
            .set(t.ISSUED_AT, utc(clock.instant()))
            .set(t.EXPIRES_AT, utc(expiresAt))
            .execute()
    }

    /**
     * Marks every refresh token of [device] used, before a renewal adds the next one: also the one of an answer that never
     * arrived. Expired tokens go; a used one stays until it expires, so that it is noticed when it comes back.
     */
    fun retire(device: UUID) {
        val t = IDENTITY_APP_TOKEN
        val now = utc(clock.instant())
        tenantDsl
            .current()
            .deleteFrom(t)
            .where(t.DEVICE_ID.eq(device))
            .and(t.EXPIRES_AT.le(now))
            .execute()
        tenantDsl
            .current()
            .update(t)
            .set(t.USED_AT, now)
            .where(t.DEVICE_ID.eq(device))
            .and(t.KIND.eq(AppTokenKind.REFRESH.name))
            .and(t.USED_AT.isNull)
            .execute()
    }
}
