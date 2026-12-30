package com.memo.identity.app

import com.memo.audit.AuditLog
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.SessionEnded
import com.memo.jooq.tables.references.IDENTITY_APP_CHALLENGE
import com.memo.jooq.tables.references.IDENTITY_APP_CODE
import com.memo.jooq.tables.references.IDENTITY_APP_DEVICE
import com.memo.jooq.tables.references.IDENTITY_APP_TOKEN
import com.memo.notification.PushTargets
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import java.time.Clock
import java.util.UUID

/** Why a device's sign-in ended; stored and audited. */
enum class AppEnding { REMOVED, SIGNED_OUT, REMOVED_BY_ADMIN, SIGNED_OUT_EVERYWHERE, SUSPENDED, TOKEN_REUSED, SECOND_FACTOR_NEEDED }

/**
 * Ends connected devices (ADR-0089). A device's tokens and challenges go in the same transaction, so it is refused at its
 * next request; its live stream closes ([SessionEnded]), and a push message tells it to ask its server (ADR-0093).
 * Everything but [endAll] runs inside a tenant transaction.
 */
@Component
class AppDeviceEndings(
    private val tenantDsl: TenantDsl,
    private val transactions: TenantTransactions,
    private val devices: AppDevices,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
    private val push: PushTargets,
    private val clock: Clock,
) {
    /** Ends one connected device of [user]; false when they have none with this [id]. */
    fun end(
        user: UUID,
        id: UUID,
        why: AppEnding,
    ): Boolean = devices.find(id)?.takeIf { it.userId == user }?.let { end(it, why) } ?: false

    /** Ends every device of [user], and connections allowed in the browser but not finished on a phone. */
    fun endAll(
        tenant: TenantId,
        user: UUID,
        why: AppEnding,
    ) = transactions.inTenant(tenant) {
        val c = IDENTITY_APP_CODE
        tenantDsl
            .current()
            .deleteFrom(c)
            .where(c.USER_ID.eq(user))
            .and(c.DEVICE_ID.isNull)
            .execute()
        devices.of(user).forEach { end(it, why) }
    }

    /** Ends every device of the current tenant (it was suspended). */
    fun endTenant() {
        tenantDsl.current().deleteFrom(IDENTITY_APP_CODE).execute()
        devices.all().forEach { end(it, AppEnding.SUSPENDED) }
    }

    private fun end(
        device: AppDevice,
        why: AppEnding,
    ): Boolean {
        val d = IDENTITY_APP_DEVICE
        val dsl = tenantDsl.current()
        val ended =
            dsl
                .update(d)
                .set(d.ENDED_AT, AppDevices.utc(clock.instant()))
                .set(d.ENDED_REASON, why.name)
                .set(d.BIOMETRIC_KEY, null as ByteArray?)
                .where(d.ID.eq(device.id))
                .and(d.ENDED_AT.isNull)
                .execute() == 1
        if (!ended) return false
        dsl.deleteFrom(IDENTITY_APP_TOKEN).where(IDENTITY_APP_TOKEN.DEVICE_ID.eq(device.id)).execute()
        dsl.deleteFrom(IDENTITY_APP_CHALLENGE).where(IDENTITY_APP_CHALLENGE.DEVICE_ID.eq(device.id)).execute()
        push.ended(device.id)
        audit.record(
            "identity.app_device.ended",
            AppDevices.OBJECT,
            device.id.toString(),
            after = mapOf("userId" to device.userId.toString(), "reason" to why.name),
        )
        events.publishEvent(SessionEnded(tenantDsl.tenant().value, device.id))
        return true
    }
}
