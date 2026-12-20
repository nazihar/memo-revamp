package com.memo.book.job

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.CustomTask
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.book.copy.CopyScheduler
import com.memo.book.plan.BookPlanScheduler
import com.memo.book.store.BookBuilds
import com.memo.book.store.BookCopies
import com.memo.common.context.ActorContext
import com.memo.common.jobs.ActiveTenants
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.meeting.BookSources
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.context.event.ApplicationReadyEvent
import org.springframework.context.ApplicationListener
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Component
import java.time.Clock
import java.util.UUID

/** The `book-compile` job's data (ADR-0018): ids only; [planSeq] is the plan that asked for it. */
data class BookCompileTask(
    override val tenantId: UUID,
    val meetingId: UUID,
    val planSeq: Int,
) : TenantScopedPayload

/** The `book-backfill` job's data: the tenant whose meetings it looks at. */
data class BookBackfillTask(
    override val tenantId: UUID,
) : TenantScopedPayload

/**
 * Asks for a meeting's compile run (design E01 §3.1 step 6): instance `{meetingId}:{planSeq}`, at once, in the caller's
 * transaction (a rolled-back plan compiles nothing). A run of an older plan leaves the work to the newest one's.
 * `memo.book.compiling=false` turns the scheduling off (the integration tests, which run compiles by hand).
 */
@Component
class BookCompileScheduler(
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("bookCompileTask") private val task: CustomTask<BookCompileTask>,
    private val clock: Clock,
    @Value("\${memo.book.compiling:true}") compiling: Boolean,
) {
    /** False while tests compile by hand (test contexts share the scheduler table); `memo.book.compiling` sets it at start. */
    @Volatile var jobs: Boolean = compiling

    fun schedule(
        tenantId: UUID,
        meetingId: UUID,
        planSeq: Int,
    ) {
        if (!jobs) return
        val instance = task.instance("$meetingId:$planSeq", BookCompileTask(tenantId, meetingId, planSeq))
        scheduler.ifAvailable?.scheduleIfNotExists(instance, clock.instant())
    }
}

/**
 * So that seeded and existing meetings get books and copies (E01 T3, E02 T2): the tenant's scheduled or in-progress meetings
 * with a published revision and no plan are planned, meetings with books still PENDING or WAITING get a compile run,
 * meetings with READY books get an issue of their copies, and meetings with copies still PENDING or MAKING get a copy
 * run. At every start of the application, once per tenant.
 */
@Component
class BookBackfill(
    private val sources: BookSources,
    private val builds: BookBuilds,
    private val plans: BookPlanScheduler,
    private val compiles: BookCompileScheduler,
    private val copies: BookCopies,
    private val copyJobs: CopyScheduler,
) {
    /** Schedules the plans and runs; how many meetings it asked for. In a tenant transaction. */
    fun backfill(): Int {
        val tenant = TenantContext.current().value
        val published = sources.published()
        val unplanned = published - builds.planned(published)
        unplanned.forEach { plans.plan(tenant, it, "backfill") }
        val waiting = builds.waitingMeetings()
        waiting.forEach { (meetingId, seq) -> compiles.schedule(tenant, meetingId, seq) }
        val ready = copies.withReadyBooks(published)
        ready.forEach { copyJobs.issue(tenant, it, "backfill") }
        val making = copies.waitingMeetings()
        making.forEach { (meetingId, seq) -> copyJobs.schedule(tenant, meetingId, seq) }
        return unplanned.size + waiting.size + ready.size + making.size
    }
}

/**
 * The compile and backfill jobs (ADR-0018): tenant bound from their data, run as `system:book-compile` and
 * `system:book-backfill`.
 */
@Configuration(proxyBeanMethods = false)
class BookCompileJobs {
    @Bean
    fun bookCompileTask(
        jobs: Jobs,
        runs: BookRuns,
    ): CustomTask<BookCompileTask> =
        jobs.tenantStepTask(TASK, BookCompileTask::class.java) { data, _ -> runs.run(data.meetingId, data.planSeq) }

    @Bean
    fun bookBackfillTask(
        jobs: Jobs,
        backfill: BookBackfill,
        transactions: TenantTransactions,
    ): OneTimeTask<BookBackfillTask> =
        jobs.tenantTask(BACKFILL, BookBackfillTask::class.java) { transactions.inTenant(TenantContext.current()) { backfill.backfill() } }

    /** Once the application is ready (after the seeders), one backfill per active tenant; off with the jobs (tests). */
    @Bean
    fun bookBackfillAtStart(
        tenants: ActiveTenants,
        scheduler: ObjectProvider<SchedulerClient>,
        @Lazy @Qualifier("bookBackfillTask") task: OneTimeTask<BookBackfillTask>,
        plans: BookPlanScheduler,
        compiles: BookCompileScheduler,
        clock: Clock,
    ): ApplicationListener<ApplicationReadyEvent> =
        ApplicationListener {
            val client = scheduler.ifAvailable
            if (client != null && plans.jobs && compiles.jobs) {
                ActorContext.asSystem(BACKFILL) {
                    tenants.ids().forEach { tenant ->
                        client.scheduleIfNotExists(task.instance(tenant.toString(), BookBackfillTask(tenant.value)), clock.instant())
                    }
                }
            }
        }

    companion object {
        const val TASK = "book-compile"
        const val BACKFILL = "book-backfill"
    }
}
