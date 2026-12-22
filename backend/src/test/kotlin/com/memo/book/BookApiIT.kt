package com.memo.book

import com.memo.book.compile.BookFixtures
import com.memo.book.job.PaperFetcher
import com.memo.book.store.BookBuilds
import com.memo.book.store.BookState
import com.memo.common.authz.Permission
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
import com.memo.testsupport.Person
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.ageSessionFactors
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.nio.file.Path
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.nio.file.Files as NioFiles

/**
 * The officers' board book API (E01 T4, design E01 §4, §4.1): the status during and after a compile, opening someone's
 * book with ranges and its audit, a recused secretary's counts only, every cell of the authorisation matrix (the
 * secretary, the chair, `forums.manage`; the vice-chair while a chair is in office, a member, a guest, an item attendee, `forum.read`,
 * an outsider and another tenant 404), compile again with its 409, idempotency key and rate limit, and a late
 * declaration that withdraws a reader's book, and an officer's own, at once.
 */
class BookApiIT : BookFixture() {
    @Autowired lateinit var builds: BookBuilds

    @Autowired lateinit var sqlRecorder: SqlRecorder

    /**
     * BRC 3/2026 as the acceptance criteria have it: item 5 restricted to d1 and d2, `director` recused from item 7, the
     * presenter attending item 6; every paper with its own text.
     */
    private inner class Brc3 {
        val meeting = meeting()
        val item5 = addItem(meeting, "Credit facility")
        val item6 = addItem(meeting, "Liquidity report")
        val item7 = addItem(meeting, "Term loan, Delta Textiles")

        init {
            change(meeting, item5, ItemChange("Credit facility", restrictedTo = listOf(d1.id, d2.id)))
            change(meeting, item6, ItemChange("Liquidity report", attendees = listOf(presenter.id)))
            paper(meeting, item5, upload(meeting, "credit.pdf", pdf("Credit text")), "Credit paper")
            paper(meeting, item6, upload(meeting, "liquidity.pdf", pdf("Liquidity text", pages = 3)), "Liquidity paper")
            paper(meeting, item7, upload(meeting, "delta.pdf", pdf("Delta text")), "Delta paper")
            publish(meeting)
            declare(director, meeting, item7)
        }

        val base = "/api/v1/meetings/${meeting.id}/book"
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

    private fun ready(brc3: Brc3) {
        plan(brc3.meeting)
        assertThat(compile(brc3.meeting)).isNull()
        assertThat(books(brc3.meeting).map { it.state }).containsOnly(BookState.READY)
    }

    private fun bookOf(
        person: Person,
        meeting: MeetingRow,
    ): UUID = books(meeting).single { it.contentKey == key(person, meeting) }.id

    private fun compileAgain(
        brc3: Brc3,
        person: Person,
        key: String = UUID.randomUUID().toString(),
    ) = send(HttpMethod.POST, "${brc3.base}/compile", person, "{}", mapOf("Idempotency-Key" to key))

    private fun ranged(
        uri: String,
        person: Person,
        range: String,
    ): MvcTestResult =
        mvc
            .get()
            .uri(uri)
            .with(onHost(tenant.slug))
            .cookie(person.session)
            .header(HttpHeaders.RANGE, range)
            .exchange()

    @Test
    fun `during a compile the secretary reads COMPILING with progress below the total, three books and their readers`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val gate = CountDownLatch(1)
        val entered = CountDownLatch(1)
        builder.fetcher =
            object : PaperFetcher {
                override fun waiting(versionIds: Collection<UUID>) = renditionFetcher.waiting(versionIds)

                override fun fetch(
                    versionId: UUID,
                    target: Path,
                ): Boolean {
                    entered.countDown()
                    gate.await(1, TimeUnit.MINUTES)
                    return renditionFetcher.fetch(versionId, target)
                }
            }
        val pool = Executors.newSingleThreadExecutor()
        try {
            val run = pool.submit<Duration?> { compile(brc3.meeting) }
            assertThat(entered.await(1, TimeUnit.MINUTES)).isTrue()

            val during = read(brc3.base, secretary.session)
            assertThat(during).hasStatusOk()
            val json = during.json()
            assertThat(json["state"].asString()).isEqualTo("COMPILING")
            assertThat(json["pagesDone"].asInt()).isLessThan(json["pagesTotal"].asInt())
            assertThat(json["revision"].asInt()).isEqualTo(1)
            val rows = json["books"].list()
            // One book per view: the officers', d1 and d2's (item 5 in full), the members', director's, and so on.
            assertThat(rows).hasSize(books(brc3.meeting).size).hasSizeGreaterThanOrEqualTo(3)
            assertThat(rows.map { it["state"].asString() }).contains("COMPILING")
            // Every reader in one book only, and counted.
            val readerIds = rows.flatMap { row -> row["readerIds"].list().map { it.asString() } }
            assertThat(rows.sumOf { it["readers"].asInt() }).isEqualTo(readerIds.size)
            assertThat(readerIds).doesNotHaveDuplicates()
            assertThat(readerIds).contains(director.id.toString(), d1.id.toString(), secretary.id.toString(), presenter.id.toString())
            assertThat(json["mayCompile"].asBoolean()).isTrue()
            assertThat(json["mayPreview"].asBoolean()).isTrue()

            gate.countDown()
            assertThat(run.get(2, TimeUnit.MINUTES)).isNull()
        } finally {
            gate.countDown()
            pool.shutdownNow()
        }
        val after = read(brc3.base, secretary.session).json()
        assertThat(after["state"].asString()).isEqualTo("READY")
        assertThat(after["pagesDone"].asInt()).isEqualTo(after["pagesTotal"].asInt())
        assertThat(after["myBookId"].asString()).isEqualTo(bookOf(secretary, brc3.meeting).toString())
        // The secretary sees every item in full: every book is within their view.
        assertThat(after["books"].list()).allSatisfy { assertThat(it["mayOpen"].asBoolean()).isTrue() }
    }

    @Test
    fun `the secretary opens director's book with ranges, audited once as book opened with director as the reader`() {
        val brc3 = Brc3()
        ready(brc3)
        val book = bookOf(director, brc3.meeting)
        val asDirector = read("${brc3.base}/as/${director.id}", secretary.session)
        assertThat(asDirector).hasStatusOk()
        assertThat(asDirector.json()["bookId"].asString()).isEqualTo(book.toString())
        assertThat(asDirector.json()["state"].asString()).isEqualTo("READY")

        val uri = "${brc3.base}/books/$book/content?as=${director.id}"
        val first = ranged(uri, secretary, "bytes=0-1023")
        assertThat(first).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(first.response.getHeader(HttpHeaders.CONTENT_RANGE)).startsWith("bytes 0-1023/")
        assertThat(
            first.response.contentAsByteArray
                .copyOfRange(0, 5)
                .toString(Charsets.ISO_8859_1),
        ).isEqualTo("%PDF-")
        assertThat(ranged(uri, secretary, "bytes=1024-2047")).hasStatus(HttpStatus.PARTIAL_CONTENT)

        val opened = Audit.entries(tenant.id).filter { it.action == "book.opened" && it.objectId == book.toString() }
        assertThat(opened).hasSize(1)
        assertThat(opened.single().actorId).isEqualTo(secretary.id.toString())
        assertThat(opened.single().canonical).contains(director.id.toString(), key(director, brc3.meeting))
        // The book carries no reader's mark (PR #409 security review M4): each fetch of the whole of it is audited with who
        // fetched it, a range within an open is not; and every request needs a fresh step-up.
        val officerOpened = { Audit.entries(tenant.id).filter { it.action == "book.officer.opened" && it.objectId == book.toString() } }
        assertThat(officerOpened()).isEmpty()
        assertThat(read(uri, secretary.session)).hasStatusOk()
        assertThat(ranged(uri, secretary, "bytes=0-")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(officerOpened()).hasSize(2).allSatisfy {
            assertThat(it.actorId).isEqualTo(secretary.id.toString())
            assertThat(it.canonical).contains(director.id.toString())
        }
        ageSessionFactors(secretary.session)
        try {
            val stale = ranged(uri, secretary, "bytes=1024-2047")
            assertThat(stale).hasStatus(HttpStatus.UNAUTHORIZED)
            assertThat(stale.json()["type"].asString()).isEqualTo("urn:memo:problem:step-up-required")
            assertThat(officerOpened()).hasSize(2)
        } finally {
            ageSessionFactors(secretary.session, issuedAt = Instant.now())
        }
        // Not someone else's book "as" director: 404.
        val other = bookOf(d1, brc3.meeting)
        assertThat(read("${brc3.base}/books/$other/content?as=${director.id}", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        // Someone the meeting is not for.
        val outside = read("${brc3.base}/as/${outsider.id}", secretary.session)
        assertThat(outside).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(outside.response.contentAsString).contains("NOT_IN_AUDIENCE")
    }

    @Test
    fun `the status and a range of a book answer in a bounded number of statements, within twice their budgets`() {
        val brc3 = Brc3()
        ready(brc3)
        val content = "${brc3.base}/books/${bookOf(secretary, brc3.meeting)}/content"
        val (_, statements) = sqlRecorder.record { read(brc3.base, secretary.session) }
        println("BookApiIT GET …/book statements (${statements.size}):\n${statements.joinToString("\n")}")
        val status = Latency.p95(WARM_UP, RUNS) { assertThat(read(brc3.base, secretary.session)).hasStatusOk() }
        val range =
            Latency.p95(WARM_UP, RUNS) {
                assertThat(ranged(content, secretary, "bytes=0-65535")).hasStatus(HttpStatus.PARTIAL_CONTENT)
            }
        println("BookApiIT budgets: GET book ${statements.size} statements, p95 $status ms; content range p95 $range ms")
        // Design §5: 150 ms, and 100 ms to the first byte (MockMvc buffers the range, so its time bounds the first byte).
        // Held to twice the budget, as the other performance checks of the normal suite are (testsupport/Latency).
        assertThat(statements.size).describedAs("statements of GET …/book").isLessThanOrEqualTo(MAX_STATUS_STATEMENTS)
        assertThat(status).isLessThan(2 * STATUS_BUDGET_MS)
        assertThat(range).isLessThan(2 * FIRST_BYTE_BUDGET_MS)
    }

    companion object {
        const val WARM_UP = 5
        const val RUNS = 20
        const val STATUS_BUDGET_MS = 150L
        const val FIRST_BYTE_BUDGET_MS = 100L

        /**
         * The status: the caller as an officer and their own view, every reader's key (the planner's statements, two more
         * per 50 readers), the book rows and their plans in one statement each; with E02 T3 the meeting's copies, and the
         * entries of papers not included when a book has any (one statement each); not one more per book.
         */
        const val MAX_STATUS_STATEMENTS = 38
    }

    @Test
    fun `a secretary recused from item 7 reads counts only, may not preview, and may not open the book holding its papers`() {
        val brc3 = Brc3()
        declare(secretary2, brc3.meeting, brc3.item7)
        ready(brc3)

        val status = read(brc3.base, secretary2.session)
        assertThat(status).hasStatusOk()
        assertThat(status.json()["mayPreview"].asBoolean()).isFalse()
        assertThat(status.json()["books"].list()).allSatisfy { assertThat(it.absent("readerIds")).isTrue() }
        val preview = read("${brc3.base}/as/${director.id}", secretary2.session)
        assertThat(preview).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(preview.json()["reason"].asString()).isEqualTo("RECUSED")

        // The members' book holds item 7's papers: not within the recused secretary's view.
        val everyone = bookOf(d3, brc3.meeting)
        assertThat(planOf(everyone).papersByItem().keys).contains(brc3.item7)
        assertThat(read("${brc3.base}/books/$everyone/content", secretary2.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(
            status
                .json()["books"]
                .list()
                .single { it["bookId"].asString() == everyone.toString() }["mayOpen"]
                .asBoolean(),
        ).isFalse()
        // Their own book opens.
        assertThat(read("${brc3.base}/books/${bookOf(secretary2, brc3.meeting)}/content", secretary2.session)).hasStatusOk()
    }

    @Test
    fun `every cell of the matrix - officers by role, everyone else and another tenant 404 on every endpoint`() {
        val brc3 = Brc3()
        ready(brc3)
        val books = books(brc3.meeting).map { it.id }

        fun calls(person: Person): List<MvcTestResult> =
            listOf(
                read(brc3.base, person.session),
                read("${brc3.base}/as/${d1.id}", person.session),
                compileAgain(brc3, person),
            ) + books.map { read("${brc3.base}/books/$it/content", person.session) }

        // A member, a guest, an item attendee, forum.read, an outsider, and the vice-chair while a chair is in office.
        listOf(d3, guest, presenter, auditor, outsider, vice).forEach { person ->
            calls(
                person,
            ).forEach { assertThat(it).describedAs("${it.mvcResult.request.requestURI} as ${person.id}").hasStatus(HttpStatus.NOT_FOUND) }
        }

        // The chair: status, preview and books within their view; not compile.
        assertThat(read(brc3.base, chair.session)).hasStatusOk()
        assertThat(read(brc3.base, chair.session).json()["mayCompile"].asBoolean()).isFalse()
        assertThat(read("${brc3.base}/as/${director.id}", chair.session)).hasStatusOk()
        assertThat(read("${brc3.base}/books/${bookOf(director, brc3.meeting)}/content", chair.session)).hasStatusOk()
        assertThat(compileAgain(brc3, chair)).hasStatus(HttpStatus.FORBIDDEN)

        // forums.manage without a seat: by clearance, within their view; compile.
        val manager = person(clearance = 1)
        asUser(admin) { access.grantCustom(manager.id, "Committee administration", setOf(Permission.FORUMS_MANAGE)) }
        val managed = read(brc3.base, manager.session)
        assertThat(managed).hasStatusOk()
        assertThat(managed.json().absent("myBookId")).isTrue()
        assertThat(read("${brc3.base}/books/${bookOf(d3, brc3.meeting)}/content", manager.session)).hasStatusOk()
        assertThat(compileAgain(brc3, manager)).hasStatus(HttpStatus.CONFLICT)

        // Someone of another tenant, on their own host.
        val b = registry.aTestTenant(transactions, settings, "bookb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, b, password)
        val session: Cookie = mvc.signIn(b, intruder.email, password)
        val reads =
            listOf(brc3.base, "${brc3.base}/as/${d1.id}") + books.map { "${brc3.base}/books/$it/content" }
        reads.forEach { uri ->
            assertThat(
                mvc
                    .get()
                    .uri(uri)
                    .with(onHost(b.slug))
                    .cookie(session)
                    .exchange(),
            ).hasStatus(HttpStatus.NOT_FOUND)
        }
        val compiled =
            mvc.sendJson(
                HttpMethod.POST,
                b,
                "${brc3.base}/compile",
                session,
                "{}",
                mapOf("Idempotency-Key" to "${UUID.randomUUID()}"),
            )
        assertThat(compiled).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `compile again resets a failed book once per key, is 409 once nothing waits, and 429 at the 11th call in an hour`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val failed = books(brc3.meeting).first()
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("book-compile") {
                transactions.inTenant(tenant.id) {
                    check(builds.start(failed.id, failed.version, Instant.now()))
                    check(builds.move(failed.id, failed.version + 1, BookState.COMPILING, BookState.FAILED, 6, "GAVE_UP"))
                }
            }
        }
        val failing = read(brc3.base, secretary.session).json()
        assertThat(failing["books"].list().single { it["bookId"].asString() == failed.id.toString() }["error"].asString())
            .isEqualTo("GAVE_UP")

        val key = UUID.randomUUID().toString()
        val again = compileAgain(brc3, secretary, key)
        assertThat(again).hasStatus(HttpStatus.ACCEPTED)
        assertThat(
            again
                .json()["books"]
                .list()
                .single { it["bookId"].asString() == failed.id.toString() }["state"]
                .asString(),
        ).isEqualTo("PENDING")
        assertThat(books(brc3.meeting).single { it.id == failed.id }.state).isEqualTo(BookState.PENDING)
        // A double submit is the same request: answered again, nothing done twice.
        assertThat(compileAgain(brc3, secretary, key)).hasStatus(HttpStatus.ACCEPTED)
        val requested =
            Audit
                .entries(
                    tenant.id,
                ).filter { it.action == "book.compile.requested" && it.objectId == brc3.meeting.id.toString() }
        assertThat(requested).hasSize(1)
        assertThat(requested.single().actorId).isEqualTo(secretary.id.toString())
        assertThat(requested.single().canonical).contains("\"booksReset\":1")

        // A book still waiting to compile is not "nothing to compile": the call kicks its run again, so a run left
        // stuck (a lost lease) can be restarted from here (PR #409 review B-S2).
        assertThat(compileAgain(brc3, secretary)).hasStatus(HttpStatus.ACCEPTED)
        assertThat(compile(brc3.meeting)).isNull()
        assertThat(books(brc3.meeting).map { it.state }).containsOnly(BookState.READY)

        // Nothing failed or waiting now: 409, until the hour's ten calls are used up.
        repeat(7) {
            val nothing = compileAgain(brc3, secretary)
            assertThat(nothing).hasStatus(HttpStatus.CONFLICT)
            assertThat(nothing.json()["reason"].asString()).isEqualTo("NOTHING_TO_COMPILE")
        }
        assertThat(compileAgain(brc3, secretary)).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
    }

    @Test
    fun `a declaration after the book is READY withdraws the reader's book at once, and their next book has another key`() {
        val brc3 = Brc3()
        ready(brc3)
        val before = bookOf(d3, brc3.meeting)
        val readyAs = read("${brc3.base}/as/${d3.id}", secretary.session).json()
        assertThat(readyAs["bookId"].asString()).isEqualTo(before.toString())

        declare(d3, brc3.meeting, brc3.item6)
        // Fail-closed until the next plan: no book for them, and their former book is not theirs any more.
        val planning = read("${brc3.base}/as/${d3.id}", secretary.session).json()
        assertThat(planning["state"].asString()).isEqualTo("PLANNING")
        assertThat(planning.absent("bookId")).isTrue()
        assertThat(read("${brc3.base}/books/$before/content?as=${d3.id}", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)

        plan(brc3.meeting)
        val after = read("${brc3.base}/as/${d3.id}", secretary.session).json()
        assertThat(after["state"].asString()).isEqualTo("PENDING")
        assertThat(after["bookId"].asString()).isNotEqualTo(before.toString())
    }

    @Test
    fun `an officer who declares an interest after their book is READY is never served that book again`() {
        val brc3 = Brc3()
        ready(brc3)
        val before = bookOf(secretary2, brc3.meeting)
        assertThat(planOf(before).papersByItem().keys).contains(brc3.item7)
        assertThat(read("${brc3.base}/books/$before/content", secretary2.session)).hasStatusOk()

        declare(secretary2, brc3.meeting, brc3.item7)
        // At once, before any new plan: the former book holds item 7's papers, so it is not within their view now.
        assertThat(read("${brc3.base}/books/$before/content", secretary2.session)).hasStatus(HttpStatus.NOT_FOUND)
        val status = read(brc3.base, secretary2.session).json()
        assertThat(status.absent("myBookId")).isTrue()
        assertThat(status["mayPreview"].asBoolean()).isFalse()

        plan(brc3.meeting)
        assertThat(bookOf(secretary2, brc3.meeting)).isNotEqualTo(before)
        assertThat(read("${brc3.base}/books/$before/content", secretary2.session)).hasStatus(HttpStatus.NOT_FOUND)
    }
}
