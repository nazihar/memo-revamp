package com.memo.book.plan

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.book.copy.CopyPlanner
import com.memo.book.job.BookCompileScheduler
import com.memo.book.store.BookStore
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.RenditionDone
import com.memo.files.RenditionKind
import com.memo.forum.ForumChanged
import com.memo.meeting.AgendaPublished
import com.memo.meeting.BookSources
import com.memo.meeting.DeclarationChanged
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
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
import java.time.Instant
import java.util.UUID

/** The `book-plan` job's data (ADR-0018): ids only. */
data class BookPlanTask(
    override val tenantId: UUID,
    val meetingId: UUID,
) : TenantScopedPayload

/**
 * Asks for a meeting's books to be planned (design E01 §2), in the changing transaction (db-scheduler joins Spring
 * transactions, ADR-0018: a rolled-back change plans nothing, and the plan runs after the commit):
 *  - a published revision ([AgendaPublished]) is planned at once, one instance per revision;
 *  - a declaration, a change to the meeting (rescheduled, updated, guests, cancelled, minutes approved, a review room's
 *    invitees, closing time or close) or to its forum's roster ([ForumChanged], for the forum's open meetings) is planned
 *    once per meeting and 30-second window, at the end of the window and a few seconds after (so a change committed at its
 *    edge is read), however many changes it holds. A change made while a window's plan runs falls in the next window, so
 *    none is missed.
 */
@Component
class BookPlanScheduler(
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("bookPlanTask") private val task: OneTimeTask<BookPlanTask>,
    private val sources: BookSources,
    private val store: BookStore,
    private val clock: Clock,
    @Value("\${memo.book.planning:true}") planning: Boolean,
) {
    /** False while tests plan by hand (test contexts share the scheduler table); `memo.book.planning` sets it at start. */
    @Volatile var jobs: Boolean = planning

    @EventListener
    fun onPublished(event: AgendaPublished) = schedule(event.tenantId, event.meetingId, "r${event.revision}", clock.instant())

    @EventListener
    fun onDeclaration(event: DeclarationChanged) = debounced(event.tenantId, event.meetingId)

    @EventListener
    fun onMeeting(event: MeetingChanged) {
        if (event.change in PLANNED) debounced(event.tenantId, event.meetingId)
    }

    @EventListener
    fun onForum(event: ForumChanged) {
        if (jobs) sources.openMeetings(event.forumId).forEach { debounced(event.tenantId, it) }
    }

    /**
     * A paper's PDF rendition is done: a meeting whose book on its way pins that version is planned again (PR #409 review
     * B-S1), so its readers' books and copies follow without waiting for an unrelated change.
     */
    @EventListener
    fun onRendition(event: RenditionDone) {
        if (jobs && event.kind == RenditionKind.PDF) store.meetingsPinning(event.versionId).forEach { debounced(event.tenantId, it) }
    }

    /** Plans [meetingId] now, as instance `{meetingId}:{suffix}` (the startup backfill's, E01 T3). */
    fun plan(
        tenantId: UUID,
        meetingId: UUID,
        suffix: String,
    ) = schedule(tenantId, meetingId, suffix, clock.instant())

    private fun debounced(
        tenantId: UUID,
        meetingId: UUID,
    ) {
        val window = clock.millis() / WINDOW.toMillis()
        schedule(tenantId, meetingId, "w$window", Instant.ofEpochMilli((window + 1) * WINDOW.toMillis()).plus(GRACE))
    }

    private fun schedule(
        tenantId: UUID,
        meetingId: UUID,
        suffix: String,
        at: Instant,
    ) {
        if (!jobs) return
        scheduler.ifAvailable?.scheduleIfNotExists(task.instance("$meetingId:$suffix", BookPlanTask(tenantId, meetingId)), at)
    }

    private companion object {
        /** The meeting changes that can change who reads it or what they see. */
        val PLANNED =
            setOf(
                MeetingChange.RESCHEDULED,
                MeetingChange.UPDATED,
                MeetingChange.GUESTS,
                MeetingChange.CANCELLED,
                MeetingChange.MINUTES_APPROVED,
                // A review room (Phase 5 E09 design §2): its invitees changed (the book plan follows them while it is open),
                // its closing time moved (the cover) or it closed (its readers are its officers only from then).
                MeetingChange.INVITEES,
                MeetingChange.ROOM_EXTENDED,
                MeetingChange.ROOM_CLOSED,
            )

        val WINDOW: Duration = Duration.ofSeconds(30)

        /** After the window's end, so that a change committed just as it closed is read. */
        val GRACE: Duration = Duration.ofSeconds(5)
    }
}

/**
 * The `book-plan` job (ADR-0018): retried with backoff, tenant bound from its data, run as `system:book-plan`. A plan that
 * changed a book asks for a compile run in its transaction (design E01 §3.1 step 6); then the meeting's copies are issued
 * (E02 design §3.1): a withdrawn declaration or a new member can move a reader to a book that is READY already.
 */
@Configuration(proxyBeanMethods = false)
class BookPlanJobs {
    @Bean
    fun bookPlanTask(
        jobs: Jobs,
        planner: BookPlanner,
        compiles: BookCompileScheduler,
        copies: CopyPlanner,
        transactions: TenantTransactions,
    ): OneTimeTask<BookPlanTask> =
        jobs.tenantTask(TASK, BookPlanTask::class.java) {
            val tenant = TenantContext.current()
            transactions.inTenant(tenant) {
                val outcome = planner.plan(it.meetingId)
                if (outcome is PlanOutcome.Planned && outcome.changed) compiles.schedule(tenant.value, it.meetingId, outcome.seq)
                copies.issue(it.meetingId)
            }
        }

    companion object {
        const val TASK = "book-plan"
    }
}
