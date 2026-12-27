package com.memo.book

import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanPlaceholder
import com.memo.book.copy.CopyBuilder
import com.memo.book.copy.CopyPlanner
import com.memo.book.copy.CopyRuns
import com.memo.book.copy.CopyScheduler
import com.memo.book.copy.CopyStamper
import com.memo.book.copy.IssueOutcome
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
import com.memo.forum.BookPolicy
import com.memo.forum.ForumRole
import com.memo.forum.MemberBookUse
import com.memo.forum.internal.MemberInput
import com.memo.jooq.tables.references.BOOK
import com.memo.meeting.RecusalFixture
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.AppRoleJdbc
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

    @Autowired lateinit var copyPlanner: CopyPlanner

    @Autowired lateinit var copyScheduler: CopyScheduler

    @Autowired lateinit var copyRuns: CopyRuns

    @Autowired lateinit var copyBuilder: CopyBuilder

    /** The sixth member: declares on an item in the acceptance criteria. */
    lateinit var director: Person

    @BeforeEach
    fun director() {
        planScheduler.jobs = false
        compileScheduler.jobs = false
        copyScheduler.jobs = false
        director = person(clearance = 1)
        asUser(admin) { members.add(brc, MemberInput(userId = director.id, role = ForumRole.MEMBER)) }
    }

    @AfterEach
    fun planningOff() {
        planScheduler.jobs = false
        compileScheduler.jobs = false
        copyScheduler.jobs = false
        builder.fetcher = renditionFetcher
        copyBuilder.fetcher = renditionFetcher
        copyBuilder.stamper = CopyStamper()
    }

    /**
     * Sets the book policy (E03 T2) on the committee type version [meeting] pinned, committed, as an approved version
     * would carry it. Each test has its own tenant, so the committee's other meetings in this test follow it too.
     */
    fun bookPolicy(
        meeting: MeetingRow,
        members: MemberBookUse,
        idleMinutes: Int = BookPolicy.DEFAULT_IDLE_MINUTES,
    ) {
        AppRoleJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            val sql =
                "update forum_type_version set book = ?::jsonb " +
                    "where number = ? and forum_type_id = (select forum_type_id from forum where id = ?)"
            val updated =
                c.prepareStatement(sql).use {
                    it.setString(1, """{"members":"$members","idleMinutes":$idleMinutes}""")
                    it.setInt(2, checkNotNull(meeting.typeVersion))
                    it.setObject(3, meeting.forumId)
                    it.executeUpdate()
                }
            check(updated == 1) { "no pinned version" }
            c.commit()
        }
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

    /** Issues [meeting]'s copies as the `book-plan` job does after a plan (the system, in a tenant transaction). */
    fun issue(meeting: MeetingRow): IssueOutcome =
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-plan") { transactions.inTenant(tenant.id) { copyPlanner.issue(meeting.id) } }
        }

    /** Runs [meeting]'s copy run as the `book-copy` job does (the system, the tenant bound), for its latest issue. */
    fun makeCopies(meeting: MeetingRow): Duration? =
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-copy") { copyRuns.run(meeting.id, checkNotNull(bookStore.meetingIn(meeting)).copySeq) }
        }

    /** Issues [meeting]'s copies and makes them (test plan E02 seed data: issue and run by hand). */
    fun copies(meeting: MeetingRow): Duration? {
        issue(meeting)
        return makeCopies(meeting)
    }

    private fun BookStore.meetingIn(meeting: MeetingRow) = transactions.inTenant(tenant.id) { meeting(meeting.id) }

    /** [meeting]'s books. */
    fun books(meeting: MeetingRow): List<BookRow> = transactions.inTenant(tenant.id) { bookStore.books(meeting.id) }

    /** [person]'s book key on [meeting] now (null without a published revision). */
    fun keyOf(
        person: Person,
        meeting: MeetingRow,
    ): String? = transactions.inTenant(tenant.id) { planner.readerOf(meeting.id, person.id)?.key }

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
