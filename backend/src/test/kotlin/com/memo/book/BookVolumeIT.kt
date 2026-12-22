package com.memo.book

import com.memo.book.compile.PaperVolume
import com.memo.book.store.BookState
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.forum.ForumRole
import com.memo.forum.internal.MemberInput
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.Audit
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import org.assertj.core.api.Assertions.assertThat
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfSystemProperty
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.jdbc.core.JdbcTemplate
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import javax.sql.DataSource

/**
 * The compile budgets of E01 T3 with SeaweedFS (design E01 §5, P3 and V4), nightly only: `-PbookVolume=true`. Generated
 * papers ([PaperVolume]) are uploaded through the pipeline, the agenda is published with the jobs on, and the clock runs
 * from the publication to the first READY book: planning, fetching every paper from storage, sanitising, assembling, the
 * text, and storing the book and its text. 500 pages within 60 s, 1,500 within 180 s; every view of a 1,500-page meeting
 * in four views within twice the first book. The timings go to `build/book-volume/it-*.json` for the log.
 */
@Tag("volume")
@EnabledIfSystemProperty(named = "memo.test.book-volume", matches = "true")
class BookVolumeIT : BookFixture() {
    @Autowired lateinit var dataSource: DataSource

    @ParameterizedTest
    @CsvSource("500, 60", "1500, 180")
    fun `the first book of an N-page meeting is READY within its budget of the agenda's publication`(
        pages: Int,
        budgetSeconds: Long,
    ) {
        val meeting = withPapers(pages)
        val first = published(meeting) { books -> books.any { it.state == BookState.READY.name } }
        report("it-$pages", pages, first, first, meeting)
        assertThat(first).describedAs("publication to the first READY book").isLessThan(Duration.ofSeconds(budgetSeconds))
    }

    @Test
    fun `every view of a 1,500-page meeting is READY within twice the first book`() {
        val meeting = withPapers(PAGES_MANY)
        // One small paper each for d1 and d2 alone: four views, with everyone's and the officers'.
        listOf(d1, d2).forEachIndexed { n, member ->
            val item = addItem(meeting, "Private item $n")
            change(meeting, item, ItemChange("Private item $n", restrictedTo = listOf(member.id)))
            paper(meeting, item, upload(meeting, "private-$n.pdf"), "Private paper $n")
        }
        var first: Duration? = null
        val all =
            published(meeting) { books ->
                if (first == null && books.any { it.state == BookState.READY.name }) first = elapsed()
                books.size >= VIEWS && books.all { it.state == BookState.READY.name }
            }
        val firstReady = checkNotNull(first)
        report("it-views", PAGES_MANY, firstReady, all, meeting)
        assertThat(all).describedAs("every view against twice the first book").isLessThan(firstReady.multipliedBy(2))
    }

    @Test
    fun `15 readers' copies of one 1,500-page view are READY within 120 s of the book`() {
        val meeting = withPapers(PAGES_MANY)
        publish(meeting)
        // Members more until one view (everyone's) has 15 readers; published with the jobs off, planned with them on.
        val readers = { transactions.inTenant(tenant.id) { checkNotNull(planner.readers(meeting.id)).byKey.values.maxOf { it.size } } }
        repeat(COPIES - readers()) {
            val user = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
            asUser(admin) { members.add(brc, MemberInput(userId = user, role = ForumRole.MEMBER)) }
        }
        val key = transactions.inTenant(tenant.id) { checkNotNull(planner.readers(meeting.id)).byKey.entries.maxBy { it.value.size } }
        assertThat(key.value).hasSize(COPIES)
        planScheduler.jobs = true
        compileScheduler.jobs = true
        copyScheduler.jobs = true
        started = System.nanoTime()
        planScheduler.plan(tenant.id.value, meeting.id, "volume")

        var bookReady: Duration? = null
        await().pollInterval(Duration.ofMillis(POLL_MS)).atMost(Duration.ofMinutes(TIMEOUT_MINUTES)).until {
            val book = rows(meeting).firstOrNull { it.contentKey == key.key }
            if (bookReady == null && book?.state == BookState.READY.name) bookReady = elapsed()
            book != null && copies(book.id).count { it.state == "READY" } == COPIES
        }
        val all = elapsed()
        val ready = checkNotNull(bookReady)
        val book = rows(meeting).single { it.contentKey == key.key }
        val copies = copies(book.id)
        val made =
            Audit
                .entries(tenant.id)
                .filter { it.action == "book.copy.made" && copies.any { c -> c.id.toString() == it.objectId } }
                .map { json.readTree(it.canonical) }
        val result =
            mapOf(
                "copies" to copies.size,
                "bookPages" to book.pagesTotal,
                "bookBytes" to book.bytes,
                "bookReadyMs" to ready.toMillis(),
                "copiesReadyMs" to all.toMillis(),
                "afterBookMs" to all.minus(ready).toMillis(),
                "copyBytes" to copies.mapNotNull { it.bytes },
                "copyMs" to made.map { it.findValue("durationMs").asLong() },
            )
        val text = json.writeValueAsString(result)
        Files.createDirectories(Path.of("build/book-volume"))
        Files.writeString(Path.of("build/book-volume/it-copies.json"), text)
        println("BookVolumeIT it-copies: $text")
        assertThat(all.minus(ready)).describedAs("the book READY to all 15 copies READY").isLessThan(Duration.ofSeconds(COPY_BUDGET_S))

        searchTimed(meeting, copies, book.pagesTotal)
    }

    /**
     * Search over a real 1,500-page copy (E10 C17; design E03 §5: p95 < 500 ms): a reader's own copy searched over HTTP
     * for words on no page, so every search reads the whole of the book's stored text. The first searches warm the path
     * and are not counted. The p95 goes to `build/book-volume/it-search.json`.
     */
    private fun searchTimed(
        meeting: MeetingRow,
        copies: List<BookCopyRecord>,
        pages: Int?,
    ) {
        val reader = checkNotNull(listOf(d1, d2, d3).firstOrNull { p -> copies.any { it.userId == p.id } })
        val copy = copies.first { it.userId == reader.id }
        val uri = "/api/v1/meetings/${meeting.id}/book/copies/${copy.id}/search"
        val timings =
            (1..SEARCH_WARM + SEARCHES).map { n ->
                val started = System.nanoTime()
                assertThat(send(HttpMethod.POST, uri, reader, """{"q":"zqxv nowhere $n"}""")).hasStatusOk()
                Duration.ofNanos(System.nanoTime() - started).toMillis()
            }
        val counted = timings.drop(SEARCH_WARM).sorted()
        val p95 = counted[(counted.size * 95 + 99) / 100 - 1]
        val text = json.writeValueAsString(mapOf("pages" to pages, "searches" to counted.size, "p95Ms" to p95, "ms" to counted))
        Files.createDirectories(Path.of("build/book-volume"))
        Files.writeString(Path.of("build/book-volume/it-search.json"), text)
        println("BookVolumeIT it-search: $text")
        assertThat(p95).describedAs("search p95 over a 1,500-page copy, ms").isLessThan(SEARCH_BUDGET_MS)
    }

    private fun copies(bookId: java.util.UUID) =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(com.memo.jooq.tables.references.BOOK_COPY)
                .where(
                    com.memo.jooq.tables.references.BOOK_COPY.BOOK_ID
                        .eq(bookId),
                ).fetch()
                .toList()
        }

    /** A meeting of the committee with items holding generated papers of [pages] pages in all, uploaded. */
    private fun withPapers(pages: Int): MeetingRow {
        val dir = Path.of("build/book-volume/papers-$pages")
        val papers =
            if (Files.isDirectory(dir)) {
                Files.list(dir).use { files -> files.filter { it.fileName.toString().endsWith(".pdf") }.sorted().toList() }
            } else {
                PaperVolume.generate(dir, pages).map { it.first }
            }
        val meeting = meeting()
        // An item holds at most 20 papers (AgendaRules.MAX_PAPERS): one item a 20.
        papers.chunked(PAPERS_PER_ITEM).forEachIndexed { i, chunk ->
            val item = addItem(meeting, "Board papers ${i + 1}")
            chunk.forEachIndexed { j, file ->
                val n = i * PAPERS_PER_ITEM + j
                unlimited()
                paper(meeting, item, upload(meeting, "paper-$n.pdf", Files.readAllBytes(file)), "Paper $n")
            }
        }
        return meeting
    }

    /**
     * Empties the secretary's upload bucket (30 a minute, ADR-0025): a 1,500-page meeting is 66 uploads, and the budget
     * is measured from the publication, not the uploads.
     */
    private fun unlimited() {
        val key = RateLimiter.key(RateLimit.UPLOAD_PER_USER, secretary.id.toString())
        JdbcTemplate(dataSource).update("delete from ${RateLimiter.TABLE} where id = ?", key)
    }

    private var started = 0L

    private fun elapsed(): Duration = Duration.ofNanos(System.nanoTime() - started)

    /** Publishes [meeting] with the jobs on and waits until its books satisfy [done]; the time it took. */
    private fun published(
        meeting: MeetingRow,
        done: (List<com.memo.jooq.tables.records.BookRecord>) -> Boolean,
    ): Duration {
        planScheduler.jobs = true
        compileScheduler.jobs = true
        started = System.nanoTime()
        publish(meeting)
        await().pollInterval(Duration.ofMillis(POLL_MS)).atMost(Duration.ofMinutes(TIMEOUT_MINUTES)).until { done(rows(meeting)) }
        return elapsed()
    }

    private fun rows(meeting: MeetingRow) =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(com.memo.jooq.tables.references.BOOK)
                .where(
                    com.memo.jooq.tables.references.BOOK.MEETING_ID
                        .eq(meeting.id),
                ).fetch()
                .toList()
        }

    /** The timings and the compile run's own numbers, printed and kept for the log. */
    private fun report(
        name: String,
        pages: Int,
        first: Duration,
        all: Duration,
        meeting: MeetingRow,
    ) {
        val books = rows(meeting)
        val compiled =
            Audit
                .entries(tenant.id)
                .filter { it.action == "book.compiled" && books.any { b -> b.id.toString() == it.objectId } }
                .map { json.readTree(it.canonical) }
        val result =
            mapOf(
                "pagesAsked" to pages,
                "books" to books.size,
                "firstReadyMs" to first.toMillis(),
                "allReadyMs" to all.toMillis(),
                "bookPages" to books.mapNotNull { it.pagesTotal },
                "bookBytes" to books.mapNotNull { it.bytes },
                "compileMs" to compiled.map { it.findValue("durationMs").asLong() },
            )
        val text = json.writeValueAsString(result)
        Files.createDirectories(Path.of("build/book-volume"))
        Files.writeString(Path.of("build/book-volume/$name.json"), text)
        println("BookVolumeIT $name: $text")
    }

    private companion object {
        const val PAGES_MANY = 1_500
        const val PAPERS_PER_ITEM = 20

        /** Everyone's, the officers', d1's and d2's. */
        const val VIEWS = 4
        const val POLL_MS = 100L
        const val TIMEOUT_MINUTES = 10L

        /** Readers of one view, and the budget from its book READY to all their copies READY (design E02 §5). */
        const val COPIES = 15
        const val COPY_BUDGET_S = 120L

        /** Searches timed after the warm-up ones, within the search rate limit of 60 a minute (design E03 §5). */
        const val SEARCH_WARM = 3
        const val SEARCHES = 30
        const val SEARCH_BUDGET_MS = 500L
    }
}
