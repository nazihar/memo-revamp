package com.memo.book.annotate

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.CustomTask
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** The data of the `book-annotated-copy` and `book-annotated-purge` jobs (ADR-0018): ids only. */
data class AnnotatedCopyTask(
    override val tenantId: UUID,
    val exportId: UUID,
) : TenantScopedPayload

/**
 * Asks for the jobs of a copy with notes (E04 T4), in the caller's transaction (a rolled-back request asks for nothing): its
 * preparation at once, instance `{exportId}`, and its purge when its hour is up, instance `{exportId}`.
 * `memo.book.exporting=false` turns both off (the integration tests, which run them by hand).
 */
@Component
class AnnotatedCopyScheduler(
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("bookAnnotatedCopyTask") private val prepareTask: CustomTask<AnnotatedCopyTask>,
    @param:Lazy @param:Qualifier("bookAnnotatedPurgeTask") private val purgeTask: OneTimeTask<AnnotatedCopyTask>,
    private val clock: Clock,
    @Value("\${memo.book.exporting:true}") exporting: Boolean,
) {
    /** False while tests run the jobs by hand (test contexts share the scheduler table); `memo.book.exporting` sets it at start. */
    @Volatile var jobs: Boolean = exporting

    /** The preparation of [exportId], now. */
    fun prepare(exportId: UUID) {
        if (!jobs) return
        val data = AnnotatedCopyTask(TenantContext.current().value, exportId)
        scheduler.ifAvailable?.scheduleIfNotExists(prepareTask.instance(exportId.toString(), data), clock.instant())
    }

    /** The purge of [exportId]'s file at [at]. */
    fun purge(
        exportId: UUID,
        at: Instant,
    ) {
        if (!jobs) return
        val data = AnnotatedCopyTask(TenantContext.current().value, exportId)
        scheduler.ifAvailable?.scheduleIfNotExists(purgeTask.instance(exportId.toString(), data), at)
    }
}

/**
 * The jobs of copies with notes (ADR-0018): tenant bound from their data, run as `system:book-annotated-copy` (a step task:
 * it comes back later when the node already makes as many as it may) and `system:book-annotated-purge`.
 */
@Configuration(proxyBeanMethods = false)
class AnnotatedCopyJobs {
    @Bean
    fun bookAnnotatedCopyTask(
        jobs: Jobs,
        runs: AnnotatedCopyRuns,
        switch: AnnotatedCopyScheduler,
    ): CustomTask<AnnotatedCopyTask> =
        jobs.tenantStepTask(PREPARE, AnnotatedCopyTask::class.java) { data, _ ->
            // A node with the jobs off (`memo.book.exporting=false`; a test context, which shares the scheduler table) puts the
            // run back for a node that has them on, instead of running it with its own setup.
            if (switch.jobs) runs.prepare(data.exportId) else NOT_HERE
        }

    @Bean
    fun bookAnnotatedPurgeTask(
        jobs: Jobs,
        runs: AnnotatedCopyRuns,
    ): OneTimeTask<AnnotatedCopyTask> = jobs.tenantTask(PURGE, AnnotatedCopyTask::class.java) { runs.purge(it.exportId) }

    companion object {
        const val PREPARE = "book-annotated-copy"
        const val PURGE = "book-annotated-purge"

        /** When a node with the jobs off puts a run back. */
        val NOT_HERE: Duration = Duration.ofSeconds(2)
    }
}
