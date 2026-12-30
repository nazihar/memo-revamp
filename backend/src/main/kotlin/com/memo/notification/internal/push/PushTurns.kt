package com.memo.notification.internal.push

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.NotificationPushTargetRecord
import com.memo.jooq.tables.references.NOTIFICATION_PUSH_TARGET
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** Which job speaks to a phone when several ask at once, and what is left of its address. Inside a tenant transaction. */
@Component
internal class PushTurns(
    private val tenantDsl: TenantDsl,
    private val clock: Clock,
) {
    private val t = NOTIFICATION_PUSH_TARGET

    fun find(device: UUID): NotificationPushTargetRecord? = tenantDsl.current().fetchOne(t, t.DEVICE_ID.eq(device))

    /** Deletes the address a message was sent to, unless the phone registered a new one meanwhile. */
    fun delete(target: NotificationPushTargetRecord) {
        tenantDsl
            .current()
            .deleteFrom(t)
            .where(t.DEVICE_ID.eq(target.deviceId))
            .and(t.ADDRESS.eq(target.address))
            .execute()
    }

    /**
     * Takes the turn to tell [device] that [count] items wait. False when it was told since [askedAt] of as many: then
     * another ask of the same moment spoke for this one. A longer transaction may add an item later, so the count decides too.
     */
    fun claim(
        device: UUID,
        askedAt: Instant,
        count: Int,
    ): Boolean =
        tenantDsl
            .current()
            .update(t)
            .set(t.NEWS_AT, now())
            .set(t.NEWS_COUNT, count)
            .where(t.DEVICE_ID.eq(device))
            .and(t.ENDED_AT.isNull)
            .and(DSL.or(t.NEWS_AT.isNull, t.NEWS_AT.lt(askedAt.atOffset(ZoneOffset.UTC)), t.NEWS_COUNT.lt(count)))
            .execute() == 1

    /** The message did not go: the next attempt may take the turn again. */
    fun unclaim(device: UUID) {
        tenantDsl
            .current()
            .update(t)
            .setNull(t.NEWS_AT)
            .setNull(t.NEWS_COUNT)
            .where(t.DEVICE_ID.eq(device))
            .execute()
    }

    private fun now() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)
}
