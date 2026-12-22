package com.memo.book.copy

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.CustomTask
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.book.BookReady
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** The `book-copy` job's data (ADR-0018): ids only; [copySeq] is the issue that asked for it. */
data class BookCopyTask(
    override val tenantId: UUID,
    val meetingId: UUID,
    val copySeq: Int,
) : TenantScopedPayload

/** The `book-copy-issue` job's data: the meeting whose copies are issued. */
data class BookCopyIssueTask(
    override val tenantId: UUID,
    val meetingId: UUID,
) : TenantScopedPayload

/**
 * Asks for a meeting's copy runs and issues (E02 design §2, §3.1), in the caller's transaction (a rolled-back change asks
 * for nothing):
 *  - a run, instance `{meetingId}:{copySeq}`, at once, when an issue changed a copy; a run of an older issue leaves the
 *    work to the newest one's;
 *  - an issue, instance `{meetingId}:{suffix}`, when a book is READY ([BookReady], one per book) and at start-up (the
 *    backfill): readers whose key names a book that just became READY get their copies. The `book-plan` job issues in
 *    its own transaction after each plan.
 * `memo.book.copying=false` turns both off (the integration tests, which issue and run copies by hand).
 */
@Component
class CopyScheduler(
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("bookCopyTask") private val task: CustomTask<BookCopyTask>,
    @param:Lazy @param:Qualifier("bookCopyIssueTask") private val issueTask: OneTimeTask<BookCopyIssueTask>,
    private val clock: Clock,
    @Value("\${memo.book.copying:true}") copying: Boolean,
) {
    /** False while tests make copies by hand (test contexts share the scheduler table); `memo.book.copying` sets it at start. */
    @Volatile var jobs: Boolean = copying

    @EventListener
    fun onReady(event: BookReady) = issue(event.tenantId, event.meetingId, event.bookId.toString())

    /** A copy run of [meetingId] for its copy sequence [copySeq]. */
    fun schedule(
        tenantId: UUID,
        meetingId: UUID,
        copySeq: Int,
    ) {
        if (!jobs) return
        scheduler.ifAvailable?.scheduleIfNotExists(
            task.instance("$meetingId:$copySeq", BookCopyTask(tenantId, meetingId, copySeq)),
            clock.instant(),
        )
    }

    /** An issue of [meetingId]'s copies, as instance `{meetingId}:{suffix}`. */
    fun issue(
        tenantId: UUID,
        meetingId: UUID,
        suffix: String,
    ) {
        if (!jobs) return
        scheduler.ifAvailable?.scheduleIfNotExists(
            issueTask.instance("$meetingId:$suffix", BookCopyIssueTask(tenantId, meetingId)),
            clock.instant(),
        )
    }
}

/** The copy jobs (ADR-0018): tenant bound from their data, run as `system:book-copy` and `system:book-copy-issue`. */
@Configuration(proxyBeanMethods = false)
class CopyJobs {
    @Bean
    fun bookCopyTask(
        jobs: Jobs,
        runs: CopyRuns,
        switch: CopyScheduler,
    ): CustomTask<BookCopyTask> =
        jobs.tenantStepTask(TASK, BookCopyTask::class.java) { data, _ ->
            // A node with the jobs off (`memo.book.copying=false`; a test context, which shares the scheduler table) puts the run
            // back for a node that has them on, instead of making the copies with its own setup (E10 C29: on CI another
            // context took a run, and the copies it left waited out the 5-minute lease).
            if (switch.jobs) runs.run(data.meetingId, data.copySeq) else NOT_HERE
        }

    @Bean
    fun bookCopyIssueTask(
        jobs: Jobs,
        planner: CopyPlanner,
        transactions: TenantTransactions,
    ): OneTimeTask<BookCopyIssueTask> =
        jobs.tenantTask(ISSUE, BookCopyIssueTask::class.java) {
            transactions.inTenant(TenantContext.current()) { planner.issue(it.meetingId) }
        }

    companion object {
        const val TASK = "book-copy"
        const val ISSUE = "book-copy-issue"

        /** When a node with the jobs off puts a run back. */
        val NOT_HERE: Duration = Duration.ofSeconds(2)
    }
}
