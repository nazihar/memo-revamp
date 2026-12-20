package com.memo.book

import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanPlaceholder
import com.memo.book.job.BookBuilder
import com.memo.book.job.BookCompileScheduler
import com.memo.book.job.BookRuns
import com.memo.book.job.RenditionFetcher
import com.memo.book.plan.BookPlanScheduler
import com.memo.book.plan.BookPlanner
import com.memo.book.plan.PlanOutcome
import com.memo.book.store.BookRow
import com.memo.book.store.BookStore
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.forum.ForumRole
import com.memo.forum.internal.MemberInput
import com.memo.jooq.tables.references.BOOK
import com.memo.meeting.RecusalFixture
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.Person
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import java.time.Duration
import java.util.UUID

/**
 * The board book tests' committee (test plan E01): the recusal committee (secretaries, the chair, the vice-chair, members,
 * an observer, a guest) with a member more, `director` (director@ of the acceptance criteria), so the meeting has six
 * members. Books are planned by hand ([plan], as the `book-plan` job would) with the background planning off.
 */
abstract class BookFixture : RecusalFixture() {
    @Autowired lateinit var planner: BookPlanner

    @Autowired lateinit var bookStore: BookStore

    @Autowired lateinit var planScheduler: BookPlanScheduler

    @Autowired lateinit var compileScheduler: BookCompileScheduler

    @Autowired lateinit var runs: BookRuns

    @Autowired lateinit var builder: BookBuilder

    @Autowired lateinit var renditionFetcher: RenditionFetcher

    /** The sixth member: declares on an item in the acceptance criteria. */
    lateinit var director: Person

    @BeforeEach
    fun director() {
        planScheduler.jobs = false
        compileScheduler.jobs = false
        director = person(clearance = 1)
        asUser(admin) { members.add(brc, MemberInput(userId = director.id, role = ForumRole.MEMBER)) }
    }

    @AfterEach
    fun planningOff() {
        planScheduler.jobs = false
        compileScheduler.jobs = false
        builder.fetcher = renditionFetcher
    }

    /** Plans [meeting]'s books as the `book-plan` job does: the system, in a tenant transaction. */
    fun plan(meeting: MeetingRow): PlanOutcome =
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-plan") { transactions.inTenant(tenant.id) { planner.plan(meeting.id) } }
        }

    /** Runs [meeting]'s compile as the `book-compile` job does (the system, the tenant bound), for its latest plan. */
    fun compile(meeting: MeetingRow): Duration? =
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-compile") { runs.run(meeting.id, checkNotNull(bookStore.meetingIn(meeting)).planSeq) }
        }

    private fun BookStore.meetingIn(meeting: MeetingRow) = transactions.inTenant(tenant.id) { meeting(meeting.id) }

    /** [meeting]'s books. */
    fun books(meeting: MeetingRow): List<BookRow> = transactions.inTenant(tenant.id) { bookStore.books(meeting.id) }

    /** [person]'s book key on [meeting] now (null without a published revision). */
    fun keyOf(
        person: Person,
        meeting: MeetingRow,
    ): String? = transactions.inTenant(tenant.id) { planner.keyOf(meeting.id, person.id) }

    /** [person]'s book key on [meeting] now, which must have one. */
    fun key(
        person: Person,
        meeting: MeetingRow,
    ): String = checkNotNull(keyOf(person, meeting)) { "no book key" }

    /** The plan stored on book [bookId]. */
    fun planOf(bookId: UUID): BookPlan =
        transactions.inTenant(tenant.id) {
            BookPlan.parse(
                tenantDsl
                    .current()
                    .select(BOOK.PLAN)
                    .from(BOOK)
                    .where(BOOK.ID.eq(bookId))
                    .fetchSingle()
                    .value1()!!
                    .data(),
            )
        }

    /** The papers a plan carries, by item. */
    fun BookPlan.papersByItem(): Map<UUID, List<UUID>> =
        sections
            .flatMap { it.lines }
            .filterIsInstance<PlanItem>()
            .associate { item -> item.itemId to item.papers.map { it.paperId } }

    /** The placeholders a plan carries, by item, with the title printed (null: "Restricted item"). */
    fun BookPlan.placeholders(): Map<UUID, String?> =
        sections
            .flatMap { it.lines }
            .filterIsInstance<PlanPlaceholder>()
            .associate { it.itemId to it.title }
}
