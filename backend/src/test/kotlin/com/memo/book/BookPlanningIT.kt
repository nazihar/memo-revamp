package com.memo.book

import com.memo.book.plan.BookPlanner
import com.memo.book.plan.PlanOutcome
import com.memo.book.store.BookState
import com.memo.book.store.PlanError
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.forum.ForumRole
import com.memo.forum.internal.MemberInput
import com.memo.jooq.tables.references.BOOK_MEETING
import com.memo.meeting.internal.DeclarationRow
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.sql.SQLException
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * Planning a meeting's board books (test plan E01 T2 `BookPlanningIT`, design E01 §3.1, the T2 acceptance criteria):
 * BRC 3/2026 with six members, the secretaries and the chair, item 5 restricted to two members and `director` recused from
 * item 7 gets three books; a revision that changes only item 5's paper renews only the book that holds it; a withdrawn
 * declaration folds `director` into everyone's book; a cancelled meeting skips its books; 61 distinct views are refused;
 * the plan of 60 readers stays within its budget; another tenant neither sees nor changes the books; the guard keeps
 * books on design E01 §1.3.
 */
class BookPlanningIT : BookFixture() {
    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var sqlRecorder: SqlRecorder

    /** BRC 3/2026 as the acceptance criteria have it, published, with `director`'s declaration on item 7. */
    private inner class Brc3 {
        val meeting = meeting()
        val item5 = addItem(meeting, "Credit limit review, Acme Steel")
        val item6 = addItem(meeting, "Liquidity report")
        val item7 = addItem(meeting, TITLE)
        val file5 = upload(meeting, "credit.pdf")
        val p5: UUID
        val p6: UUID
        val p7: UUID
        val declaration: DeclarationRow

        init {
            change(meeting, item5, ItemChange("Credit limit review, Acme Steel", restrictedTo = listOf(d1.id, d2.id)))
            p5 = paper(meeting, item5, file5, "Credit paper")
            p6 = paper(meeting, item6, upload(meeting, "liquidity.pdf"), "Liquidity paper")
            p7 = paper(meeting, item7, upload(meeting, "delta.pdf"), "Delta Textiles paper")
            publish(meeting)
            declaration = declare(director, meeting, item7)
        }
    }

    @Test
    fun `revision 1 gives three books - everyone's, the named members' and director's - in one plan, audited`() {
        val brc3 = Brc3()
        val outcome = plan(brc3.meeting) as PlanOutcome.Planned
        assertThat(outcome.added).isEqualTo(3)

        val everyone = key(d3, brc3.meeting)
        val named = key(d1, brc3.meeting)
        val recused = key(director, brc3.meeting)
        assertThat(listOf(observer, vice, guest).map { keyOf(it, brc3.meeting) }).containsOnly(everyone)
        assertThat(listOf(d2, secretary, secretary2, chair).map { keyOf(it, brc3.meeting) }).containsOnly(named)
        assertThat(setOf(everyone, named, recused)).hasSize(3)
        val books = books(brc3.meeting)
        assertThat(books.map { it.contentKey }).containsExactlyInAnyOrder(everyone, named, recused)
        assertThat(books).allSatisfy {
            assertThat(it.state).isEqualTo(BookState.PENDING)
            assertThat(it.builtForRevision).isEqualTo(1)
            assertThat(it.classificationId).isEqualTo(brc3.meeting.classificationId)
        }

        val plans = books.associate { it.contentKey to planOf(it.id) }
        // director@'s book: item 7 is a placeholder with its title, and none of its papers is anywhere in it.
        val directorPlan = plans.getValue(recused)
        assertThat(directorPlan.placeholders()).containsEntry(brc3.item7, TITLE)
        assertThat(directorPlan.papers.map { it.paperId }).doesNotContain(brc3.p7).contains(brc3.p6)
        // Item 5's paper is only in the book of the two named members (which the officers share).
        plans.forEach { (key, plan) ->
            assertThat(plan.papers.map { it.paperId }.contains(brc3.p5)).describedAs(key).isEqualTo(key == named)
        }
        assertThat(plans.getValue(named).papersByItem()).containsEntry(brc3.item5, listOf(brc3.p5))
        assertThat(plans.getValue(everyone).placeholders()).containsEntry(brc3.item5, "Credit limit review, Acme Steel")
        val lines =
            plans
                .getValue(named)
                .sections
                .flatMap { it.lines }
                .associate { it.itemId to it.number }
        assertThat(listOf(brc3.item5, brc3.item6, brc3.item7).map { lines[it] }).containsExactly("5", "6", "7")
        // A PDF paper's pages are the plan's.
        assertThat(
            plans
                .getValue(named)
                .papers
                .single { it.paperId == brc3.p5 }
                .pages,
        ).isEqualTo(1)

        val audited = Audit.assertAudited(tenant.id, "book.planned", brc3.meeting.id.toString())
        val details = json.readTree(audited.canonical)
        assertThat(details.findValue("new").asInt()).isEqualTo(3)
        assertThat(details.findValue("wanted").asInt()).isEqualTo(3)
        assertThat(audited.canonical).doesNotContain(TITLE, "Credit", everyone)
        assertThat(audited.actorId).isEqualTo("book-plan")

        // Planned again with nothing changed: no book, no sequence step, no audit.
        val again = plan(brc3.meeting) as PlanOutcome.Planned
        assertThat(again.changed).isFalse()
        assertThat(again.seq).isEqualTo(outcome.seq)
        assertThat(Audit.entries(tenant.id).count { it.action == "book.planned" }).isEqualTo(1)
    }

    @Test
    fun `a revision that changes only item 5's paper renews only the book that holds it`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val before = books(brc3.meeting).associateBy { it.contentKey }
        val everyone = key(d3, brc3.meeting)
        val recused = key(director, brc3.meeting)
        val named = key(d1, brc3.meeting)

        replace(brc3.file5)
        assertThat(publish(brc3.meeting, "The credit paper was replaced")).isEqualTo(2)
        val outcome = plan(brc3.meeting) as PlanOutcome.Planned
        assertThat(outcome.added to outcome.skipped).isEqualTo(1 to 1)

        assertThat(keyOf(d3, brc3.meeting)).isEqualTo(everyone)
        assertThat(keyOf(director, brc3.meeting)).isEqualTo(recused)
        val renewed = key(d1, brc3.meeting)
        assertThat(renewed).isNotEqualTo(named)
        val after = books(brc3.meeting).associateBy { it.contentKey }
        listOf(everyone, recused).forEach { key ->
            assertThat(after.getValue(key).id).isEqualTo(before.getValue(key).id)
            assertThat(after.getValue(key).builtForRevision).isEqualTo(1)
            assertThat(after.getValue(key).state).isEqualTo(BookState.PENDING)
        }
        assertThat(after.getValue(named).state).isEqualTo(BookState.SKIPPED)
        assertThat(after.getValue(renewed).state).isEqualTo(BookState.PENDING)
        assertThat(after.getValue(renewed).builtForRevision).isEqualTo(2)
        assertThat(planOf(after.getValue(renewed).id).papers.single { it.paperId == brc3.p5 }.pages).isEqualTo(2)
    }

    @Test
    fun `a withdrawn declaration gives director everyone's book, and theirs is skipped until wanted again`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val own = books(brc3.meeting).single { it.contentKey == keyOf(director, brc3.meeting) }

        asUser(
            director.account,
        ) { declarations.withdraw(brc3.meeting.id, brc3.declaration.id, brc3.declaration.version, "Entered in error") }
        val outcome = plan(brc3.meeting) as PlanOutcome.Planned
        assertThat(outcome.added to outcome.skipped).isEqualTo(0 to 1)
        assertThat(keyOf(director, brc3.meeting)).isEqualTo(keyOf(d3, brc3.meeting))
        assertThat(books(brc3.meeting).single { it.id == own.id }.state).isEqualTo(BookState.SKIPPED)

        // Declared again: the same view as before, so the same book, wanted again.
        declare(director, brc3.meeting, brc3.item7)
        val again = plan(brc3.meeting) as PlanOutcome.Planned
        assertThat(again.revived to again.added).isEqualTo(1 to 0)
        assertThat(keyOf(director, brc3.meeting)).isEqualTo(own.contentKey)
        assertThat(books(brc3.meeting).single { it.id == own.id }.state).isEqualTo(BookState.PENDING)
        assertThat(Audit.entries(tenant.id).count { it.action == "book.planned" }).isEqualTo(3)
    }

    @Test
    fun `a cancelled meeting skips every PENDING and WAITING book, and a compiling one finishes first`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val (waiting, compiling, pending) = books(brc3.meeting)
        commit("update book set state = 'WAITING', version = version + 1 where id = ?", waiting.id)
        commit("update book set state = 'COMPILING', version = version + 1 where id = ?", compiling.id)

        val current = checkNotNull(transactions.inTenant(tenant.id) { meetingStore.find(brc3.meeting.id) })
        asUser(secretary.account) { lifecycle.cancel(current.id, current.version, "No quorum") }
        val outcome = plan(brc3.meeting) as PlanOutcome.Planned
        assertThat(outcome.wanted).isEmpty()
        assertThat(outcome.skipped).isEqualTo(2)
        val states = books(brc3.meeting).associate { it.id to it.state }
        assertThat(states).containsEntry(waiting.id, BookState.SKIPPED).containsEntry(pending.id, BookState.SKIPPED)
        // COMPILING → SKIPPED is forbidden: the run finishes or fails it first (design E01 §1.3).
        assertThat(states).containsEntry(compiling.id, BookState.COMPILING)
        assertThat(keyOf(d1, brc3.meeting)).isNull()
    }

    @Test
    fun `60 distinct views are planned within the budget, and 61 are refused with TOO_MANY_VIEWS, audited once`() {
        // 53 more members; 58 items each restricted to one member: 58 views, the officers' and the others' (the guest's).
        val extra =
            (1..EXTRA_MEMBERS).map {
                val user = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
                asUser(admin) { members.add(brc, MemberInput(userId = user, role = ForumRole.MEMBER)) }
                user
            }
        val meeting = meeting()
        val named = listOf(d1, d2, d3, observer, vice, director).map { it.id } + extra.take(EXTRA_MEMBERS - 1)
        val items =
            named.mapIndexed { n, user ->
                val item = addItem(meeting, "Restricted item $n")
                change(meeting, item, ItemChange("Restricted item $n", restrictedTo = listOf(user)))
                item
            }
        items.take(PAPERS).forEachIndexed { n, item -> paper(meeting, item, upload(meeting, "paper-$n.pdf")) }
        publish(meeting)

        val (first, statements) = sqlRecorder.record { timed { plan(meeting) } }
        assertThat(first.first).isInstanceOf(PlanOutcome.Planned::class.java)
        assertThat(books(meeting)).hasSize(BookPlanner.MAX_VIEWS)
        val p95 = Latency.p95(warmUp = 1, runs = RUNS) { plan(meeting) }
        explain(statements, first.second, p95)
        assertThat(p95).describedAs("book-plan for %d readers (ms)", BookPlanner.MAX_VIEWS + 3).isLessThan(BUDGET_MS)

        // The last member named on an item of their own: a 61st view.
        val last = addItem(meeting, "Restricted item 61")
        change(meeting, last, ItemChange("Restricted item 61", restrictedTo = listOf(extra.last())))
        publish(meeting, "One item more")
        assertThat(plan(meeting)).isEqualTo(PlanOutcome.Refused(PlanError.TOO_MANY_VIEWS))
        assertThat(plan(meeting)).isEqualTo(PlanOutcome.Refused(PlanError.TOO_MANY_VIEWS))
        assertThat(books(meeting)).hasSize(BookPlanner.MAX_VIEWS).allSatisfy { assertThat(it.state).isEqualTo(BookState.PENDING) }
        val refusals = Audit.entries(tenant.id).filter { it.action == "book.planned" && "TOO_MANY_VIEWS" in it.canonical }
        assertThat(refusals).hasSize(1)
        assertThat(json.readTree(refusals.single().canonical).findValue("views").asInt()).isGreaterThan(BookPlanner.MAX_VIEWS)
        val error =
            transactions.inTenant(tenant.id) {
                tenantDsl
                    .current()
                    .select(BOOK_MEETING.PLAN_ERROR)
                    .from(BOOK_MEETING)
                    .where(BOOK_MEETING.MEETING_ID.eq(meeting.id))
                    .fetchSingle()
                    .value1()
            }
        assertThat(error).isEqualTo("TOO_MANY_VIEWS")
    }

    @Test
    fun `another tenant neither plans, sees nor changes the books, their parts or the meeting's row`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val book = books(brc3.meeting).first()
        commit(
            "insert into book_entry (tenant_id, book_id, position, kind, first_page, pages) values (?, ?, 0, 'COVER', 1, 1)",
            tenant.id.value,
            book.id,
        )

        val b = registry.aTestTenant(transactions, settings, "bookb", mfaRequired = false)
        assertThat(
            TenantContext.call(
                b.id,
            ) { ActorContext.asSystem("book-plan") { transactions.inTenant(b.id) { planner.plan(brc3.meeting.id) } } },
        ).isEqualTo(PlanOutcome.Nothing)
        AppRoleJdbc.inTransaction(b.id) { c ->
            listOf("book_meeting", "book", "book_entry").forEach {
                assertThat(c.long("select count(*) from $it where tenant_id = ?", tenant.id.value)).describedAs(it).isZero()
            }
            assertThat(c.long("select count(*) from book b join book_entry e on e.book_id = b.id where b.meeting_id = ?", brc3.meeting.id))
                .isZero()
            assertThat(c.update("update book set state = 'SKIPPED', version = version + 1 where id = ?", book.id)).isZero()
            assertThat(c.update("update book_meeting set plan_seq = plan_seq + 1 where meeting_id = ?", brc3.meeting.id)).isZero()
        }
        val now = OffsetDateTime.now(ZoneOffset.UTC)
        assertThatThrownBy {
            AppRoleJdbc.inTransaction(b.id) { c ->
                c.update(
                    "insert into book_meeting (tenant_id, meeting_id, planned_at) values (?, ?, ?)",
                    tenant.id.value,
                    UUID.randomUUID(),
                    now,
                )
            }
        }.isInstanceOf(SQLException::class.java)
        // Nothing is deleted, by anyone.
        assertThatThrownBy {
            AppRoleJdbc.inTransaction(tenant.id) { c -> c.update("delete from book where id = ?", book.id) }
        }.isInstanceOf(SQLException::class.java)
        assertThat(books(brc3.meeting).single { it.id == book.id }.state).isEqualTo(BookState.PENDING)
    }

    @Test
    fun `the guard keeps a book's plan, its states on design E01 §1_3, and a READY book as it is`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val book = books(brc3.meeting).first()

        fun refused(statement: String) =
            assertThatThrownBy { AppRoleJdbc.inTransaction(tenant.id) { c -> c.update(statement, book.id) } }
                .describedAs(statement)
                .isInstanceOf(SQLException::class.java)
        refused("update book set state = 'READY', version = version + 1 where id = ?")
        refused("update book set state = 'COMPILING' where id = ?")
        refused("update book set built_for_revision = 2, version = version + 1 where id = ?")
        refused("update book set content_key = repeat('a', 64), version = version + 1 where id = ?")
        commit("update book set state = 'COMPILING', version = version + 1 where id = ?", book.id)
        refused("update book set state = 'SKIPPED', version = version + 1 where id = ?")
        commit(
            """
            update book set state = 'READY', file_id = ?, file_version_id = ?, sha256 = repeat('b', 64), built_at = now(),
                            version = version + 1 where id = ?
            """.trimIndent(),
            UUID.randomUUID(),
            UUID.randomUUID(),
            book.id,
        )
        refused("update book set pages_done = 1, version = version + 1 where id = ?")
        refused("update book set state = 'SKIPPED', version = version + 1 where id = ?")
    }

    /** [block] and how long it took, in milliseconds. */
    private fun <T> timed(block: () -> T): Pair<T, Long> {
        val started = System.nanoTime()
        val result = block()
        return result to (System.nanoTime() - started) / NANOS_PER_MILLI
    }

    /** The plan of the readers' views (the `UNION ALL` statements), explained, printed and kept with the timings for the log. */
    private fun explain(
        statements: List<String>,
        firstMillis: Long,
        p95: Long,
    ) {
        val unions = statements.filter { "union all" in it.lowercase() }
        assertThat(unions).describedAs("lines and papers, two statements per fifty readers").hasSize(4)
        val plans =
            unions.joinToString("\n\n") { sql ->
                transactions.readInTenant(tenant.id) {
                    tenantDsl.current().fetch("explain (analyze, buffers) $sql").joinToString("\n") { it.get(0, String::class.java) }
                }
            }
        val report =
            "book-plan, ${BookPlanner.MAX_VIEWS + 3} readers: first plan $firstMillis ms (60 books inserted), p95 $p95 ms\n\n$plans"
        println("BookPlanningIT:\n$report")
    }

    private companion object {
        const val TITLE = "Term loan, Delta Textiles"
        const val EXTRA_MEMBERS = 53
        const val PAPERS = 10
        const val RUNS = 10
        const val BUDGET_MS = 300L
        const val NANOS_PER_MILLI = 1_000_000L
    }
}
