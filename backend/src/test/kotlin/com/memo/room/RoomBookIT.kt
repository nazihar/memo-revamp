package com.memo.room

import com.memo.book.compile.BookPlan
import com.memo.book.copy.CopyPlanner
import com.memo.book.copy.CopyRuns
import com.memo.book.copy.CopyScheduler
import com.memo.book.job.BookCompileScheduler
import com.memo.book.job.BookRuns
import com.memo.book.plan.BookPlanScheduler
import com.memo.book.plan.BookPlanner
import com.memo.book.store.BookStore
import com.memo.common.context.ActorContext
import com.memo.common.crypto.DataKeys
import com.memo.common.tenant.TenantContext
import com.memo.jooq.tables.references.BOOK
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.MailOutbox
import com.memo.testsupport.Person
import com.memo.testsupport.query
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.util.UUID

/**
 * A review room's board book (Phase 5 E09 T3 seams, design §2 and §4; ADR-0083): its readers are its current invitees
 * while it is open and its officers always, so an invitee removed or a room closed plans no book or copy for them and
 * serves them none; its cover reads "Review room · Closes …" and carries its kind, which a meeting's never does (their
 * keys do not change); a room's first copy tells nobody (the opening notice does), a copy that only moved the closing
 * time neither, and a copy with changed papers tells its reader in the room's words, never with a title. An invitee who is
 * not an officer may share notes with the room's officers only. Books are planned, compiled and copied by hand, as the
 * book tests do.
 */
class RoomBookIT : RoomFixture() {
    @Autowired lateinit var planner: BookPlanner

    @Autowired lateinit var bookStore: BookStore

    @Autowired lateinit var planScheduler: BookPlanScheduler

    @Autowired lateinit var compileScheduler: BookCompileScheduler

    @Autowired lateinit var copyScheduler: CopyScheduler

    @Autowired lateinit var runs: BookRuns

    @Autowired lateinit var copyPlanner: CopyPlanner

    @Autowired lateinit var copyRuns: CopyRuns

    @Autowired lateinit var keys: DataKeys

    private val outbox by lazy { MailOutbox(keys, json) }

    @BeforeEach
    fun booksByHand() {
        planScheduler.jobs = false
        compileScheduler.jobs = false
        copyScheduler.jobs = false
    }

    @AfterEach
    fun booksBack() {
        planScheduler.jobs = false
        compileScheduler.jobs = false
        copyScheduler.jobs = false
    }

    @Test
    fun `an open room's readers are its invitees and officers, its cover says so, and a closed room is its officers' only`() {
        val (room) = openRoom(CREDIT, invitees = listOf(d1, d2))
        books(room)
        assertThat(readers(room)).containsExactlyInAnyOrder(secretary.id, chair.id, d1.id, d2.id)
        // The cover: the room's kind and "Review room · Closes …" in place of the mode, no place; never a meeting's mode.
        val cover = plans(room).map { it.cover }.distinct().single()
        assertThat(cover.kind).isEqualTo("REVIEW")
        assertThat(cover.mode).startsWith("Review room · Closes ").endsWith("($DHAKA)")
        assertThat(cover.place).isNull()
        assertThat(cover.label).isEqualTo(row(room.id).label)
        // Each invitee reads their own copy of the matter; a committee member not invited has no book and no room.
        listOf(d1, d2).forEach { assertThat(mine(it, room).json()["state"].asString()).isEqualTo("READY") }
        assertThat(mine(d3, room)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(keyOf(d3, room)).isNull()
        val copyOfD2 = copyId(d2, room)
        assertThat(read("/api/v1/meetings/${room.id}/book/copies/$copyOfD2/content", d2.session)).hasStatusOk()

        // Invited while open: d3 joins the readers and gets a copy; removed: d2 leaves them, and their copy is not served.
        assertThat(invite(room, d3)).hasStatusOk()
        assertThat(uninvite(room, d2)).hasStatusOk()
        books(room)
        assertThat(readers(room)).containsExactlyInAnyOrder(secretary.id, chair.id, d1.id, d3.id)
        assertThat(mine(d3, room).json()["state"].asString()).isEqualTo("READY")
        assertThat(mine(d2, room)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/meetings/${room.id}/book/copies/$copyOfD2/content", d2.session)).hasStatus(HttpStatus.NOT_FOUND)

        // Closed: the readers are the officers; the invitees' books, copies and notes are gone, the officers keep theirs.
        val copyOfD1 = copyId(d1, room)
        assertThat(roomAction("close-room", room)).hasStatusOk()
        val closed = row(room.id)
        books(closed)
        assertThat(readers(closed)).containsExactlyInAnyOrder(secretary.id, chair.id)
        listOf(d1, d3).forEach { person ->
            assertThat(mine(person, closed)).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(read("/api/v1/meetings/${room.id}/book/annotations/recipients", person.session)).hasStatus(HttpStatus.NOT_FOUND)
        }
        assertThat(read("/api/v1/meetings/${room.id}/book/copies/$copyOfD1/content", d1.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(mine(secretary, closed).json()["state"].asString()).isEqualTo("READY")
    }

    @Test
    fun `a meeting's book keeps its key, its cover with no kind and its mode printed`() {
        val meeting = meeting()
        val item = addItem(meeting, CREDIT)
        paper(meeting, item, upload(meeting, "credit.pdf"))
        publish(meeting)
        plan(meeting)
        val plans = plans(meeting)
        assertThat(plans).isNotEmpty()
        plans.forEach { plan ->
            assertThat(plan.cover.kind).isNull()
            assertThat(plan.cover.mode).isEqualTo("In person")
            assertThat(json.readTree(plan.canonical())["cover"].has("kind")).isFalse()
        }
    }

    @Test
    fun `a room's first copies tell nobody, a moved closing time neither, and changed papers tell the readers in the room's words`() {
        val (room, matters) = openRoom(CREDIT, invitees = listOf(d1, d2))
        books(room)
        val everyone = listOf(secretary, chair, d1, d2)
        // The opening notice told the invitees; no copy notice for anyone's first copy.
        assertThat(everyone.map { notified(it, BOOK_READY) + notified(it, PAPERS_CHANGED) }).containsOnly(0L)
        // Invited while open: the opening notice, and no copy notice for their first copy either.
        assertThat(invite(room, d3)).hasStatusOk()
        books(room)
        assertThat(copyId(d3, room)).isNotNull()
        assertThat(notified(d3, "MEETING_ROOM_OPENED")).isEqualTo(1L)
        assertThat(notified(d3, PAPERS_CHANGED) + notified(d3, BOOK_READY)).isZero()

        // Extended: every reader's book has a new cover and a new copy; the extension notice tells the invitees, no copy notice.
        val before = copyId(d1, row(room.id))
        assertThat(roomAction("extend-room", room, """{"closesAt":"${closes(5)}"}""")).hasStatusOk()
        books(row(room.id))
        assertThat(copyId(d1, row(room.id))).isNotEqualTo(before)
        assertThat(plans(row(room.id)).map { it.cover.endsAt }).contains(row(room.id).endsAt)
        assertThat((everyone + d3).map { notified(it, BOOK_READY) + notified(it, PAPERS_CHANGED) }).containsOnly(0L)

        // A paper added while open (revision 2): the readers but the publisher are told once, in the room's words.
        paper(row(room.id), matters.single(), upload(row(room.id), "addendum.pdf"))
        asUser(secretary.account) { publisher.publish(room.id, version(row(room.id)), "An addendum to the proposal", true) }
        // Published with a notice: a room's readers are not told in the meeting's words (the copy notice tells them).
        assertThat(send(row(room.id), 2)).isZero()
        assertThat(listOf(chair, d1, d2, d3).map { notified(it, "MEETING_AGENDA_CHANGED") }).containsOnly(0L)
        books(row(room.id))
        listOf(chair, d1, d2, d3).forEach { assertThat(notified(it, PAPERS_CHANGED)).describedAs("${it.id}").isEqualTo(1L) }
        assertThat(notified(secretary, PAPERS_CHANGED)).isZero()
        assertThat((everyone + d3).map { notified(it, BOOK_READY) }).containsOnly(0L)
        val label = checkNotNull(row(room.id).label)
        val inApp = noticeParams(d1, PAPERS_CHANGED).single()
        assertThat(inApp).contains(label, "\"revision\": \"2\"", DHAKA).doesNotContain(CREDIT, ROOM, "addendum")
        val mails = outbox.all(tenant).filter { it.template == "ROOM_PAPERS_CHANGED" }
        assertThat(mails.map { it.to }).containsExactlyInAnyOrder(chair.account.email, d1.account.email, d2.account.email, d3.account.email)
        assertThat(mails).allSatisfy { mail ->
            assertThat(mail.params["room"]).isEqualTo(label)
            assertThat(mail.params["link"]).endsWith("/meetings/${room.id}?copy=mine")
            assertThat(mail.params.values.joinToString()).doesNotContain(CREDIT, ROOM, "addendum")
        }
        // The copies are claimed: making them again tells nobody twice.
        books(row(room.id))
        assertThat(notified(d1, PAPERS_CHANGED)).isEqualTo(1L)
    }

    @Test
    fun `an invitee may share notes with the room's officers only, and its officers with every reader`() {
        val (room) = openRoom(CREDIT, invitees = listOf(d1, d2))
        books(room)
        assertThat(recipients(d1, room)).containsExactlyInAnyOrder(secretary.id, chair.id)
        assertThat(recipients(secretary, room)).containsExactlyInAnyOrder(chair.id, d1.id, d2.id)
        // A member who is not invited does not see the room at all.
        assertThat(read("/api/v1/meetings/${room.id}/book/annotations/recipients", d3.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    /** Whom [person] may name on a note in [room]'s book, by id; the secretary flag is true for an invitee. */
    private fun recipients(
        person: Person,
        room: MeetingRow,
    ): Set<UUID> {
        val answer = read("/api/v1/meetings/${room.id}/book/annotations/recipients", person.session)
        assertThat(answer).hasStatusOk()
        if (person != secretary) assertThat(answer.json()["secretary"].asBoolean()).isTrue()
        return answer
            .json()["members"]
            .list()
            .map { UUID.fromString(it["userId"].asString()) }
            .toSet()
    }

    /** Plans, compiles, issues and makes [room]'s books and copies, as the jobs would (the system, the tenant bound). */
    private fun books(room: MeetingRow) {
        plan(room)
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-compile") { runs.run(room.id, seqs(room).first) }
            ActorContext.asSystem("book-plan") { transactions.inTenant(tenant.id) { copyPlanner.issue(room.id) } }
            ActorContext.asSystem("book-copy") { copyRuns.run(room.id, seqs(room).second) }
        }
    }

    private fun plan(meeting: MeetingRow) {
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-plan") { transactions.inTenant(tenant.id) { planner.plan(meeting.id) } }
        }
    }

    /** [meeting]'s plan and copy sequences. */
    private fun seqs(meeting: MeetingRow): Pair<Int, Int> =
        transactions.inTenant(tenant.id) { checkNotNull(bookStore.meeting(meeting.id)).let { it.planSeq to it.copySeq } }

    /** [meeting]'s readers now, by the book plan. */
    private fun readers(meeting: MeetingRow): Set<UUID> =
        transactions.inTenant(tenant.id) {
            planner
                .readers(meeting.id)
                ?.byKey
                ?.values
                ?.flatten()
                .orEmpty()
                .toSet()
        }

    private fun keyOf(
        person: Person,
        meeting: MeetingRow,
    ): String? = transactions.inTenant(tenant.id) { planner.readerOf(meeting.id, person.id)?.key }

    /** The plans of [meeting]'s books that are wanted now (not skipped). */
    private fun plans(meeting: MeetingRow): List<BookPlan> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .select(BOOK.PLAN)
                .from(BOOK)
                .where(BOOK.MEETING_ID.eq(meeting.id), BOOK.STATE.ne("SKIPPED"))
                .fetch { BookPlan.parse(it.value1()!!.data()) }
        }

    private fun mine(
        person: Person,
        meeting: MeetingRow,
    ): MvcTestResult = read("/api/v1/meetings/${meeting.id}/book/mine", person.session)

    /** [person]'s current copy of [meeting]'s book, by its own book endpoint. */
    private fun copyId(
        person: Person,
        meeting: MeetingRow,
    ): UUID {
        val answer = mine(person, meeting)
        assertThat(answer).hasStatusOk()
        return UUID.fromString(answer.json()["copy"]["copyId"].asString())
    }

    /** The parameters of [person]'s in-app notices of [kind], as text. */
    private fun noticeParams(
        person: Person,
        kind: String,
    ): List<String> =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.query("select params::text from notification_item where user_id = ? and kind = ?", person.id, kind) { it.getString(1) }
        }

    private companion object {
        const val BOOK_READY = "MEETING_BOOK_READY"
        const val PAPERS_CHANGED = "MEETING_ROOM_PAPERS_CHANGED"
    }
}
