package com.memo.voting.internal

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.github.kagkarlsson.scheduler.task.helper.RecurringTask
import com.github.kagkarlsson.scheduler.task.schedule.Schedules
import com.memo.common.jobs.ActiveTenants
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** What one sweep of a tenant did. */
data class SweepPass(
    val closed: Int,
    val failed: Int,
    val reminded: Int,
)

/**
 * `voting-circulation-sweep` in one tenant (design §8, T7): closes each open circulation vote whose deadline has passed,
 * **each in a tenant transaction of its own** (guarded on OPEN: a re-run, or the last ballot, finds it closed), which
 * ends its circulation when it was the last; then sends the deadline reminders due. A vote whose secret ballots do not
 * open stays open and raises the security event after its transaction rolled back; any other failure is logged and
 * counted (`memo.voting.circulation_sweep.failed`), and the sweep goes on with the next vote and tries again next run.
 * Runs in the tenant context the task binds; it fails closed without one.
 */
@Component
class CirculationSweep(
    private val store: CirculationStore,
    private val votes: CircularVotes,
    private val reminders: CircularReminders,
    private val alarm: BallotSealAlarm,
    private val transactions: TenantTransactions,
    private val meters: MeterRegistry,
    private val clock: Clock,
) {
    fun sweep(now: Instant = clock.instant()): SweepPass {
        val tenant = TenantContext.current()
        val due = transactions.inTenant(tenant) { store.due(now, BATCH) }
        var closed = 0
        var failed = 0
        due.forEach { voteId ->
            when (close(tenant, voteId, now)) {
                true -> closed++
                null -> failed++
                false -> Unit
            }
        }
        val reminded = transactions.inTenant(tenant) { reminders.due(now) }
        return SweepPass(closed, failed, reminded)
    }

    /**
     * Closes [voteId] in its own transaction: whether it closed (false: another run or the last ballot did first); null when
     * it failed and stays open for the next run. Any failure is caught so that one vote never holds up the others.
     */
    @Suppress("TooGenericExceptionCaught")
    private fun close(
        tenant: TenantId,
        voteId: UUID,
        now: Instant,
    ): Boolean? =
        try {
            transactions.inTenant(tenant) { votes.closeDue(voteId, now) }
        } catch (broken: BallotSealBrokenException) {
            alarm.raise(broken)
            null
        } catch (failure: RuntimeException) {
            log.error("The circulation sweep could not close vote {}; it tries again next run", voteId, failure)
            meters.counter(FAILED_METRIC).increment()
            null
        }

    companion object {
        /** False only while a test runs the sweep itself (test contexts share the scheduler table; JVM-wide). */
        @Volatile var jobs: Boolean = true

        const val FAILED_METRIC = "memo.voting.circulation_sweep.failed"

        /** Votes closed per run; the rest wait a minute. */
        const val BATCH = 200
        private val log = LoggerFactory.getLogger(CirculationSweep::class.java)
    }
}

/** Task data of the per-tenant circulation sweep. */
data class CirculationSweepTenantTask(
    override val tenantId: UUID,
) : TenantScopedPayload

/** The sweep's tasks (ADR-0018): a platform task every minute fans out to one `voting-circulation-sweep` per active tenant. */
@Configuration(proxyBeanMethods = false)
class CirculationSweepJobs {
    @Bean
    fun circulationSweepTask(
        jobs: Jobs,
        sweep: CirculationSweep,
    ): OneTimeTask<CirculationSweepTenantTask> =
        jobs.tenantTask(SWEEP, CirculationSweepTenantTask::class.java) {
            if (CirculationSweep.jobs) sweep.sweep()
        }

    @Bean
    fun circulationSweepTenants(
        jobs: Jobs,
        tenants: ActiveTenants,
        scheduler: ObjectProvider<SchedulerClient>,
        task: ObjectProvider<OneTimeTask<CirculationSweepTenantTask>>,
    ): RecurringTask<Void> =
        jobs.platformTask("$SWEEP-tenants", Schedules.fixedDelay(EVERY)) {
            if (!CirculationSweep.jobs) return@platformTask
            // Instance id = tenant id, so overlapping sweeps collapse.
            val client = scheduler.getObject()
            val sweep = task.getObject()
            tenants.ids().forEach { tenant ->
                client.scheduleIfNotExists(sweep.schedulableInstance(tenant.toString(), CirculationSweepTenantTask(tenant.value)))
            }
        }

    private companion object {
        const val SWEEP = "voting-circulation-sweep"
        val EVERY: Duration = Duration.ofMinutes(1)
    }
}
