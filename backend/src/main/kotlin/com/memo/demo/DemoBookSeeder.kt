package com.memo.demo

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.CustomTask
import com.memo.book.BookSeeding
import com.memo.book.SeedMark
import com.memo.book.SeedMarkType
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.jobs.Jobs
import com.memo.common.jobs.TenantScopedPayload
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.ForumDirectory
import com.memo.identity.UserAccounts
import com.memo.meeting.AgendaSeeding
import com.memo.meeting.BookSources
import com.memo.meeting.MeetingSeeding
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Lazy
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** The `demo-book-late-change` job's data: the risk review, and until when it waits for the director's copy. */
data class DemoBookTask(
    override val tenantId: UUID,
    val meetingId: UUID,
    val until: Instant,
) : TenantScopedPayload

/**
 * Phase 5 E03 and E04 T7 demo data: a late change to the Board Risk Committee's "Quarterly risk review" after its readers
 * have their copies, so "What changed" and the notes made on an earlier version show without changing anything live.
 *
 * Copies are made by the book jobs in the background, so this is a job of its own, asked for after the demo meetings: it
 * waits until Demo Director's copy of the latest revision is made (asking again every [POLL], for up to [WAIT]). Then Demo
 * Director marks their copy (a highlight with a note and a drawing on the liquidity update, a note shared with the
 * secretary on the continuity test, and a highlight with a note on the risk appetite paper), the secretary replaces the
 * risk appetite paper ("Version 3"), the chair agrees the late paper, and the secretary publishes the next revision. The
 * director's next copy then shows the paper as changed, and the mark on its earlier version under "Earlier".
 *
 * Fills gaps only: nothing is done when Demo Director already has marks on the meeting. Not asked for where the book jobs
 * do not make copies (`memo.book.copying=false`, the integration tests).
 */
@Component
class DemoBookSeeder(
    private val books: BookSeeding,
    private val sources: BookSources,
    private val agendas: AgendaSeeding,
    private val meetings: MeetingSeeding,
    private val directory: ForumDirectory,
    private val accounts: UserAccounts,
    private val transactions: TenantTransactions,
    private val scheduler: ObjectProvider<SchedulerClient>,
    @param:Lazy @param:Qualifier("demoBookTask") private val task: CustomTask<DemoBookTask>,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** Asks for the late change of the risk review once (instance: the meeting's id); false when there is nothing to ask. */
    fun seed(): Boolean {
        val meeting =
            if (books.copying) {
                asUser(person(DemoMeetingSeeder.SECRETARY)) {
                    transactions.inTenant(DemoTenant.ID) { directory.forumByKey(DemoForumSeeder.RISK) }?.let {
                        meetings.find(it.id, DemoMeetingSeeder.RISK_TITLE)
                    }
                }
            } else {
                null
            }
        val now = clock.instant()
        return meeting != null &&
            scheduler.ifAvailable?.scheduleIfNotExists(
                task.instance(meeting.toString(), DemoBookTask(DemoTenant.ID.value, meeting, now.plus(WAIT))),
                now,
            ) == true
    }

    /** One step of the job: the delay before the next look, or null when done (or given up). */
    @Suppress("ReturnCount", "TooGenericExceptionCaught")
    fun step(data: DemoBookTask): Duration? {
        val director = person(DemoMeetingSeeder.DIRECTOR)
        if (books.hasMarks(data.meetingId, director)) return null
        val latest = transactions.readInTenant(DemoTenant.ID) { sources.latest(data.meetingId) } ?: return null
        val copy = books.currentCopy(data.meetingId, director, latest.number)
        if (copy == null) {
            if (clock.instant().isBefore(data.until)) return POLL
            log.warn("Demo board book: Demo Director's copy of revision {} was not made in time; no late change", latest.number)
            return null
        }
        val items =
            listOf(APPETITE_ITEM, LIQUIDITY_ITEM, DemoMeetingSeeder.CONTINUITY).map { title ->
                latest.items.firstOrNull {
                    it.title ==
                        title
                }
            }
        val (appetite, liquidity, continuity) = items.map { it?.itemId }
        val paper = latest.papers.firstOrNull { it.itemId == appetite }
        if (items.any { it == null } || paper == null) {
            log.warn("Demo board book: the risk review's agenda is not the demo's; no late change")
            return null
        }
        val marks =
            listOf(
                SeedMark(
                    checkNotNull(liquidity),
                    SeedMarkType.HIGHLIGHT,
                    "Ask how this compares with the last quarter.",
                    "LCR 168 per cent.",
                ),
                SeedMark(liquidity, SeedMarkType.INK),
                SeedMark(checkNotNull(continuity), SeedMarkType.NOTE, "Was the failover tested at month end?", withSecretary = true),
                SeedMark(
                    checkNotNull(appetite),
                    SeedMarkType.HIGHLIGHT,
                    "Climate limits: check against the group's targets.",
                    APPETITE_QUOTE,
                ),
            )
        asUser(director) { books.mark(data.meetingId, copy, marks) }
        // Once marked, a later run stops at the marks: a change that cannot be published is logged, not retried.
        try {
            val secretary = person(DemoMeetingSeeder.SECRETARY)
            asUser(secretary) {
                agendas.replace(paper.fileId, APPETITE_FILE, DemoPdf.of(APPETITE_ITEM, listOf(APPETITE_V3, SYNTHETIC)))
            }
            asUser(person(DemoMeetingSeeder.BOARD_MEMBER)) { agendas.agreeLatePapers(data.meetingId) }
            asUser(secretary) { agendas.publish(data.meetingId, LATE_CHANGE) }
            log.info("Demo board book: the risk review's late change is published")
        } catch (e: RuntimeException) {
            log.warn("Demo board book: the late change was not published", e)
        }
        return null
    }

    private fun person(email: String): UUID =
        ActorContext.asSystem(TASK) {
            transactions.inTenant(DemoTenant.ID) { checkNotNull(accounts.findByEmail(email)) { "demo user $email missing" }.id.value }
        }

    private fun <T> asUser(
        user: UUID,
        block: () -> T,
    ): T = ActorContext.call(ActorScope(Actor.User(user), null)) { TenantContext.call(DemoTenant.ID, block) }

    companion object {
        const val TASK = "demo-book-late-change"
        const val LATE_CHANGE = "Late change: the risk appetite paper updated"
        const val APPETITE_ITEM = "Risk appetite statement 2027"
        const val LIQUIDITY_ITEM = "Liquidity and funding update"
        private const val APPETITE_FILE = "risk-appetite-2027.pdf"
        private const val APPETITE_QUOTE = "Version 2: climate limits revised."
        private const val APPETITE_V3 = "Version 3: climate limits tightened."
        private const val SYNTHETIC = "Demo paper for the Board Risk Committee. Synthetic content."

        /** How often it looks for the copy, and for how long. */
        val POLL: Duration = Duration.ofSeconds(30)
        val WAIT: Duration = Duration.ofMinutes(30)
    }
}

/** The demo's board book job (ADR-0018): tenant bound from its data, run as `system:demo-book-late-change`. */
@Configuration(proxyBeanMethods = false)
class DemoBookJobs {
    @Bean
    fun demoBookTask(
        jobs: Jobs,
        @Lazy seeder: DemoBookSeeder,
    ): CustomTask<DemoBookTask> = jobs.tenantStepTask(DemoBookSeeder.TASK, DemoBookTask::class.java) { data, _ -> seeder.step(data) }
}
