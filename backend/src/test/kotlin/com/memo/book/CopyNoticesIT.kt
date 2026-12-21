package com.memo.book

import com.memo.book.compile.BookFixtures
import com.memo.book.notice.CopyNotices
import com.memo.book.store.CopyState
import com.memo.common.context.ActorContext
import com.memo.common.crypto.DataKeys
import com.memo.common.tenant.TenantContext
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.MailOutbox
import com.memo.testsupport.query
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.context.ApplicationEventPublisher
import java.util.UUID
import java.nio.file.Files as NioFiles

/**
 * "Your board book is ready" (E02 T3, design E02 §4.3): with `memo.book.copy-notices` on, each reader is told once per
 * copy, in the app and by email, never with a title, and not the publisher; a retried job tells nobody twice; revision 2
 * tells only the readers whose book changed. E03 T3: on by default, linking to the meeting page with the book open
 * (`?copy=mine`); switched off, nobody is told.
 */
class CopyNoticesIT : BookFixture() {
    @Autowired lateinit var copyNotices: CopyNotices

    @Autowired lateinit var keys: DataKeys

    @Autowired lateinit var events: ApplicationEventPublisher

    private val outbox by lazy { MailOutbox(keys, json) }

    @AfterEach
    fun noticesBack() {
        copyNotices.enabled = true
    }

    /** BRC 3/2026 with canary titles: item 5 restricted to d1 and d2, `director` recused from item 7; compiled. */
    private inner class Brc3 {
        val meeting = meeting()
        val item5 = addItem(meeting, "$CANARY credit facility")
        val item7 = addItem(meeting, "$CANARY term loan")
        val file5 = upload(meeting, "credit.pdf", pdf("Credit text"))

        init {
            change(meeting, item5, ItemChange("$CANARY credit facility", restrictedTo = listOf(d1.id, d2.id)))
            paper(meeting, item5, file5, "$CANARY credit paper")
            paper(meeting, item7, upload(meeting, "delta.pdf", pdf("Delta text")), "$CANARY delta paper")
            publish(meeting)
            declare(director, meeting, item7)
            plan(meeting)
            assertThat(compile(meeting)).isNull()
        }

        fun readers(): Set<UUID> =
            transactions.inTenant(tenant.id) {
                checkNotNull(planner.readers(meeting.id))
                    .byKey.values
                    .flatten()
                    .toSet()
            }
    }

    private fun pdf(marker: String): ByteArray {
        val file = NioFiles.createTempFile("book-paper-", ".pdf")
        try {
            return NioFiles.readAllBytes(BookFixtures.paper(file, 2, marker))
        } finally {
            NioFiles.deleteIfExists(file)
        }
    }

    /** The in-app book-ready notices about [meeting], by user: their parameters as text. */
    private fun told(meeting: MeetingRow): Map<UUID, List<String>> =
        AppRoleJdbc
            .inTransaction(tenant.id) { c ->
                c.query(
                    "select user_id, params::text from notification_item where kind = 'MEETING_BOOK_READY' and link like ? " +
                        "order by created_at",
                    "%${meeting.id}%",
                ) { it.getObject(1, UUID::class.java) to it.getString(2) }
            }.groupBy({ it.first }, { it.second })

    /** The in-app links of the book-ready notices about [meeting], each once. */
    private fun links(meeting: MeetingRow): List<String> =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.query(
                "select distinct link from notification_item where kind = 'MEETING_BOOK_READY' and link like ?",
                "%${meeting.id}%",
            ) { it.getString(1) }
        }

    private fun mails(meeting: MeetingRow) =
        outbox
            .all(
                tenant,
            ).filter { it.template == "BOOK_READY" && it.params["link"].orEmpty().endsWith("/meetings/${meeting.id}?copy=mine") }

    @Test
    fun `each reader is told once of their copy, never with a title and not the publisher, and a retried job tells nobody twice`() {
        // On by default since E03 (`memo.book.copy-notices`).
        assertThat(copyNotices.enabled).isTrue()
        val brc3 = Brc3()
        assertThat(copies(brc3.meeting)).isNull()
        assertThat(links(brc3.meeting)).containsExactly("/meetings/${brc3.meeting.id}?copy=mine")

        // The secretary published the agenda: everyone else who reads the meeting is told.
        val expected = brc3.readers() - secretary.id
        val told = told(brc3.meeting)
        assertThat(told.keys).containsExactlyInAnyOrderElementsOf(expected)
        assertThat(told.values).allSatisfy { assertThat(it).hasSize(1) }
        assertThat(told.values.flatten()).allSatisfy {
            assertThat(it).contains("\"revision\": \"1\"").doesNotContain(CANARY)
        }
        val mails = mails(brc3.meeting)
        val emails = listOf(d1, d2, d3, director, secretary2, chair).associate { it.id to it.account.email }
        assertThat(mails.map { it.to }).doesNotHaveDuplicates().doesNotContain(secretary.account.email)
        assertThat(mails.map { it.to }).containsAll(emails.filterKeys { it in expected }.values)
        assertThat(mails).allSatisfy { assertThat(it.params.values.joinToString()).doesNotContain(CANARY) }

        // The job retried: the same copy announced again tells nobody again.
        val copy = copyOf(director, brc3.meeting)
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-copy") {
                transactions.inTenant(tenant.id) {
                    events.publishEvent(BookCopyReady(tenant.id.value, brc3.meeting.id, copy, director.id, books(brc3.meeting).first().id))
                }
            }
        }
        assertThat(told(brc3.meeting).getValue(director.id)).hasSize(1)
        assertThat(mails(brc3.meeting).count { it.to == director.account.email }).isEqualTo(1)

        // Revision 2 replaces item 5's paper: only the renewed book's readers are told again; d3's book did not change.
        replace(brc3.file5, pdf("Credit text, revised"))
        assertThat(publish(brc3.meeting, "The credit paper was replaced")).isEqualTo(2)
        plan(brc3.meeting)
        assertThat(compile(brc3.meeting)).isNull()
        assertThat(copies(brc3.meeting)).isNull()
        val again = told(brc3.meeting)
        assertThat(again.getValue(d1.id)).hasSize(2)
        assertThat(again.getValue(d1.id).last()).contains("\"revision\": \"2\"")
        assertThat(again.getValue(d3.id)).hasSize(1)
        assertThat(again.getValue(director.id)).hasSize(1)
        assertThat(again.keys).doesNotContain(secretary.id)
    }

    @Test
    fun `with the notices switched off, nobody is told`() {
        copyNotices.enabled = false
        val brc3 = Brc3()
        assertThat(copies(brc3.meeting)).isNull()
        assertThat(copyRows(brc3.meeting)).isNotEmpty().allSatisfy { assertThat(it).isEqualTo(CopyState.READY.name) }
        assertThat(told(brc3.meeting)).isEmpty()
        assertThat(mails(brc3.meeting)).isEmpty()
    }

    private fun copyRows(meeting: MeetingRow): List<String> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .select(BOOK_COPY.STATE)
                .from(BOOK_COPY)
                .where(BOOK_COPY.MEETING_ID.eq(meeting.id))
                .fetch { it.value1()!! }
        }

    private fun copyOf(
        person: com.memo.testsupport.Person,
        meeting: MeetingRow,
    ): UUID =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .select(BOOK_COPY.ID)
                .from(BOOK_COPY)
                .where(BOOK_COPY.MEETING_ID.eq(meeting.id), BOOK_COPY.USER_ID.eq(person.id))
                .fetchSingle()
                .value1()!!
        }

    private companion object {
        const val CANARY = "Zq7Notice"
    }
}
