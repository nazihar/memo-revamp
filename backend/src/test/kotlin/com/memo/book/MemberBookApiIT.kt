package com.memo.book

import com.memo.book.api.BookPolicies
import com.memo.book.compile.BookFixtures
import com.memo.book.copy.CopyCode
import com.memo.book.store.BookState
import com.memo.book.store.CopyBuilds
import com.memo.book.store.CopyState
import com.memo.common.authz.Permission
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.forum.BookPolicy
import com.memo.forum.ForumRole
import com.memo.forum.MemberBookUse
import com.memo.forum.internal.MemberInput
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
import com.memo.testsupport.Person
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID
import java.nio.file.Files as NioFiles

/**
 * The members' board book (E03 T3, design E03 §3, §3.1, §4.3): `mine` from NONE through PREPARING to READY with the copy,
 * its items map (a hidden line's placeholder numbered without its item, an item without papers without a page), what
 * changed (titles from the new book) and the earlier versions; a late declaration turning it PREPARING at once with the
 * withdrawn copy 404; a FAILED copy read as PREPARING; every cell of the matrix for `mine`, a copy's detail and a copy's
 * PDF, with another tenant; one `book.copy.opened` per open and session; a whole fetch that is not the viewer's read audited
 * and limited (E10 C9, L1); and `mine`'s budget with 60 readers.
 */
class MemberBookApiIT : BookFixture() {
    @Autowired lateinit var copyBuilds: CopyBuilds

    @Autowired lateinit var bookPolicies: BookPolicies

    @Autowired lateinit var sqlRecorder: SqlRecorder

    @Autowired lateinit var limiter: RateLimiter

    /**
     * BRC 3/2026: item 5 restricted to d1 and d2 (its title shown to the others), item 6 with the presenter attending,
     * item 7 that `director` is recused from, and item 8 restricted to d1 and d2 with its title hidden and no papers;
     * published, planned and compiled.
     */
    private inner class Brc3 {
        val meeting = meeting()
        val item5 = addItem(meeting, "Credit facility")
        val item6 = addItem(meeting, "Liquidity report")
        val item7 = addItem(meeting, "Term loan, Delta Textiles")
        val item8 = addItem(meeting, HIDDEN_TITLE)
        val file5: UUID
        val base = "/api/v1/meetings/${meeting.id}/book"

        init {
            change(meeting, item5, ItemChange("Credit facility", restrictedTo = listOf(d1.id, d2.id)))
            change(meeting, item6, ItemChange("Liquidity report", attendees = listOf(presenter.id)))
            change(meeting, item8, ItemChange(HIDDEN_TITLE, restrictedTo = listOf(d1.id, d2.id), titleHidden = true))
            file5 = upload(meeting, "credit.pdf", pdf("Credit text"))
            paper(meeting, item5, file5, "Credit paper")
            paper(meeting, item6, upload(meeting, "liquidity.pdf", pdf("Liquidity text", pages = 3)), "Liquidity paper")
            paper(meeting, item7, upload(meeting, "delta.pdf", pdf("Delta text")), "Delta paper")
            publish(meeting)
            declare(director, meeting, item7)
            plan(meeting)
            assertThat(compile(meeting)).isNull()
            assertThat(books(meeting)).allSatisfy { assertThat(it.state).isEqualTo(BookState.READY) }
        }

        fun copied() = also { assertThat(copies(meeting)).isNull() }

        /** Revision 2: item 5's paper replaced, planned, compiled, and the new copies made. */
        fun revised() {
            replace(file5, pdf("Credit text, revised"))
            assertThat(publish(meeting, "The credit paper was replaced")).isEqualTo(2)
            plan(meeting)
            assertThat(compile(meeting)).isNull()
            copied()
        }

        fun mine(person: Person): MvcTestResult = read("$base/mine", person.session)

        fun detail(
            copy: BookCopyRecord,
            person: Person,
        ): MvcTestResult = read("$base/copies/${copy.id}", person.session)

        fun content(
            copy: BookCopyRecord,
            person: Person,
        ): MvcTestResult = read("$base/copies/${copy.id}/content", person.session)
    }

    private fun pdf(
        marker: String,
        pages: Int = 2,
    ): ByteArray {
        val file = NioFiles.createTempFile("book-paper-", ".pdf")
        try {
            return NioFiles.readAllBytes(BookFixtures.paper(file, pages, marker))
        } finally {
            NioFiles.deleteIfExists(file)
        }
    }

    private fun copyRows(meeting: MeetingRow): List<BookCopyRecord> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(BOOK_COPY)
                .where(BOOK_COPY.MEETING_ID.eq(meeting.id))
                .orderBy(BOOK_COPY.ISSUED_AT, BOOK_COPY.ID)
                .fetch()
                .toList()
        }

    /** [person]'s latest READY copy. */
    private fun copyOf(
        person: Person,
        meeting: MeetingRow,
    ): BookCopyRecord = copyRows(meeting).filter { it.userId == person.id && it.state == CopyState.READY.name }.maxBy { it.madeAt!! }

    private fun ranged(
        uri: String,
        session: Cookie,
        range: String,
    ): MvcTestResult =
        mvc
            .get()
            .uri(uri)
            .with(onHost(tenant.slug))
            .cookie(session)
            .header(HttpHeaders.RANGE, range)
            .exchange()

    private fun MvcTestResult.text(): String = Loader.loadPDF(response.contentAsByteArray).use { PDFTextStripper().getText(it) }

    /** The items map's lines by number. */
    private fun JsonNode.byNumber(): Map<String, JsonNode> = this["items"].list().associateBy { it["number"].asString() }

    /** The number [itemId] has in [person]'s book. */
    private fun numberOf(
        person: Person,
        meeting: MeetingRow,
        itemId: UUID,
    ): String =
        planOf(books(meeting).single { it.contentKey == key(person, meeting) }.id)
            .sections
            .flatMap { it.lines }
            .single { it.itemId == itemId }
            .number

    @Test
    fun `mine is NONE before publishing, PREPARING until the copy is made, then READY with the copy, its items map and the policy`() {
        val draft = meeting()
        val none = read("/api/v1/meetings/${draft.id}/book/mine", d3.session)
        assertThat(none).hasStatusOk()
        assertThat(none.json()["state"].asString()).isEqualTo("NONE")
        assertThat(none.json().absent("copy")).isTrue()

        val brc3 = Brc3()
        val preparing = brc3.mine(d3)
        assertThat(preparing).hasStatusOk()
        assertThat(preparing.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(preparing.json()["state"].asString()).isEqualTo("PREPARING")
        assertThat(preparing.json().absent("copy")).isTrue()
        assertThat(preparing.json()["versions"].list()).isEmpty()

        brc3.copied()
        val copy = copyOf(d3, brc3.meeting)
        val ready = brc3.mine(d3)
        assertThat(ready).hasStatusOk()
        val json = ready.json()
        assertThat(json["state"].asString()).isEqualTo("READY")
        assertThat(json["policy"]["members"].asString()).isEqualTo("PRINT")
        assertThat(json["policy"]["idleMinutes"].asInt()).isEqualTo(15)
        assertThat(json["versions"].list()).isEmpty()
        val detail = json["copy"]
        assertThat(detail["copyId"].asString()).isEqualTo(copy.id.toString())
        assertThat(detail["revision"].asInt()).isEqualTo(1)
        assertThat(detail["code"].asString()).isEqualTo(copy.code)
        assertThat(detail["current"].asBoolean()).isTrue()
        assertThat(detail["pages"].asInt()).isEqualTo(books(brc3.meeting).single { it.id == copy.bookId }.pagesTotal)
        assertThat(detail.absent("changes")).describedAs("a first copy").isTrue()

        // d3's items map: item 5 by its title (a placeholder page), item 6 with its three pages, item 8 hidden.
        val lines = detail.byNumber()
        val item5 = lines.getValue(numberOf(d3, brc3.meeting, brc3.item5))
        assertThat(item5["itemId"].asString()).isEqualTo(brc3.item5.toString())
        assertThat(item5["kind"].asString() to item5["pages"].asInt()).isEqualTo("PLACEHOLDER" to 1)
        val item6 = lines.getValue(numberOf(d3, brc3.meeting, brc3.item6))
        assertThat(item6["itemId"].asString()).isEqualTo(brc3.item6.toString())
        assertThat(item6["kind"].asString() to item6["pages"].asInt()).isEqualTo("ITEM" to 3)
        assertThat(item6["firstPage"].asInt()).isGreaterThan(item5["firstPage"].asInt())
        val hidden = lines.getValue(numberOf(d3, brc3.meeting, brc3.item8))
        assertThat(hidden.absent("itemId")).describedAs("a hidden line's placeholder names no item").isTrue()
        assertThat(hidden["kind"].asString() to hidden["pages"].asInt()).isEqualTo("PLACEHOLDER" to 1)
        assertThat(ready.response.contentAsString).doesNotContain(HIDDEN_TITLE, brc3.item8.toString())

        // d1 reads item 8 in full: an item without papers has no page in the book.
        val ofD1 =
            brc3
                .mine(d1)
                .json()["copy"]
                .byNumber()
                .getValue(numberOf(d1, brc3.meeting, brc3.item8))
        assertThat(ofD1["itemId"].asString()).isEqualTo(brc3.item8.toString())
        assertThat(ofD1["kind"].asString() to ofD1["pages"].asInt()).isEqualTo("ITEM" to 0)
        assertThat(ofD1.absent("firstPage")).isTrue()

        // Their copy's detail is the same copy; its PDF opens, marked with their code.
        val own = brc3.detail(copy, d3)
        assertThat(own).hasStatusOk()
        assertThat(own.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(own.json()).isEqualTo(detail)
        val content = brc3.content(copy, d3)
        assertThat(content).hasStatusOk()
        assertThat(content.text()).contains("Copy ${copy.code}").doesNotContain("Credit text")
    }

    @Test
    fun `after revision 2 mine names the new copy and what changed with its title, and the earlier version is listed and opens`() {
        val brc3 = Brc3().copied()
        val older = copyOf(d1, brc3.meeting)
        val unchanged = copyOf(d3, brc3.meeting)
        brc3.revised()
        val current = copyOf(d1, brc3.meeting)
        assertThat(current.id).isNotEqualTo(older.id)

        val json = brc3.mine(d1).json()
        assertThat(json["state"].asString()).isEqualTo("READY")
        assertThat(json["copy"]["copyId"].asString()).isEqualTo(current.id.toString())
        assertThat(json["copy"]["revision"].asInt()).isEqualTo(2)
        val changes = json["copy"]["changes"]
        assertThat(changes["fromRevision"].asInt()).isEqualTo(1)
        assertThat(changes["removed"].asInt()).isZero()
        assertThat(changes["details"].asBoolean()).isFalse()
        val line = changes["items"].list().single()
        assertThat(line["itemId"].asString()).isEqualTo(brc3.item5.toString())
        assertThat(line["title"].asString()).isEqualTo("Credit facility")
        assertThat(line["flags"].list().map { it.asString() }).containsExactly("PAPER_REPLACED")
        val item5 = json["copy"].byNumber().getValue(line["number"].asString())
        assertThat(line["firstPage"].asInt()).isEqualTo(item5["firstPage"].asInt())

        val versions = json["versions"].list()
        assertThat(versions.map { it["copyId"].asString() }).containsExactly(older.id.toString())
        assertThat(versions.single()["revision"].asInt()).isEqualTo(1)
        val earlier = brc3.detail(older, d1)
        assertThat(earlier).hasStatusOk()
        assertThat(earlier.json()["current"].asBoolean()).isFalse()
        assertThat(earlier.json()["revision"].asInt()).isEqualTo(1)
        assertThat(brc3.content(older, d1)).hasStatusOk()

        // d3's book did not change: the same copy, nothing earlier.
        val ofD3 = brc3.mine(d3).json()
        assertThat(ofD3["copy"]["copyId"].asString()).isEqualTo(unchanged.id.toString())
        assertThat(ofD3["versions"].list()).isEmpty()
    }

    @Test
    fun `a declaration on an item of their book turns mine PREPARING at once and the old copy 404, until the new copy is made`() {
        val brc3 = Brc3().copied()
        val before = copyOf(d3, brc3.meeting)
        assertThat(brc3.content(before, d3)).hasStatusOk()

        declare(d3, brc3.meeting, brc3.item6)
        val preparing = brc3.mine(d3).json()
        assertThat(preparing["state"].asString()).isEqualTo("PREPARING")
        assertThat(preparing.absent("copy")).isTrue()
        assertThat(preparing["versions"].list()).describedAs("the old copy holds item 6's papers").isEmpty()
        assertThat(brc3.detail(before, d3)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(brc3.content(before, d3)).hasStatus(HttpStatus.NOT_FOUND)

        plan(brc3.meeting)
        assertThat(compile(brc3.meeting)).isNull()
        brc3.copied()
        val ready = brc3.mine(d3).json()
        assertThat(ready["state"].asString()).isEqualTo("READY")
        val after = copyOf(d3, brc3.meeting)
        assertThat(ready["copy"]["copyId"].asString()).isEqualTo(after.id.toString())
        // Their recused line: a placeholder with its item, as their agenda shows it.
        val item6 = ready["copy"].byNumber().getValue(numberOf(d3, brc3.meeting, brc3.item6))
        assertThat(item6["itemId"].asString()).isEqualTo(brc3.item6.toString())
        assertThat(item6["kind"].asString()).isEqualTo("PLACEHOLDER")
        assertThat(brc3.content(after, d3).text()).doesNotContain("Liquidity text")
        assertThat(brc3.content(before, d3)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `a FAILED copy reads PREPARING to its member, who is never told of the failure`() {
        val brc3 = Brc3()
        issue(brc3.meeting)
        val failed = copyRows(brc3.meeting).first { it.userId == d3.id }
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-copy") {
                transactions.inTenant(tenant.id) {
                    check(copyBuilds.start(failed.id, failed.version!!, CopyCode.random().value, Instant.now()))
                    check(copyBuilds.move(failed.id, failed.version!! + 1, CopyState.MAKING, CopyState.FAILED, 6, "GAVE_UP"))
                }
            }
        }
        assertThat(makeCopies(brc3.meeting)).isNull()
        val mine = brc3.mine(d3)
        assertThat(mine.json()["state"].asString()).isEqualTo("PREPARING")
        assertThat(mine.response.contentAsString).doesNotContain("FAILED", "GAVE_UP")
        assertThat(brc3.mine(d1).json()["state"].asString()).isEqualTo("READY")
    }

    @Test
    fun `every cell of the matrix - own copies open, anyone else's 404, officers as E02, outsiders and another tenant 404`() {
        val brc3 = Brc3().copied()
        val ofD1 = copyOf(d1, brc3.meeting)
        val ofD3 = copyOf(d3, brc3.meeting)
        val ofDirector = copyOf(director, brc3.meeting)

        // A member, the guest, the item attendee and the vice-chair while a chair is in office: their own book and copy.
        listOf(d3, guest, presenter, vice, director).forEach { person ->
            val mine = brc3.mine(person)
            assertThat(mine).describedAs("mine of ${person.id}").hasStatusOk()
            assertThat(mine.json()["state"].asString()).isEqualTo("READY")
            val own = copyOf(person, brc3.meeting)
            assertThat(mine.json()["copy"]["copyId"].asString()).isEqualTo(own.id.toString())
            assertThat(brc3.detail(own, person)).hasStatusOk()
            assertThat(ranged("${brc3.base}/copies/${own.id}/content", person.session, "bytes=0-1023"))
                .describedAs("the first range of ${person.id}'s copy")
                .hasStatus(HttpStatus.PARTIAL_CONTENT)
            // Anyone else's copy: 404, the detail and the PDF.
            copyRows(brc3.meeting).filter { it.userId != person.id && it.state == CopyState.READY.name }.forEach { other ->
                assertThat(brc3.detail(other, person)).describedAs("${other.id} to ${person.id}").hasStatus(HttpStatus.NOT_FOUND)
                assertThat(brc3.content(other, person)).describedAs("${other.id} to ${person.id}").hasStatus(HttpStatus.NOT_FOUND)
            }
        }
        // The recused member's copy has no item 7 papers; their mine names no item 7 text.
        assertThat(brc3.content(ofDirector, director).text()).doesNotContain("Delta text")

        // Officers: their own book, and someone's copy's detail as E02 lets them open it.
        listOf(secretary, chair).forEach { officer ->
            assertThat(brc3.mine(officer).json()["copy"]["copyId"].asString()).isEqualTo(copyOf(officer, brc3.meeting).id.toString())
            val someone = brc3.detail(ofDirector, officer)
            assertThat(someone).hasStatusOk()
            assertThat(someone.json()["current"].asBoolean()).isTrue()
            assertThat(brc3.content(ofDirector, officer)).hasStatusOk()
        }
        // forums.manage without a seat: no book of their own, someone's copy as E02.
        val manager = person(clearance = 1)
        asUser(admin) { access.grantCustom(manager.id, "Committee administration", setOf(Permission.FORUMS_MANAGE)) }
        assertThat(brc3.mine(manager).json()["state"].asString()).isEqualTo("NONE")
        assertThat(brc3.detail(ofD3, manager)).hasStatusOk()
        // A secretary recused from an item: nobody else's copy.
        declare(secretary2, brc3.meeting, brc3.item7)
        assertThat(brc3.detail(ofD3, secretary2)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(brc3.content(ofD3, secretary2)).hasStatus(HttpStatus.NOT_FOUND)

        // forum.read without a seat: no book (or not the meeting at all); an outsider: 404; no copy for either.
        val ofAuditor = brc3.mine(auditor)
        assertThat(ofAuditor.response.status).isIn(200, 404)
        if (ofAuditor.response.status == 200) assertThat(ofAuditor.json()["state"].asString()).isEqualTo("NONE")
        assertThat(brc3.mine(outsider)).hasStatus(HttpStatus.NOT_FOUND)
        listOf(auditor, outsider).forEach { person ->
            listOf(ofD1, ofD3).forEach { copy ->
                assertThat(brc3.detail(copy, person)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(brc3.content(copy, person)).hasStatus(HttpStatus.NOT_FOUND)
            }
        }
        // A copy id that is not one, and another meeting's copy: 404.
        assertThat(read("${brc3.base}/copies/${UUID.randomUUID()}", d3.session)).hasStatus(HttpStatus.NOT_FOUND)
        val other = meeting()
        assertThat(read("/api/v1/meetings/${other.id}/book/copies/${ofD3.id}", d3.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/meetings/${other.id}/book/copies/${ofD3.id}/content", d3.session)).hasStatus(HttpStatus.NOT_FOUND)

        // Someone of another tenant, on their own host.
        anotherTenantGets404(listOf("${brc3.base}/mine", "${brc3.base}/copies/${ofD3.id}", "${brc3.base}/copies/${ofD3.id}/content"))
    }

    private fun anotherTenantGets404(uris: List<String>) {
        val b = registry.aTestTenant(transactions, settings, "memberbookb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, b, password)
        val session = mvc.signIn(b, intruder.email, password)
        uris.forEach { uri ->
            assertThat(
                mvc
                    .get()
                    .uri(uri)
                    .with(onHost(b.slug))
                    .cookie(session)
                    .exchange(),
            ).describedAs(uri).hasStatus(HttpStatus.NOT_FOUND)
        }
    }

    @Test
    fun `a member's open is audited once per session as book copy opened, whatever ranges follow`() {
        val password = aPassword()
        val account = accounts.anActiveUser(transactions, tenant, password)
        asUser(admin) { members.add(brc, MemberInput(userId = account.id.value, role = ForumRole.MEMBER)) }
        val first = mvc.signIn(tenant, account.email, password)
        val brc3 = Brc3().copied()
        val copy = copyRows(brc3.meeting).single { it.userId == account.id.value && it.state == CopyState.READY.name }
        val uri = "${brc3.base}/copies/${copy.id}/content"

        assertThat(ranged(uri, first, "bytes=0-1023")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(ranged(uri, first, "bytes=1024-2047")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(read(uri, first)).hasStatusOk()
        val opened = { Audit.entries(tenant.id).filter { it.action == "book.copy.opened" && it.objectId == copy.id.toString() } }
        assertThat(opened()).hasSize(1)
        assertThat(opened().single().actorId).isEqualTo(account.id.value.toString())
        assertThat(opened().single().canonical).contains(account.id.value.toString(), copy.code).doesNotContain("Credit facility")
        // The detail and mine are not opens.
        assertThat(read("${brc3.base}/copies/${copy.id}", first)).hasStatusOk()
        assertThat(read("${brc3.base}/mine", first)).hasStatusOk()
        assertThat(opened()).hasSize(1)

        // A new session opens it again: a second entry.
        val second = mvc.signIn(tenant, account.email, password)
        assertThat(ranged(uri, second, "bytes=0-1023")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(opened()).hasSize(2)
    }

    @Test
    fun `a whole fetch that is not the viewer's read is audited as book copy fetched, 20 an hour (E10 C9, L1)`() {
        val brc3 = Brc3().copied()
        val copy = copyOf(d3, brc3.meeting)
        val uri = "${brc3.base}/copies/${copy.id}/content"
        val fetched = { Audit.entries(tenant.id).filter { it.action == "book.copy.fetched" && it.objectId == copy.id.toString() } }
        val viewer = mapOf("Sec-Fetch-Dest" to "empty", "Sec-Fetch-Mode" to "cors", "Sec-Fetch-Site" to "same-origin")
        val navigation = mapOf("Sec-Fetch-Dest" to "document", "Sec-Fetch-Mode" to "navigate", "Sec-Fetch-Site" to "none")

        // The viewer's reads: PDF.js's first request (no range) and its ranges, each a page's own fetch; a range that does
        // not start at byte 0 from anyone. Never counted.
        assertThat(fetch(uri, d3.session, viewer + ("Range" to "bytes=0-1023"))).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(fetch(uri, d3.session, viewer)).hasStatusOk()
        assertThat(fetch(uri, d3.session, viewer + ("Sec-Fetch-Mode" to "same-origin"))).hasStatusOk()
        assertThat(ranged(uri, d3.session, "bytes=1024-2047")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(fetched()).isEmpty()

        // Whole fetches, each audited with the code: the address opened in the browser; a script with no fetch headers;
        // `bytes=0-`; curl's or a download manager's first segment, `bytes=0-1048575` with no fetch headers (the close
        // review's S1); a navigation asking for two ranges from byte 0.
        assertThat(fetch(uri, d3.session, navigation)).hasStatusOk()
        assertThat(read(uri, d3.session)).hasStatusOk()
        assertThat(ranged(uri, d3.session, "bytes=0-")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(ranged(uri, d3.session, "bytes=0-1048575")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        // Two ranges are answered with the whole file here (200); counted either way.
        assertThat(fetch(uri, d3.session, navigation + ("Range" to "bytes=0-10,11-"))).hasStatus2xxSuccessful()
        assertThat(fetched()).hasSize(5).allSatisfy {
            assertThat(it.actorId).isEqualTo(d3.id.toString())
            assertThat(it.canonical).contains(copy.code, d3.id.toString()).doesNotContain("Credit facility")
        }

        // Past the limit: a navigation is refused with 429 before a byte, and nothing recorded. The viewer's reads still
        // read; a client with no fetch metadata is audited, never refused (S2).
        do {
            val taken = runCatching { limiter.consume(RateLimit.BOOK_FETCH_PER_USER, "${tenant.id}:${d3.id}") }.isSuccess
        } while (taken)
        val refused = fetch(uri, d3.session, navigation)
        assertThat(refused).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
        assertThat(refused.response.getHeader(HttpHeaders.RETRY_AFTER)).isNotNull()
        assertThat(fetched()).hasSize(5)
        assertThat(fetch(uri, d3.session, viewer + ("Range" to "bytes=1024-2047"))).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(fetch(uri, d3.session, viewer)).hasStatusOk()
        assertThat(read(uri, d3.session)).hasStatusOk()
        assertThat(fetched()).hasSize(6)
    }

    @Test
    fun `a client that sends no fetch metadata is audited on every whole open, never limited (the close review's S2)`() {
        val brc3 = Brc3().copied()
        val copy = copyOf(d2, brc3.meeting)
        val uri = "${brc3.base}/copies/${copy.id}/content"
        repeat(25) { assertThat(read(uri, d2.session)).describedAs("open %d", it + 1).hasStatusOk() }
        assertThat(
            Audit.entries(tenant.id).filter { it.action == "book.copy.fetched" && it.objectId == copy.id.toString() },
        ).hasSize(25).allSatisfy { assertThat(it.actorId).isEqualTo(d2.id.toString()) }
    }

    private fun fetch(
        uri: String,
        session: Cookie,
        headers: Map<String, String>,
    ): MvcTestResult =
        mvc
            .get()
            .uri(uri)
            .with(onHost(tenant.slug))
            .cookie(session)
            .headers { h -> headers.forEach { (name, value) -> h.add(name, value) } }
            .exchange()

    @Test
    fun `a meeting whose policy cannot be read is read only - the policy fails closed, not open to PRINT`() {
        // PR #409 security review L5: the default for a version without a `book` stays PRINT; one that cannot be read at all
        // (no such meeting, or its committee's version gone) gives nothing but reading.
        val policy = transactions.inTenant(tenant.id) { bookPolicies.of(UUID.randomUUID()) }
        assertThat(policy.members).isEqualTo(MemberBookUse.READ_ONLY)
        assertThat(policy.idleMinutes).isEqualTo(BookPolicy.DEFAULT_IDLE_MINUTES)
        val created = meeting()
        assertThat(transactions.inTenant(tenant.id) { bookPolicies.of(created.id) }.members).isEqualTo(MemberBookUse.PRINT)
    }

    @Test
    fun `mine answers within its budget with 60 readers, in a bounded number of statements`() {
        repeat(EXTRA_MEMBERS) {
            val user = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
            asUser(admin) { members.add(brc, MemberInput(userId = user, role = ForumRole.MEMBER)) }
        }
        val brc3 = Brc3().copied()
        brc3.revised()
        assertThat(copyRows(brc3.meeting).map { it.userId }.toSet().size).isGreaterThanOrEqualTo(MIN_READERS)
        assertThat(brc3.mine(d1).json()["versions"].list()).hasSize(1)

        val (_, statements) = sqlRecorder.record { assertThat(brc3.mine(d1)).hasStatusOk() }
        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(brc3.mine(d1)).hasStatusOk() }
        println("MemberBookApiIT budget: mine with 60 readers p95 $p95 ms, ${statements.size} statements")
        // Design §5: 150 ms, held to twice the budget as the other performance checks of the normal suite (testsupport/Latency).
        assertThat(p95).isLessThan(2 * BUDGET_MS)
        // The statements do not grow with the readers (one person's view; see log/T03.md for the design's 6).
        assertThat(statements).describedAs("statements of mine").hasSizeLessThanOrEqualTo(MAX_STATEMENTS)
    }

    private companion object {
        const val HIDDEN_TITLE = "Zq7Hidden matter"
        const val EXTRA_MEMBERS = 53
        const val MIN_READERS = 60
        const val WARM_UP = 5
        const val RUNS = 20
        const val BUDGET_MS = 150L

        /**
         * 21 measured in T3: the meeting module's 404 (5), the latest revision (6), the reader's view (5), the levels, and the
         * book's own reads (5). The design's 6 counted the view as one statement (log/T03.md). T2's pinned policy adds 2: the
         * meeting, and its committee's type version (one join).
         */
        const val MAX_STATEMENTS = 23
    }
}
