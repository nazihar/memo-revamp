package com.memo.notification.internal.push

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.common.id.IdGenerator
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.NOTIFICATION_PUSH_TARGET
import com.memo.notification.PushPlatform
import com.memo.notification.PushTargets
import com.memo.tenancy.TenantSettings
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** One message to one phone. [askedAt] is when something happened; a phone that ended gets CHECK, any other NEWS. */
data class PushSend(
    override val tenantId: UUID,
    val deviceId: UUID,
    val askedAt: Instant,
) : TenantScopedPayload

/**
 * Asks for messages in the caller's transaction (a rolled-back change tells nobody). Every ask is a job of its own: a shared
 * instance id would let two changes at once collide on the scheduler's key, and that would abort one of them. [PushDelivery]
 * folds the asks of a few seconds into one message.
 */
@Component
internal class PushQueue(
    private val tenantDsl: TenantDsl,
    private val ids: IdGenerator,
    private val clock: Clock,
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("pushSendTask") private val task: OneTimeTask<PushSend>,
    settings: PushSettings,
) {
    @Volatile internal var jobs: Boolean = settings.sending

    /** Tests put this far ahead, to read what was asked for and run it by hand. */
    @Volatile internal var hold: Duration = Duration.ZERO

    fun news(devices: Collection<UUID>) = ask(devices, GATHER)

    fun check(device: UUID) = ask(listOf(device), Duration.ZERO)

    private fun ask(
        devices: Collection<UUID>,
        after: Duration,
    ) {
        if (!jobs || devices.isEmpty()) return
        val now = clock.instant()
        val tenant = tenantDsl.tenant().value
        scheduler.ifAvailable?.scheduleBatch(
            devices.map { task.instance("$it:${ids.next()}", PushSend(tenant, it, now)) },
            now.plus(after).plus(hold),
        )
    }

    private companion object {
        val GATHER: Duration = Duration.ofSeconds(10)
    }
}

/** The addresses of the tenant's phones (`notification_push_target`). Inside a tenant transaction. */
@Component
internal class PushStore(
    private val tenantDsl: TenantDsl,
    private val clients: PushClients,
    private val settings: TenantSettings,
    private val queue: PushQueue,
    private val turns: PushTurns,
    private val clock: Clock,
) : PushTargets {
    private val t = NOTIFICATION_PUSH_TARGET

    override fun available(platform: PushPlatform): Boolean = clients.of(platform) != null && allowed()

    fun allowed(): Boolean = settings.get(PushTargets.SETTING)?.value != PushTargets.OFF

    override fun register(
        device: UUID,
        user: UUID,
        platform: PushPlatform,
        address: String,
    ) {
        require(PushTargets.validAddress(address)) { "not a push address" }
        val dsl = tenantDsl.current()
        dsl
            .deleteFrom(t)
            .where(t.ADDRESS.eq(address))
            .and(t.DEVICE_ID.ne(device))
            .execute()
        dsl
            .insertInto(t)
            .set(t.DEVICE_ID, device)
            .set(t.TENANT_ID, tenantDsl.tenant().value)
            .set(t.USER_ID, user)
            .set(t.PLATFORM, platform.name)
            .set(t.ADDRESS, address)
            .set(t.REGISTERED_AT, now())
            .onConflict(t.DEVICE_ID)
            .doUpdate()
            .set(t.ADDRESS, address)
            .set(t.REGISTERED_AT, now())
            .execute()
    }

    override fun forget(device: UUID) {
        tenantDsl
            .current()
            .deleteFrom(t)
            .where(t.DEVICE_ID.eq(device))
            .execute()
    }

    override fun ended(device: UUID) {
        val target = turns.find(device) ?: return
        if (clients.of(PushPlatform.valueOf(target.platform)) == null) return forget(device)
        tenantDsl
            .current()
            .update(t)
            .set(t.ENDED_AT, now())
            .where(t.DEVICE_ID.eq(device))
            .execute()
        queue.check(device)
    }

    /** Whether [user] has a phone that can be told of news. */
    fun reaches(user: UUID): Boolean = phones(setOf(user)).isNotEmpty()

    /** Asks for NEWS to every phone of [users]; the caller has checked what each of them chose. */
    fun news(users: Set<UUID>) = queue.news(phones(users))

    private fun phones(users: Set<UUID>): List<UUID> {
        // Without a key nothing is sent, and most people have no phone connected: one read, and only where it can matter.
        if (users.isEmpty() || !clients.any() || !allowed()) return emptyList()
        val platforms = clients.clients.keys.map { it.name }
        return users.chunked(CHUNK).flatMap { chunk ->
            tenantDsl
                .current()
                .select(t.DEVICE_ID)
                .from(t)
                .where(t.USER_ID.`in`(chunk))
                .and(t.ENDED_AT.isNull)
                .and(t.PLATFORM.`in`(platforms))
                .fetch { checkNotNull(it.value1()) }
        }
    }

    private fun now() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    private companion object {
        const val CHUNK = 1_000
    }
}
