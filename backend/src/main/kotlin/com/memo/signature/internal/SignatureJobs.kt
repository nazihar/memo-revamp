package com.memo.signature.internal

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Component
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

/**
 * Schedules the signature jobs in the caller's transaction (db-scheduler joins Spring transactions, ADR-0018: a rolled-back
 * authorisation schedules nothing). One `signature-apply` instance per authorisation of a slot (`<slot>:<version>`, so a
 * second run of the same authorisation is never scheduled, and a retry after FAILED is a new one); a check per ask.
 */
@Component
class SignatureJobs(
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("signatureApplyTask") private val applyTask: OneTimeTask<ApplyTask>,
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
        requestedBy: UUID?,
        instance: UUID,
    ) {
        if (!jobs) return
        val data = CheckTask(TenantContext.current().value, requestId, requestedBy)
        scheduler.ifAvailable?.scheduleIfNotExists(checkTask.schedulableInstance("$instance", data))
    }
}

/**
 * The signature jobs (ADR-0018, design E06 §1.3): `signature-apply` tries [MAX_TRIES] times with the platform's backoff and
 * records the failure itself on its last try; `signature-check` validates a head once.
 */
@Configuration(proxyBeanMethods = false)
class SignatureJobTasks {
    @Bean
    fun signatureApplyTask(
        jobs: Jobs,
        applier: SignatureApplier,
    ): OneTimeTask<ApplyTask> =
        jobs.tenantTaskCounting(APPLY, ApplyTask::class.java, MAX_TRIES) { data, failures ->
            applier.apply(data.requestId, data.slotId, last = failures + 1 >= MAX_TRIES)
        }

    @Bean
    fun signatureCheckTask(
        jobs: Jobs,
        checks: SignatureChecks,
    ): OneTimeTask<CheckTask> =
        jobs.tenantTask(CHECK, CheckTask::class.java, MAX_TRIES) { data -> checks.run(data.requestId, data.requestedBy) }

    companion object {
        /** The job's name, and the system actor that stores signed revisions. */
        const val APPLY = "signature-apply"
        const val CHECK = "signature-check"
        const val MAX_TRIES = 3
    }
}
