package com.memo.book

import com.memo.book.api.SearchSlots
import com.memo.book.compile.BookFixtures
import com.memo.book.job.BookTextPurpose
import com.memo.book.store.CopyState
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.files.GeneratedFiles
import com.memo.forum.MemberBookUse
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.util.UUID
import kotlin.random.Random
import java.nio.file.Files as NioFiles

/**
 * Search, print and download of one's own copy (E03 T4, design E03 §1.2, §3, §3.1, §4.4; threat model S1, T1, I1, I3, I6,
 * D1, E1): search finds words on their page whatever their case, spacing or accents, at most 100 hits, in the caller's own
 * copy only (current or earlier); a print is recorded before it is drawn, once per key, within the policy, the copy's pages
 * and 300 pages; a download is an attachment of a fixed name, recorded, within the policy; never on an earlier version or
 * someone else's copy (an officer's preview included); a late declaration ends all three at once; the rates; the words in
 * no log, audit entry or problem; and search's budget over a 1,500-page book.
 */
@ExtendWith(OutputCaptureExtension::class)
class BookSearchPrintIT : BookFixture() {
    @Autowired lateinit var limiter: RateLimiter

    @Autowired lateinit var slots: SearchSlots

    @Autowired lateinit var generated: GeneratedFiles

    /**
     * A published, compiled and copied meeting: item 5 with a 3-page "Delta Textiles" paper, item 6 with a "Liquidity
     * report" paper, item 7 restricted to d1 and d2 with a canary paper.
     */
    private inner class Brc4(
        creditPages: Int = 3,
    ) {
        val meeting = meeting()
        val item5 = addItem(meeting, "Textile sector facility")
        val item6 = addItem(meeting, "Liquidity report")
        val item7 = addItem(meeting, "Restricted matter")
        val file5: UUID
        val base = "/api/v1/meetings/${meeting.id}/book"

        init {
            file5 = upload(meeting, "delta.pdf", pdf("Delta Textiles", creditPages))
            paper(meeting, item5, file5, "Facility paper")
            paper(meeting, item6, upload(meeting, "liquidity.pdf", pdf("Liquidity text", 2)), "Liquidity paper")
            change(meeting, item7, ItemChange("Restricted matter", restrictedTo = listOf(d1.id, d2.id)))
            paper(meeting, item7, upload(meeting, "canary.pdf", pdf(CANARY_TEXT, 1)), "Canary paper")
            publish(meeting)
            plan(meeting)
            assertThat(compile(meeting)).isNull()
            assertThat(copies(meeting)).isNull()
        }

        fun policy(members: MemberBookUse) {
            bookPolicy(meeting, members)
        }

        /** Revision 2: item 6's paper replaced, planned, compiled and copied. */
        fun revised() {
            paper(meeting, item6, upload(meeting, "liquidity-2.pdf", pdf("Liquidity text, revised", 2)), "Liquidity annex")
            assertThat(publish(meeting, "An annex")).isEqualTo(2)
            plan(meeting)
            assertThat(compile(meeting)).isNull()
            assertThat(copies(meeting)).isNull()
        }

        fun search(
            copy: BookCopyRecord,
            person: Person,
            q: String,
        ): MvcTestResult = send(HttpMethod.POST, "$base/copies/${copy.id}/search", person, """{"q":${json.writeValueAsString(q)}}""")

        fun print(
            copy: BookCopyRecord,
            person: Person,
            from: Int,
            to: Int,
            key: String = UUID.randomUUID().toString(),
        ): MvcTestResult =
            send(HttpMethod.POST, "$base/copies/${copy.id}/prints", person, """{"from":$from,"to":$to}""", mapOf("Idempotency-Key" to key))

        fun download(
            copy: BookCopyRecord,
            person: Person,
        ): MvcTestResult = read("$base/copies/${copy.id}/download", person.session)
    }

    private fun pdf(
        marker: String,
        pages: Int,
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
                .fetch()
                .toList()
        }

    /** [person]'s latest READY copy. */
    private fun copyOf(
        person: Person,
        meeting: MeetingRow,
    ): BookCopyRecord = copyRows(meeting).filter { it.userId == person.id && it.state == CopyState.READY.name }.maxBy { it.madeAt!! }

    private fun JsonNode.hits(): List<JsonNode> = this["hits"].list()

    private fun pageText(
        pdf: ByteArray,
        page: Int,
    ): String =
        Loader.loadPDF(pdf).use { doc ->
            PDFTextStripper()
                .apply {
                    startPage = page
                    endPage = page
                }.getText(doc)
        }

    private fun printed(copy: BookCopyRecord) =
        Audit.entries(tenant.id).filter { it.action == "book.copy.printed" && it.objectId == copy.id.toString() }

    private fun downloaded(copy: BookCopyRecord) =
        Audit.entries(tenant.id).filter { it.action == "book.copy.downloaded" && it.objectId == copy.id.toString() }

    @Test
    fun `search finds the words on their page whatever their case and spacing, from the reader's own book only`(output: CapturedOutput) {
        val brc4 = Brc4()
        val ofD3 = copyOf(d3, brc4.meeting)
        val answer = brc4.search(ofD3, d3, "delta  TEXTILES page 2")
        assertThat(answer).hasStatusOk()
        assertThat(answer.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        val hit = answer.json().hits().single()
        assertThat(hit["match"].asString()).isEqualTo("Delta Textiles page 2")
        assertThat(answer.json()["total"].asInt()).isEqualTo(1)
        assertThat(answer.json()["truncated"].asBoolean()).isFalse()
        // The hit's page is the page of the copy that has the words.
        val content = read("${brc4.base}/copies/${ofD3.id}/content", d3.session).response.contentAsByteArray
        assertThat(pageText(content, hit["page"].asInt())).contains("Delta Textiles page 2")
        assertThat(brc4.search(ofD3, d3, "delta textiles").json().hits()).hasSize(3)

        // d3's book has no restricted paper: nothing found; d1's has it.
        assertThat(brc4.search(ofD3, d3, CANARY_TEXT).json().hits()).isEmpty()
        assertThat(brc4.search(copyOf(d1, brc4.meeting), d1, CANARY_TEXT.lowercase()).json().hits()).hasSize(1)

        // 2 to 100 characters, the words never echoed.
        listOf("", " a ", "x".repeat(101), QUERY_CANARY + "y".repeat(100)).forEach { q ->
            val refused = brc4.search(ofD3, d3, q)
            assertThat(refused).describedAs("q of ${q.length}").hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
            assertThat(
                refused
                    .json()["errors"]
                    .list()
                    .single()["code"]
                    .asString(),
            ).isEqualTo("QUERY_LENGTH")
            assertThat(refused.response.contentAsString).doesNotContain(QUERY_CANARY)
        }
        // A query canary is in no log and no audit entry.
        assertThat(brc4.search(ofD3, d3, QUERY_CANARY)).hasStatusOk()
        assertThat(output.all).doesNotContain(QUERY_CANARY)
        assertThat(Audit.entries(tenant.id)).allSatisfy { assertThat(it.canonical).doesNotContain(QUERY_CANARY) }
        assertThat(Audit.entries(tenant.id).filter { it.action.contains("search") }).isEmpty()
    }

    @Test
    fun `a 310-page book lists 100 hits and says truncated, and a print of 301 pages is refused`() {
        val brc4 = Brc4(creditPages = BIG_PAPER)
        val ofD3 = copyOf(d3, brc4.meeting)
        val many = brc4.search(ofD3, d3, "DELTA textiles").json()
        assertThat(many.hits()).hasSize(100)
        assertThat(many["total"].asInt()).isEqualTo(100)
        assertThat(many["truncated"].asBoolean()).isTrue()
        assertThat(many.hits().map { it["page"].asInt() }).isSorted()

        val pages = brc4.mine(d3)["copy"]["pages"].asInt()
        assertThat(pages).isGreaterThan(MAX_PRINT)
        listOf(1 to MAX_PRINT + 1, 0 to 1, 2 to 1, pages - 1 to pages + 1).forEach { (from, to) ->
            val refused = brc4.print(ofD3, d3, from, to)
            assertThat(refused).describedAs("$from to $to").hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
            assertThat(
                refused
                    .json()["errors"]
                    .list()
                    .single()["code"]
                    .asString(),
            ).isEqualTo("PAGE_RANGE")
        }
        assertThat(brc4.print(ofD3, d3, 1, MAX_PRINT)).hasStatus(HttpStatus.CREATED)
        assertThat(brc4.print(ofD3, d3, pages - MAX_PRINT + 1, pages)).hasStatus(HttpStatus.CREATED)
        assertThat(printed(ofD3)).hasSize(2)
    }

    private fun Brc4.mine(person: Person): JsonNode = read("$base/mine", person.session).json()

    @Test
    fun `a print is recorded before it is drawn, once per key, as the policy allows on the current copy only`() {
        val brc4 = Brc4()
        val ofD3 = copyOf(d3, brc4.meeting)

        // PRINT, the default: a print 201, recorded with the range and the code; a download 403.
        val key = UUID.randomUUID().toString()
        val first = brc4.print(ofD3, d3, 2, 4, key)
        assertThat(first).hasStatus(HttpStatus.CREATED)
        assertThat(first.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(first.json()["pages"].asInt()).isEqualTo(3)
        val again = brc4.print(ofD3, d3, 2, 4, key)
        assertThat(again).hasStatus(HttpStatus.CREATED)
        assertThat(again.json()["pages"].asInt()).isEqualTo(3)
        assertThat(printed(ofD3)).describedAs("the same key twice").hasSize(1)
        val entry = printed(ofD3).single()
        assertThat(entry.actorId).isEqualTo(d3.id.toString())
        assertThat(entry.objectType).isEqualTo("book_copy")
        assertThat(json.readTree(entry.canonical).findValue("from").asInt()).isEqualTo(2)
        assertThat(json.readTree(entry.canonical).findValue("to").asInt()).isEqualTo(4)
        assertThat(json.readTree(entry.canonical).findValue("pages").asInt()).isEqualTo(3)
        assertThat(entry.canonical).contains(ofD3.code, d3.id.toString()).doesNotContain("Delta", "Liquidity", d3.account.displayName)
        // The same key for another range: refused.
        assertThat(brc4.print(ofD3, d3, 1, 1, key)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        val notAllowed = brc4.download(ofD3, d3)
        assertThat(notAllowed).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(notAllowed.json()["reason"].asString()).isEqualTo("DOWNLOAD_NOT_ALLOWED")
        assertThat(downloaded(ofD3)).isEmpty()

        // READ_ONLY: neither; search still answers.
        brc4.policy(MemberBookUse.READ_ONLY)
        val refused = brc4.print(ofD3, d3, 1, 1)
        assertThat(refused).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(refused.json()["reason"].asString()).isEqualTo("PRINT_NOT_ALLOWED")
        assertThat(brc4.download(ofD3, d3).json()["reason"].asString()).isEqualTo("DOWNLOAD_NOT_ALLOWED")
        assertThat(brc4.search(ofD3, d3, "liquidity")).hasStatusOk()
        assertThat(printed(ofD3)).hasSize(1)

        // An earlier version: search, but no print or download whatever the policy.
        brc4.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        brc4.revised()
        val current = copyOf(d3, brc4.meeting)
        assertThat(current.id).isNotEqualTo(ofD3.id)
        assertThat(brc4.search(ofD3, d3, "liquidity text").json().hits()).isNotEmpty()
        assertThat(brc4.search(ofD3, d3, "revised").json().hits()).describedAs("the earlier book's own text").isEmpty()
        assertThat(brc4.search(current, d3, "revised").json().hits()).isNotEmpty()
        assertThat(brc4.print(ofD3, d3, 1, 1).json()["reason"].asString()).isEqualTo("PRINT_NOT_ALLOWED")
        assertThat(brc4.download(ofD3, d3).json()["reason"].asString()).isEqualTo("DOWNLOAD_NOT_ALLOWED")
        assertThat(brc4.print(current, d3, 1, 1)).hasStatus(HttpStatus.CREATED)
    }

    @Test
    fun `a download is the whole current copy as an attachment of a fixed name, recorded each time`() {
        val brc4 = Brc4()
        brc4.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, brc4.meeting)
        val file =
            mvc
                .get()
                .uri("${brc4.base}/copies/${ofD3.id}/download")
                .with(onHost(tenant.slug))
                .cookie(d3.session)
                .header(HttpHeaders.RANGE, "bytes=0-1023")
                .exchange()
        assertThat(file).hasStatusOk()
        assertThat(file.response.getHeader(HttpHeaders.CONTENT_DISPOSITION)).isEqualTo("attachment; filename=\"board-book-revision-1.pdf\"")
        assertThat(file.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(file.response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff")
        assertThat(file.response.contentType).isEqualTo("application/pdf")
        val bytes = file.response.contentAsByteArray
        assertThat(pageText(bytes, 1)).contains("Copy ${ofD3.code}")
        val entry = downloaded(ofD3).single()
        assertThat(entry.actorId).isEqualTo(d3.id.toString())
        assertThat(json.readTree(entry.canonical).findValue("bytes").asLong()).isEqualTo(bytes.size.toLong())
        assertThat(entry.canonical).contains(ofD3.code).doesNotContain("Delta", d3.account.displayName)
        assertThat(brc4.download(ofD3, d3)).hasStatusOk()
        assertThat(downloaded(ofD3)).hasSize(2)
        // Opened from another site (PR #409 security review L4): 403 CROSS_SITE, nothing recorded; same-origin and a
        // browser that sends no Sec-Fetch-Site download.
        listOf("cross-site", "same-site", "none").forEach { site ->
            val crossed =
                mvc
                    .get()
                    .uri("${brc4.base}/copies/${ofD3.id}/download")
                    .with(onHost(tenant.slug))
                    .cookie(d3.session)
                    .header("Sec-Fetch-Site", site)
                    .exchange()
            assertThat(crossed).describedAs(site).hasStatus(HttpStatus.FORBIDDEN)
            assertThat(crossed.json()["reason"].asString()).isEqualTo("CROSS_SITE")
        }
        assertThat(downloaded(ofD3)).hasSize(2)
        val same =
            mvc
                .get()
                .uri("${brc4.base}/copies/${ofD3.id}/download")
                .with(onHost(tenant.slug))
                .cookie(d3.session)
                .header("Sec-Fetch-Site", "same-origin")
                .exchange()
        assertThat(same).hasStatusOk()
        assertThat(downloaded(ofD3)).hasSize(3)
    }

    @Test
    fun `search, print and download are the owner's own - anyone else's copy 404, an officer's preview included`() {
        val brc4 = Brc4()
        brc4.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val copies = copyRows(brc4.meeting).filter { it.state == CopyState.READY.name }

        // Members, the guest, an officer: their own copy.
        listOf(d3, guest, secretary, director).forEach { person ->
            val own = copyOf(person, brc4.meeting)
            assertThat(brc4.search(own, person, "liquidity")).describedAs("search of ${person.id}").hasStatusOk()
            assertThat(brc4.print(own, person, 1, 1)).describedAs("print of ${person.id}").hasStatus(HttpStatus.CREATED)
            assertThat(brc4.download(own, person)).describedAs("download of ${person.id}").hasStatusOk()
            copies.filter { it.userId != person.id }.forEach { other ->
                listOf(brc4.search(other, person, "liquidity"), brc4.print(other, person, 1, 1), brc4.download(other, person)).forEach {
                    assertThat(
                        it,
                    ).describedAs("${other.id} to ${person.id}: ${it.mvcResult.request.requestURI}").hasStatus(HttpStatus.NOT_FOUND)
                    assertThat(it.response.contentAsString).doesNotContain(CANARY_TEXT)
                }
            }
        }
        // The secretary opens someone's copy (E02's preview), but neither searches, prints nor downloads it.
        val ofD1 = copyOf(d1, brc4.meeting)
        assertThat(read("${brc4.base}/copies/${ofD1.id}/content", secretary.session)).hasStatusOk()
        assertThat(printed(ofD1) + downloaded(ofD1)).isEmpty()
        // forum.read, an outsider, a copy id that is none, another meeting: 404.
        listOf(auditor, outsider).forEach { person ->
            listOf(brc4.search(ofD1, person, "liquidity"), brc4.print(ofD1, person, 1, 1), brc4.download(ofD1, person)).forEach {
                assertThat(it).describedAs("${person.id}: ${it.mvcResult.request.requestURI}").hasStatus(HttpStatus.NOT_FOUND)
            }
        }
        val none = copyOf(d3, brc4.meeting).apply { id = UUID.randomUUID() }
        assertThat(brc4.search(none, d3, "liquidity")).hasStatus(HttpStatus.NOT_FOUND)
        val ofD3 = copyOf(d3, brc4.meeting)
        val other = meeting()
        assertThat(send(HttpMethod.POST, "/api/v1/meetings/${other.id}/book/copies/${ofD3.id}/search", d3, """{"q":"liquidity"}"""))
            .hasStatus(HttpStatus.NOT_FOUND)

        // Someone of another tenant, on their own host.
        val b = registry.aTestTenant(transactions, settings, "booksearchb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, b, password)
        val session = mvc.signIn(b, intruder.email, password)
        val headers = mapOf("Idempotency-Key" to UUID.randomUUID().toString())
        listOf(
            mvc.sendJson(HttpMethod.POST, b, "${brc4.base}/copies/${ofD3.id}/search", session, """{"q":"liquidity"}"""),
            mvc.sendJson(HttpMethod.POST, b, "${brc4.base}/copies/${ofD3.id}/prints", session, """{"from":1,"to":1}""", headers),
            mvc
                .get()
                .uri("${brc4.base}/copies/${ofD3.id}/download")
                .with(onHost(b.slug))
                .cookie(session)
                .exchange(),
        ).forEach { assertThat(it).describedAs(it.mvcResult.request.requestURI).hasStatus(HttpStatus.NOT_FOUND) }
    }

    @Test
    fun `a declaration on an item of their book ends search, print and download of the copy at once`() {
        val brc4 = Brc4()
        brc4.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val before = copyOf(d3, brc4.meeting)
        assertThat(brc4.search(before, d3, "liquidity")).hasStatusOk()

        declare(d3, brc4.meeting, brc4.item6)
        listOf(brc4.search(before, d3, "liquidity"), brc4.print(before, d3, 1, 1), brc4.download(before, d3)).forEach {
            assertThat(it).describedAs(it.mvcResult.request.requestURI).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(it.response.contentAsString).doesNotContain("Liquidity")
        }
        assertThat(printed(before) + downloaded(before)).isEmpty()
    }

    @Test
    fun `each person has their rate - 60 searches a minute, 20 prints and 10 downloads an hour`() {
        val brc4 = Brc4()
        brc4.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, brc4.meeting)
        val subject = "${tenant.id}:${d3.id}"
        listOf(RateLimit.BOOK_SEARCH_PER_USER, RateLimit.BOOK_PRINT_PER_USER, RateLimit.BOOK_DOWNLOAD_PER_USER).forEach { limit ->
            do {
                val taken = runCatching { limiter.consume(limit, subject) }.isSuccess
            } while (taken)
        }
        listOf(brc4.search(ofD3, d3, "liquidity"), brc4.print(ofD3, d3, 1, 1), brc4.download(ofD3, d3)).forEach {
            assertThat(it).describedAs(it.mvcResult.request.requestURI).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
            assertThat(it.response.getHeader(HttpHeaders.RETRY_AFTER)).isNotNull()
        }
        assertThat(printed(ofD3) + downloaded(ofD3)).isEmpty()
        // Someone else's rates are their own.
        val ofD1 = copyOf(d1, brc4.meeting)
        assertThat(brc4.search(ofD1, d1, "liquidity")).hasStatusOk()
        assertThat(brc4.print(ofD1, d1, 1, 1)).hasStatus(HttpStatus.CREATED)
    }

    @Test
    fun `a third search while two of the person's run is 429 BUSY, and a full node is 503 BUSY (E10 C9, L9)`() {
        val brc4 = Brc4()
        val ofD3 = copyOf(d3, brc4.meeting)
        val running = List(SearchSlots.PER_PERSON) { slots.take("${tenant.id}:${d3.id}") }
        val busy = brc4.search(ofD3, d3, "liquidity")
        assertThat(busy).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
        assertThat(busy.json()["reason"].asString()).isEqualTo(SearchSlots.BUSY)
        assertThat(busy.response.getHeader(HttpHeaders.RETRY_AFTER)).isNotNull()
        // Another person's searches are their own; one of d3's ends, and d3 searches again.
        val ofD1 = copyOf(d1, brc4.meeting)
        assertThat(brc4.search(ofD1, d1, "liquidity")).hasStatusOk()
        running.first().close()
        assertThat(brc4.search(ofD3, d3, "liquidity")).hasStatusOk()
        running.last().close()

        // The node's slots all taken by others (each person at most 2): 503 with Retry-After, for anyone.
        val others = List(SearchSlots.NODE) { slots.take("${tenant.id}:other-${it / SearchSlots.PER_PERSON}") }
        try {
            val full = brc4.search(ofD1, d1, "liquidity")
            assertThat(full).hasStatus(HttpStatus.SERVICE_UNAVAILABLE)
            assertThat(full.json()["reason"].asString()).isEqualTo(SearchSlots.BUSY)
            assertThat(full.response.getHeader(HttpHeaders.RETRY_AFTER)).isEqualTo("2")
        } finally {
            others.forEach { it.close() }
        }
        assertThat(brc4.search(ofD1, d1, "liquidity")).hasStatusOk()
    }

    /**
     * Design §5: search p95 < 500 ms over a 1,500-page book. The copy's book text is replaced by 1,500 pages of about 3,000
     * characters (4.5 million in all, as E01's volume generator's papers read), stored encrypted as the compile stores it;
     * the words are on no page, so every search decrypts and scans the whole text.
     */
    @Test
    fun `a search of a 1,500-page book answers within its budget`() {
        val brc4 = Brc4()
        val ofD3 = copyOf(d3, brc4.meeting)
        val text = NioFiles.createTempFile("book-text-", ".jsonl")
        try {
            val random = Random(VOLUME_SEED)
            NioFiles.newBufferedWriter(text).use { out ->
                (1..VOLUME_PAGES).forEach { page ->
                    val words = buildString { while (length < PAGE_CHARS) append(WORDS[random.nextInt(WORDS.size)]).append(' ') }
                    out.write(json.writeValueAsString(mapOf("page" to page, "text" to words.trim())))
                    out.write("\n")
                }
            }
            val version =
                TenantContext.call(tenant.id) {
                    ActorContext.asSystem("book-compile") {
                        generated.store(
                            BookTextPurpose.KEY,
                            ofD3.bookId.toString(),
                            "board-book-text.txt",
                            text,
                            null,
                            "volume:${ofD3.bookId}",
                        )
                    }
                }
            swapText(ofD3.bookId, version)
        } finally {
            NioFiles.deleteIfExists(text)
        }
        val volume = brc4.search(ofD3, d3, "Delta Textiles")
        assertThat(volume.json().hits()).isEmpty()
        assertThat(brc4.search(ofD3, d3, "quarterly liquidity").json().hits()).hasSize(100)

        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(brc4.search(ofD3, d3, "Zq absent words")).hasStatusOk() }
        println("BookSearchPrintIT budget: search over $VOLUME_PAGES pages (${VOLUME_PAGES * PAGE_CHARS} characters) p95 $p95 ms")
        // Held to twice the budget, as the other performance checks of the normal suite (testsupport/Latency).
        assertThat(p95).isLessThan(2 * BUDGET_MS)
    }

    /** Book [bookId]'s text replaced by [version] (a READY book never changes: its guard is off for the swap only). */
    private fun swapText(
        bookId: UUID,
        version: UUID,
    ) {
        OwnerJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            c.createStatement().use { it.execute("alter table book disable trigger book_guard") }
            c.prepareStatement("update book set text_file_version_id = ? where id = ?").use {
                it.setObject(1, version)
                it.setObject(2, bookId)
                check(it.executeUpdate() == 1)
            }
            c.createStatement().use { it.execute("alter table book enable trigger book_guard") }
            c.commit()
        }
    }

    private companion object {
        const val CANARY_TEXT = "Zq8RestrictedCanary"
        const val QUERY_CANARY = "Zq5QueryCanary"
        const val BIG_PAPER = 310
        const val MAX_PRINT = 300
        const val VOLUME_PAGES = 1_500
        const val PAGE_CHARS = 3_000
        const val VOLUME_SEED = 1_500L
        const val WARM_UP = 3
        const val RUNS = 15
        const val BUDGET_MS = 500L
        val WORDS =
            listOf(
                "the",
                "board",
                "approved",
                "quarterly",
                "liquidity",
                "report",
                "credit",
                "facility",
                "risk",
                "committee",
                "capital",
                "adequacy",
                "ratio",
                "exposure",
                "limit",
                "noted",
                "management",
                "proposal",
                "annual",
                "budget",
                "of",
                "and",
                "for",
                "to",
                "in",
                "with",
                "on",
                "by",
                "2026",
                "BDT",
                "million",
                "percent",
                "policy",
                "review",
            )
    }
}
