package com.memo.identity.app

import com.memo.audit.AuditLog
import com.memo.common.tenant.TenantDsl
import com.memo.identity.session.SessionFactor
import com.memo.jooq.tables.records.IdentityAppDeviceRecord
import com.memo.jooq.tables.references.IDENTITY_APP_DEVICE
import org.jooq.JSONB
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

enum class AppPlatform { IOS, ANDROID }

/** A connected phone or tablet (ADR-0089). */
data class AppDevice(
    val id: UUID,
    val userId: UUID,
    val name: String,
    val platform: AppPlatform,
    val keyThumbprint: String,
    /** The biometric key as SubjectPublicKeyInfo (ADR-0090); null when off. */
    val biometricKey: ByteArray?,
    val factors: List<SessionFactor>,
    val mfaRequired: Boolean,
    val connectedAt: Instant,
    val lastUsedAt: Instant,
)

/**
 * The connected devices of the tenant; [AppDeviceEndings] ends them. Runs inside a tenant transaction.
 */
@Component
class AppDevices(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    fun insert(device: AppDevice) {
        val d = IDENTITY_APP_DEVICE
        tenantDsl
            .current()
            .insertInto(d)
            .set(d.ID, device.id)
            .set(d.TENANT_ID, tenantDsl.tenant().value)
            .set(d.USER_ID, device.userId)
            .set(d.NAME, device.name)
            .set(d.PLATFORM, device.platform.name)
            .set(d.KEY_THUMBPRINT, device.keyThumbprint)
            .set(d.FACTORS, factors(device.factors))
            .set(d.MFA_REQUIRED, device.mfaRequired)
            .set(d.CONNECTED_AT, utc(device.connectedAt))
            .set(d.LAST_USED_AT, utc(device.lastUsedAt))
            .execute()
    }

    /** The device while it is connected; null once ended. With [lock] it cannot end until the transaction is over. */
    fun find(
        id: UUID,
        lock: Boolean = false,
    ): AppDevice? {
        val query =
            tenantDsl
                .current()
                .selectFrom(IDENTITY_APP_DEVICE)
                .where(IDENTITY_APP_DEVICE.ID.eq(id))
                .and(IDENTITY_APP_DEVICE.ENDED_AT.isNull)
        return (if (lock) query.forUpdate() else query).fetchOne()?.let(::device)
    }

    /** The person's connected devices, the last used first. */
    fun of(user: UUID): List<AppDevice> =
        tenantDsl
            .current()
            .selectFrom(IDENTITY_APP_DEVICE)
            .where(IDENTITY_APP_DEVICE.USER_ID.eq(user))
            .and(IDENTITY_APP_DEVICE.ENDED_AT.isNull)
            .orderBy(IDENTITY_APP_DEVICE.LAST_USED_AT.desc(), IDENTITY_APP_DEVICE.ID)
            .fetch(::device)

    fun used(id: UUID) {
        val d = IDENTITY_APP_DEVICE
        tenantDsl
            .current()
            .update(d)
            .set(d.LAST_USED_AT, now())
            .where(d.ID.eq(id))
            .execute()
    }

    /** Records a factor proven again on this device. */
    fun proven(
        id: UUID,
        factor: SessionFactor,
    ) {
        val d = IDENTITY_APP_DEVICE
        val row =
            tenantDsl
                .current()
                .selectFrom(d)
                .where(d.ID.eq(id))
                .forUpdate()
                .fetchOne() ?: return
        val updated = device(row).factors.filterNot { it.type == factor.type } + factor
        tenantDsl
            .current()
            .update(d)
            .set(d.FACTORS, factors(updated))
            .where(d.ID.eq(id))
            .execute()
    }

    fun setBiometricKey(
        id: UUID,
        key: ByteArray?,
    ) {
        val d = IDENTITY_APP_DEVICE
        tenantDsl
            .current()
            .update(d)
            .set(d.BIOMETRIC_KEY, key)
            .where(d.ID.eq(id))
            .execute()
        audit.record(if (key == null) "identity.app_device.biometric_off" else "identity.app_device.biometric_on", OBJECT, id.toString())
    }

    /** Every connected device of the current tenant. */
    fun all(): List<AppDevice> =
        tenantDsl
            .current()
            .selectFrom(IDENTITY_APP_DEVICE)
            .where(IDENTITY_APP_DEVICE.ENDED_AT.isNull)
            .fetch(::device)

    private fun device(row: IdentityAppDeviceRecord) =
        AppDevice(
            id = row.id,
            userId = row.userId,
            name = row.name,
            platform = AppPlatform.valueOf(row.platform),
            keyThumbprint = row.keyThumbprint,
            biometricKey = row.biometricKey,
            factors = factors(row.factors),
            mfaRequired = row.mfaRequired,
            connectedAt = row.connectedAt.toInstant(),
            lastUsedAt = row.lastUsedAt.toInstant(),
        )

    internal fun factors(factors: List<SessionFactor>): JSONB = JSONB.valueOf(json.writeValueAsString(factors))

    internal fun factors(stored: JSONB): List<SessionFactor> = json.readValue(stored.data(), Array<SessionFactor>::class.java).toList()

    private fun now() = utc(clock.instant())

    companion object {
        const val OBJECT = "identity.app_device"

        internal fun utc(at: Instant): OffsetDateTime = at.atOffset(ZoneOffset.UTC)
    }
}
