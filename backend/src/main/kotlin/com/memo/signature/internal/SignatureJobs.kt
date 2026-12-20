package com.memo.signature.internal

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.CustomTask
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.github.kagkarlsson.scheduler.task.helper.RecurringTask
import com.github.kagkarlsson.scheduler.task.schedule.Schedules
import com.memo.common.jobs.ActiveTenants
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** The `signature-apply` job's data (design E06 §1.3): the slot authorised, ids only. */
data class ApplyTask(
    override val tenantId: UUID,
    val requestId: UUID,
    val slotId: UUID,
) : TenantScopedPayload

/** The `signature-check` job's data: the request whose head to check, and who asked (null: the system). */
data class CheckTask(
    override val tenantId: UUID,
    val requestId: UUID,
    val requestedBy: UUID?,
) : TenantScopedPayload

/** The stale-signing sweep's data: the tenant. */
data class StaleSigningTask(
    override val tenantId: UUID,
) : TenantScopedPayload

/**
 * Schedules the signature jobs in the caller's transaction (db-scheduler joins Spring transactions, ADR-0018: a rolled-back
 * authorisation schedules nothing). One `signature-apply` instance per authorisation of a slot (`<slot>:<version>`, so a
 * second run of the same authorisation is never scheduled, and a retry after FAILED is a new one); one check per request
 * and head revision (`<request>:<revision>`): asks while one waits join it (the first asker's is the one recorded).
 */
@Component
class SignatureJobs(
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("signatureApplyTask") private val applyTask: CustomTask<ApplyTask>,
    @param:Lazy @param:Qualifier("signatureCheckTask") private val checkTask: OneTimeTask<CheckTask>,
) {
    /** False only while a test runs the jobs itself (test contexts share the scheduler table). */
    @Volatile var jobs: Boolean = true

    fun apply(
        requestId: UUID,
        slotId: UUID,
        authorisation: Long,
    ) {
        if (!jobs) return
        val data = ApplyTask(TenantContext.current().value, requestId, slotId)
        scheduler.ifAvailable?.scheduleIfNotExists(applyTask.schedulableInstance("$slotId:$authorisation", data))
    }

    fun check(
        requestId: UUID,
        headRevision: Int,
        requestedBy: UUID?,
    ) {
        if (!jobs) return
        val data = CheckTask(TenantContext.current().value, requestId, requestedBy)
        scheduler.ifAvailable?.scheduleIfNotExists(checkTask.schedulableInstance(checkInstance(requestId, headRevision), data))
    }

    companion object {
        /** The check job's instance id: one per request and head revision. */
        fun checkInstance(
            requestId: UUID,
            headRevision: Int,
        ): String = "$requestId:$headRevision"
    }
}

/**
 * Fails the slots left APPLYING [STALE_AFTER] after their authorisation (PR #404 review): the job's tries are long over
 * (three, the last within minutes), so the job died without recording its end, and the request could be neither signed,
 * cancelled nor re-named. `SIGNING_ERROR`, audited `signature.failed` with `stale`; the signer may sign again. A slot whose
 * request's lock is held (a try still running) is left for the next sweep. Per tenant, as `System(<task>)`.
 */
@Component
class StaleSigning(
    private val signing: SigningStore,
    private val completion: SignatureCompletion,
    private val locks: SigningLocks,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    /** How many slots it failed. */
    fun sweep(): Int {
        val tenant = TenantContext.current()
        val before = clock.instant().minus(STALE_AFTER)
        val stale = transactions.readInTenant(tenant) { signing.applyingBefore(before, BATCH) }
        return stale.count { slot ->
            var failed = false
            locks.tryHolding(tenant, slot.requestId) {
                completion.failed(slot.id, SignatureApplier.SIGNING_ERROR, staleBefore = before)
                failed = true
            }
            failed
        }
    }

    companion object {
        /** Far past the job's three tries and their backoff, and its busy turns. */
        val STALE_AFTER: Duration = Duration.ofHours(1)
        private const val BATCH = 200
    }
}

/**
 * The signature jobs (ADR-0018, design E06 §1.3): `signature-apply` tries [MAX_TRIES] times with the platform's backoff and
 * records the failure itself on its last try; a busy try (another try of the request holds its lock) runs again
 * [SigningLocks.BUSY_RETRY] later and counts as no failure; a dead execution is revived. `signature-check` validates a head
 * once. The stale-signing sweep fans out to one task per active tenant every [SWEEP_EVERY].
 */
@Configuration(proxyBeanMethods = false)
class SignatureJobTasks {
    @Bean
    fun signatureApplyTask(
        jobs: Jobs,
        applier: SignatureApplier,
    ): CustomTask<ApplyTask> =
        jobs.tenantStepTask(APPLY, ApplyTask::class.java, MAX_TRIES) { data, failures ->
            if (applier.apply(data.requestId, data.slotId, last = failures + 1 >= MAX_TRIES)) null else SigningLocks.BUSY_RETRY
        }

    @Bean
    fun signatureCheckTask(
        jobs: Jobs,
        checks: SignatureChecks,
    ): OneTimeTask<CheckTask> =
        jobs.tenantTask(CHECK, CheckTask::class.java, MAX_TRIES) { data -> checks.run(data.requestId, data.requestedBy) }

    @Bean
    fun signatureStaleTask(
        jobs: Jobs,
        stale: StaleSigning,
    ): OneTimeTask<StaleSigningTask> = jobs.tenantTask(STALE, StaleSigningTask::class.java) { stale.sweep() }

    @Bean
    fun signatureStaleSweep(
        jobs: Jobs,
        tenants: ActiveTenants,
        scheduler: ObjectProvider<SchedulerClient>,
        @Qualifier("signatureStaleTask") task: ObjectProvider<OneTimeTask<StaleSigningTask>>,
    ): RecurringTask<Void> =
        jobs.platformTask("$STALE-sweep", Schedules.fixedDelay(SWEEP_EVERY)) {
            // Instance id = tenant id, so overlapping sweeps collapse.
            val client = scheduler.getObject()
            val sweep = task.getObject()
            tenants.ids().forEach { tenant ->
                client.scheduleIfNotExists(sweep.schedulableInstance(tenant.toString(), StaleSigningTask(tenant.value)))
            }
        }

    companion object {
        /** The job's name, and the system actor that stores signed revisions. */
        const val APPLY = "signature-apply"
        const val CHECK = "signature-check"
        const val STALE = "signature-stale"
        const val MAX_TRIES = 3
        private val SWEEP_EVERY: Duration = Duration.ofMinutes(15)
    }
}
