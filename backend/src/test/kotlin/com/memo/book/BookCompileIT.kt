package com.memo.book

import com.memo.book.compile.BookFixtures
import com.memo.book.job.BookBackfill
import com.memo.book.job.BookBuilder
import com.memo.book.job.BookRuns
import com.memo.book.job.PaperFetcher
import com.memo.book.plan.BookPlanJobs
import com.memo.book.store.BookBuilds
import com.memo.book.store.BookState
import com.memo.common.context.ActorContext
import com.memo.common.storage.StorageUnavailableException
import com.memo.common.tenant.TenantContext
import com.memo.files.FileContents
import com.memo.files.Files
import com.memo.files.RenditionDone
import com.memo.files.RenditionKind
import com.memo.jooq.tables.records.BookRecord
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_ENTRY
import com.memo.meeting.internal.DeclarationRow
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingPaperPurpose
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.testsupport.Audit
import com.memo.testsupport.BookEventsRecorder
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Samples
import com.memo.testsupport.SqlRecorder
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.dao.DataAccessException
import java.io.ByteArrayOutputStream
import java.nio.file.Path
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.nio.file.Files as NioFiles

/**
 * The compile job (test plan E01 T3 `BookCompileIT`, design E01 §3.2, the T3 acceptance criteria): BRC 3/2026's three
 * PENDING books become READY with their files, entries and text, each paper fetched once, audited and announced; a paper
 * whose rendition is pending makes its book WAITING (and "could not be included" after 2 h); a run killed mid-compile is
 * taken over once its lease expires; two runs at once compile nothing twice; a book over the page cap fails alone; a
 * storage outage backs off and gives up; progress rises by 100 pages at most; the states move only along design §1.3;
 * the backfill and the published agenda reach READY through the jobs; no title or paper text reaches the logs.
 */
@ExtendWith(OutputCaptureExtension::class)
class BookCompileIT : BookFixture() {
    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var builds: BookBuilds

    @Autowired lateinit var backfill: BookBackfill

    @Autowired lateinit var files: Files

    @Autowired lateinit var contents: FileContents

    @Autowired lateinit var sqlRecorder: SqlRecorder

    /**
     * In front of the real fetcher: counts the fetches per version, holds [held] versions as if their PDF rendition were
     * still being made, and can fail every fetch ([failing]) or hold the first one until [gate] opens.
     */
    private inner class Scripted : PaperFetcher {
        private val real = renditionFetcher
        val fetched = ConcurrentHashMap<UUID, AtomicInteger>()
        val entered = CountDownLatch(1)

        @Volatile var held: Set<UUID> = emptySet()

        @Volatile var failing = false

        @Volatile var gate: CountDownLatch? = null

        override fun waiting(versionIds: Collection<UUID>): Set<UUID> = real.waiting(versionIds) + versionIds.filter { it in held }

        override fun fetch(
            versionId: UUID,
            target: Path,
        ): Boolean {
            fetched.computeIfAbsent(versionId) { AtomicInteger() }.incrementAndGet()
            entered.countDown()
            gate?.await(1, TimeUnit.MINUTES)
            if (failing) throw StorageUnavailableException()
            // A rendition not made yet is not there to fetch: the paper is "could not be included".
            return versionId !in held && real.fetch(versionId, target)
        }
    }

    private fun scripted(): Scripted = Scripted().also { builder.fetcher = it }

    /** A PDF of [pages] pages, each with "[marker] page n" on it. */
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

    /**
     * BRC 3/2026 as the acceptance criteria have it (as `BookPlanningIT`), published: item 5 restricted to d1 and d2,
     * `director` recused from item 7; canaries in the titles and in each paper's text.
     */
    private inner class Brc3 {
        val meeting = meeting()
        val item5 = addItem(meeting, "$CANARY-restricted-item")
        val item6 = addItem(meeting, "Liquidity report")
        val item7 = addItem(meeting, "$CANARY-recused-item")
        val p5: UUID
        val p6: UUID
        val p7: UUID
        val declaration: DeclarationRow

        init {
            change(meeting, item5, ItemChange("$CANARY-restricted-item", restrictedTo = listOf(d1.id, d2.id)))
            p5 = paper(meeting, item5, upload(meeting, "credit.pdf", pdf("$CANARY-text-5")), "$CANARY-paper-5")
            p6 = paper(meeting, item6, upload(meeting, "liquidity.pdf", pdf("Liquidity text", pages = 3)), "Liquidity paper")
            p7 = paper(meeting, item7, upload(meeting, "delta.pdf", pdf("$CANARY-text-7")), "$CANARY-paper-7")
            publish(meeting)
            declaration = declare(director, meeting, item7)
        }

        /** The pinned file version of each paper, from the plans. */
        fun versions(): Map<UUID, UUID> = books(meeting).flatMap { planOf(it.id).papers }.associate { it.paperId to it.fileVersionId }
    }

    private fun rows(meeting: MeetingRow): List<BookRecord> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(BOOK)
                .where(BOOK.MEETING_ID.eq(meeting.id))
                .fetch()
        }

    private fun row(id: UUID): BookRecord =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(BOOK)
                .where(BOOK.ID.eq(id))
                .fetchSingle()
        }

    /** Book [id]'s PDF text, every page. */
    private fun text(id: UUID): String {
        val version = checkNotNull(transactions.inTenant(tenant.id) { files.version(checkNotNull(row(id).fileVersionId)) })
        val out = ByteArrayOutputStream()
        TenantContext.call(tenant.id) { contents.write(version, out) }
        return Loader.loadPDF(out.toByteArray()).use { PDFTextStripper().getText(it) }
    }

    private fun bookOf(
        person: com.memo.testsupport.Person,
        meeting: MeetingRow,
    ) = books(meeting).single { it.contentKey == key(person, meeting) }

    @Test
    fun `the three PENDING books become READY with file, pages, entries and text, each paper fetched once, audited and announced`(
        output: CapturedOutput,
    ) {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val fetcher = scripted()
        val announced = BookEventsRecorder.READY.size

        assertThat(compile(brc3.meeting)).isNull()

        val rows = rows(brc3.meeting)
        assertThat(rows).hasSize(3).allSatisfy {
            assertThat(it.state).isEqualTo(BookState.READY.name)
            assertThat(it.sha256).matches("[0-9a-f]{64}")
            assertThat(it.pagesDone).isEqualTo(it.pagesTotal)
            assertThat(it.textFileVersionId).isNotNull()
            assertThat(it.unavailablePapers).isZero()
            assertThat(it.attempts).isZero()
        }
        // Three papers in three books: each version fetched (and sanitised) once.
        assertThat(fetcher.fetched.keys).containsExactlyInAnyOrderElementsOf(brc3.versions().values)
        assertThat(fetcher.fetched.values.map { it.get() }).containsOnly(1)

        // The entries run from page 1 without a gap; director's book holds no paper of item 7.
        val director = bookOf(director, brc3.meeting)
        rows.forEach { book ->
            val entries =
                transactions.inTenant(tenant.id) {
                    tenantDsl
                        .current()
                        .selectFrom(BOOK_ENTRY)
                        .where(BOOK_ENTRY.BOOK_ID.eq(book.id))
                        .orderBy(BOOK_ENTRY.POSITION)
                        .fetch()
                }
            assertThat(entries.map { it.kind }.take(2)).containsExactly("COVER", "CONTENTS")
            assertThat(entries.zipWithNext().all { (a, b) -> a.firstPage + a.pages == b.firstPage }).isTrue()
            assertThat(entries.last().let { it.firstPage + it.pages - 1 }).isEqualTo(book.pagesTotal)
            if (book.id == director.id) assertThat(entries.mapNotNull { it.paperId }).doesNotContain(brc3.p7).contains(brc3.p6)
        }
        assertThat(text(director.id)).contains("Liquidity text page 3").doesNotContain("$CANARY-text-7", "$CANARY-text-5")
        assertThat(text(bookOf(d1, brc3.meeting).id)).contains("$CANARY-text-5 page 2", "$CANARY-text-7 page 1")

        val compiled = Audit.entries(tenant.id).filter { it.action == "book.compiled" }
        assertThat(compiled.map { it.objectId }).containsExactlyInAnyOrderElementsOf(rows.map { it.id.toString() })
        assertThat(compiled).allSatisfy {
            assertThat(it.actorId).isEqualTo("book-compile")
            assertThat(it.canonical).doesNotContain(CANARY, "Liquidity")
        }
        val events = BookEventsRecorder.READY.drop(announced).filter { it.meetingId == brc3.meeting.id }
        assertThat(events.map { it.bookId to it.contentKey }).containsExactlyInAnyOrderElementsOf(rows.map { it.id to it.contentKey })
        // Ids, counts and codes only in the logs: no title and no paper text (threat model I6).
        assertThat(output.all).doesNotContain(CANARY, "Liquidity text")
    }

    @Test
    fun `a paper whose PDF rendition is pending makes its book WAITING, READY once it is done`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val fetcher = scripted()
        val p6 = brc3.versions().getValue(brc3.p6)
        fetcher.held = setOf(p6)

        assertThat(compile(brc3.meeting)).isEqualTo(BookRuns.POLL)
        assertThat(books(brc3.meeting).map { it.state }).containsOnly(BookState.WAITING)
        assertThat(fetcher.fetched).isEmpty()

        fetcher.held = emptySet()
        assertThat(compile(brc3.meeting)).isNull()
        assertThat(rows(brc3.meeting)).allSatisfy {
            assertThat(it.state).isEqualTo(BookState.READY.name)
            assertThat(it.unavailablePapers).isZero()
        }
    }

    @Test
    fun `a rendition done for a paper that a book on its way pins asks for that meeting's plan, and only while it is on its way`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val p6 = brc3.versions().getValue(brc3.p6)
        val pinning = { transactions.inTenant(tenant.id) { bookStore.meetingsPinning(p6) } }
        assertThat(pinning()).containsExactly(brc3.meeting.id)

        // The listener asks for a debounced plan of the meeting (PR #409 review B-S1); the instance is taken back at once,
        // as test contexts share the scheduler table.
        planScheduler.jobs = true
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("rendition") {
                transactions.inTenant(tenant.id) {
                    planScheduler.onRendition(
                        RenditionDone(tenant.id.value, MeetingPaperPurpose.KEY, null, UUID.randomUUID(), p6, RenditionKind.PDF),
                    )
                    planScheduler.onRendition(
                        RenditionDone(tenant.id.value, MeetingPaperPurpose.KEY, null, UUID.randomUUID(), p6, RenditionKind.TEXT),
                    )
                }
            }
        }
        planScheduler.jobs = false
        val asked =
            OwnerJdbc.connect { c ->
                c
                    .prepareStatement(
                        "delete from system_scheduled_task where task_name = ? and task_instance like ? returning task_instance",
                    ).use {
                        it.setString(1, BookPlanJobs.TASK)
                        it.setString(2, "${brc3.meeting.id}:w%")
                        it.executeQuery().use { rs -> generateSequence { if (rs.next()) rs.getString(1) else null }.toList() }
                    }
            }
        assertThat(asked).hasSize(1)

        assertThat(compile(brc3.meeting)).isNull()
        assertThat(pinning()).isEmpty()
    }

    @Test
    fun `after 2 hours a paper still waiting for its rendition is a page that it could not be included`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val fetcher = scripted()
        fetcher.held = setOf(brc3.versions().getValue(brc3.p6))
        compile(brc3.meeting)
        commit("update book set planned_at = planned_at - interval '2 hours', version = version + 1 where meeting_id = ?", brc3.meeting.id)

        assertThat(compile(brc3.meeting)).isNull()
        val rows = rows(brc3.meeting)
        assertThat(rows).allSatisfy {
            assertThat(it.state).isEqualTo(BookState.READY.name)
            assertThat(it.unavailablePapers).isEqualTo(1)
        }
        val kinds =
            transactions.inTenant(tenant.id) {
                tenantDsl
                    .current()
                    .select(BOOK_ENTRY.KIND)
                    .from(BOOK_ENTRY)
                    .where(BOOK_ENTRY.PAPER_ID.eq(brc3.p6))
                    .fetch { it.value1() }
            }
        assertThat(kinds).hasSize(3).containsOnly("UNAVAILABLE")
    }

    @Test
    fun `a run killed mid-compile is taken over once its lease expires, the book PENDING again with one attempt, then READY`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val everyone = bookOf(d3, brc3.meeting)
        // A run that died while compiling everyone's book, its lease still running.
        commit(
            "update book_meeting set lease_until = now() + interval '1 minute', lease_holder = 'dead' where meeting_id = ?",
            brc3.meeting.id,
        )
        commit("update book set state = 'COMPILING', started_at = now(), version = version + 1 where id = ?", everyone.id)

        assertThat(compile(brc3.meeting)).isEqualTo(BookRuns.LEASE_WAIT)
        assertThat(
            books(brc3.meeting).map { it.state },
        ).containsExactlyInAnyOrder(BookState.COMPILING, BookState.PENDING, BookState.PENDING)

        commit("update book_meeting set lease_until = now() - interval '1 second' where meeting_id = ?", brc3.meeting.id)
        assertThat(compile(brc3.meeting)).isNull()
        assertThat(rows(brc3.meeting)).allSatisfy { assertThat(it.state).isEqualTo(BookState.READY.name) }
        assertThat(row(everyone.id).attempts).isEqualTo(1)
        val audited = Audit.assertAudited(tenant.id, "book.compiled", everyone.id.toString())
        assertThat(json.readTree(audited.canonical).findValue("attempts").asInt()).isEqualTo(1)
        // The lease is given back.
        assertThat(transactions.inTenant(tenant.id) { bookStore.meeting(brc3.meeting.id) }!!.leaseHolder).isNull()
    }

    @Test
    fun `the sweep finds books left COMPILING once their run's lease has run out, and not while it runs`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        // A run that died with every book COMPILING (PR #409 review B-S2): no PENDING book is left to wake a run.
        commit(
            "update book_meeting set lease_until = now() + interval '1 minute', lease_holder = 'dead' where meeting_id = ?",
            brc3.meeting.id,
        )
        commit("update book set state = 'COMPILING', started_at = now(), version = version + 1 where meeting_id = ?", brc3.meeting.id)
        val waiting = { at: Instant -> transactions.inTenant(tenant.id) { builds.waitingMeetings(at) } }

        assertThat(waiting(Instant.now())).doesNotContainKey(brc3.meeting.id)
        assertThat(waiting(Instant.now().plus(Duration.ofMinutes(2)))).containsKey(brc3.meeting.id)

        commit("update book_meeting set lease_until = now() - interval '1 second' where meeting_id = ?", brc3.meeting.id)
        assertThat(waiting(Instant.now())).containsKey(brc3.meeting.id)
        val swept =
            TenantContext.call(tenant.id) {
                ActorContext.asSystem("book-backfill") { transactions.inTenant(tenant.id) { backfill.sweep() } }
            }
        assertThat(swept).isGreaterThanOrEqualTo(1)
        // The run the sweep asks for takes the books over as any run past a lease does.
        assertThat(compile(brc3.meeting)).isNull()
        assertThat(rows(brc3.meeting)).allSatisfy { assertThat(it.state).isEqualTo(BookState.READY.name) }
        assertThat(waiting(Instant.now().plus(Duration.ofMinutes(2)))).doesNotContainKey(brc3.meeting.id)
    }

    @Test
    fun `of two runs at once one takes the lease and the other comes back later, and no book is compiled twice`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val fetcher = scripted()
        fetcher.gate = CountDownLatch(1)
        val pool = Executors.newSingleThreadExecutor()
        try {
            val first = pool.submit<Duration?> { compile(brc3.meeting) }
            assertThat(fetcher.entered.await(1, TimeUnit.MINUTES)).isTrue()

            assertThat(compile(brc3.meeting)).isEqualTo(BookRuns.LEASE_WAIT)
            fetcher.gate?.countDown()
            assertThat(first.get(2, TimeUnit.MINUTES)).isNull()
        } finally {
            pool.shutdownNow()
        }
        assertThat(rows(brc3.meeting)).allSatisfy {
            assertThat(it.state).isEqualTo(BookState.READY.name)
            assertThat(it.attempts).isZero()
        }
        assertThat(fetcher.fetched.values.map { it.get() }).containsOnly(1)
        assertThat(Audit.entries(tenant.id).count { it.action == "book.compiled" }).isEqualTo(3)
        // A run of an older plan leaves the work to the newer plan's run.
        assertThat(TenantContext.call(tenant.id) { ActorContext.asSystem("book-compile") { runs.run(brc3.meeting.id, -1) } }).isNull()
    }

    @Test
    fun `a book over the page cap is FAILED with TOO_MANY_PAGES, audited, and the other books still compile`() {
        val meeting = meeting()
        val open = addItem(meeting, "Liquidity report")
        val long = addItem(meeting, "Loan file")
        change(meeting, long, ItemChange("Loan file", restrictedTo = listOf(d1.id, d2.id)))
        paper(meeting, open, upload(meeting, "liquidity.pdf", pdf("Liquidity text")), "Liquidity paper")
        paper(meeting, long, upload(meeting, "loan.pdf", Samples.pdf(3_001)), "Loan paper")
        publish(meeting)
        plan(meeting)

        assertThat(compile(meeting)).isNull()

        val named = bookOf(d1, meeting)
        assertThat(rows(meeting)).allSatisfy {
            if (it.id == named.id) {
                assertThat(it.state).isEqualTo(BookState.FAILED.name)
                assertThat(it.error).isEqualTo("TOO_MANY_PAGES")
            } else {
                assertThat(it.state).isEqualTo(BookState.READY.name)
            }
        }
        val failed = Audit.assertAudited(tenant.id, "book.compile.failed", named.id.toString(), actorId = "book-compile")
        assertThat(json.readTree(failed.canonical).findValue("code").asString()).isEqualTo("TOO_MANY_PAGES")
    }

    @Test
    fun `a storage outage puts the books back to PENDING with backoff, and after five retries they are FAILED with GAVE_UP`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val fetcher = scripted()
        fetcher.failing = true

        (1..BookBuilder.MAX_ATTEMPTS).forEach { attempt ->
            assertThat(compile(brc3.meeting)).isEqualTo(BookBuilder.backoff(attempt))
            assertThat(rows(brc3.meeting)).allSatisfy {
                assertThat(it.state).isEqualTo(BookState.PENDING.name)
                assertThat(it.attempts).isEqualTo(attempt)
            }
            // Not due yet: the run leaves the books alone and says when they are.
            val fetches = fetcher.fetched.values.sumOf { it.get() }
            assertThat(compile(brc3.meeting)).isPositive().isLessThanOrEqualTo(BookBuilder.backoff(attempt))
            assertThat(fetcher.fetched.values.sumOf { it.get() }).isEqualTo(fetches)
            commit(
                "update book set started_at = started_at - interval '1 hour', version = version + 1 where meeting_id = ?",
                brc3.meeting.id,
            )
        }
        assertThat(BookBuilder.backoff(BookBuilder.MAX_ATTEMPTS)).isEqualTo(Duration.ofMinutes(16))

        assertThat(compile(brc3.meeting)).isNull()
        assertThat(rows(brc3.meeting)).allSatisfy {
            assertThat(it.state).isEqualTo(BookState.FAILED.name)
            assertThat(it.error).isEqualTo(BookBuilder.GAVE_UP)
        }
        assertThat(Audit.entries(tenant.id).count { it.action == "book.compile.failed" }).isEqualTo(3)
    }

    @Test
    fun `pages_done rises by 100 pages or fewer during a 500-page compile`() {
        val meeting = meeting()
        val item = addItem(meeting, "Annual report")
        paper(meeting, item, upload(meeting, "annual.pdf", pdf("Annual report", pages = 500)), "Annual report")
        publish(meeting)
        plan(meeting)

        val (next, statements) = sqlRecorder.record { compile(meeting) }
        assertThat(next).isNull()
        val book = rows(meeting).single()
        assertThat(book.pagesTotal).isGreaterThan(500)
        val written =
            statements.mapNotNull {
                PROGRESS
                    .find(it)
                    ?.groupValues
                    ?.get(1)
                    ?.toInt()
            }
        val steps = (listOf(0) + written + book.pagesTotal).zipWithNext { a, b -> b - a }
        assertThat(written.size).isGreaterThanOrEqualTo(5)
        assertThat(steps).allSatisfy { assertThat(it).isBetween(0, 100) }
    }

    @Test
    fun `books move only along design E01 §1_3, by guarded updates that a stale version loses`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val (a, b, c) = books(brc3.meeting)

        fun <T> system(block: () -> T): T =
            TenantContext.call(tenant.id) { ActorContext.asSystem("book-compile") { transactions.inTenant(tenant.id, block) } }

        val now = java.time.Instant.now()
        system {
            // PENDING → WAITING → PENDING → COMPILING → PENDING → COMPILING → FAILED → PENDING → SKIPPED → PENDING
            assertThat(builds.move(a.id, a.version, BookState.PENDING, BookState.WAITING)).isTrue()
            assertThat(builds.move(a.id, a.version, BookState.WAITING, BookState.PENDING)).describedAs("stale").isFalse()
            assertThat(builds.move(a.id, a.version + 1, BookState.WAITING, BookState.PENDING)).isTrue()
            assertThat(builds.start(a.id, a.version + 2, now)).isTrue()
            // A second run cannot take a COMPILING book.
            assertThat(builds.start(a.id, a.version + 3, now)).isFalse()
            assertThat(builds.move(a.id, a.version + 3, BookState.COMPILING, BookState.PENDING, attempts = 1)).isTrue()
            assertThat(builds.start(a.id, a.version + 4, now)).isTrue()
            assertThat(builds.move(a.id, a.version + 5, BookState.COMPILING, BookState.FAILED, 1, "TIME_LIMIT")).isTrue()
            assertThat(builds.move(a.id, a.version + 6, BookState.FAILED, BookState.PENDING)).isTrue()
            assertThat(bookStore.skip(a.id, a.version + 7)).isTrue()
            assertThat(bookStore.revive(a.id, a.version + 8, 1, now)).isTrue()
            // WAITING → SKIPPED and FAILED → SKIPPED.
            assertThat(builds.move(b.id, b.version, BookState.PENDING, BookState.WAITING)).isTrue()
            assertThat(bookStore.skip(b.id, b.version + 1)).isTrue()
            assertThat(builds.start(c.id, c.version, now)).isTrue()
            assertThat(builds.move(c.id, c.version + 1, BookState.COMPILING, BookState.FAILED, 0, "SPOOL_FULL")).isTrue()
            assertThat(bookStore.skip(c.id, c.version + 2)).isTrue()
        }
        // Forbidden moves are refused by the guard even when the update names them.
        listOf(
            Triple(a, BookState.PENDING, BookState.READY),
            Triple(a, BookState.PENDING, BookState.FAILED),
            Triple(b, BookState.SKIPPED, BookState.COMPILING),
            Triple(b, BookState.SKIPPED, BookState.WAITING),
        ).forEach { (book, from, to) ->
            val version = system { books(brc3.meeting).single { it.id == book.id }.version }
            assertThatThrownBy {
                system {
                    builds.move(
                        book.id,
                        version,
                        from,
                        to,
                        error = "TIME_LIMIT".takeIf { to == BookState.FAILED },
                    )
                }
            }.describedAs("$from → $to")
                .isInstanceOf(DataAccessException::class.java)
        }
        val compiling = system { books(brc3.meeting).single { it.id == a.id } }
        system { builds.start(a.id, compiling.version, now) }
        assertThatThrownBy { system { builds.move(a.id, compiling.version + 1, BookState.COMPILING, BookState.SKIPPED) } }
            .isInstanceOf(DataAccessException::class.java)
    }

    @Test
    fun `a cancelled meeting's PENDING books are not compiled`() {
        val brc3 = Brc3()
        plan(brc3.meeting)
        val current = checkNotNull(transactions.inTenant(tenant.id) { meetingStore.find(brc3.meeting.id) })
        asUser(secretary.account) { lifecycle.cancel(current.id, current.version, "No quorum") }
        val fetcher = scripted()

        assertThat(compile(brc3.meeting)).isNull()
        assertThat(books(brc3.meeting).map { it.state }).containsOnly(BookState.PENDING)
        assertThat(fetcher.fetched).isEmpty()
    }

    @Test
    fun `with the planning job on, a published agenda's books are planned, and the backfill reaches meetings without books`() {
        // Published while the jobs were off: no plan, as for meetings published before E01.
        val earlier = Brc3()
        assertThat(transactions.inTenant(tenant.id) { bookStore.meeting(earlier.meeting.id) }).isNull()
        // Only the planning job goes through the scheduler. Test contexts share its table, so another context may run a
        // task: planning needs the database only, while a compile needs this context's object storage and its own `jobs`
        // switch, so the compile runs by hand. The nightly BookVolumeIT compiles through the scheduler, in a JVM of its own.
        planScheduler.jobs = true

        val later = Brc3()
        await().atMost(Duration.ofMinutes(2)).until { planned(later.meeting) }
        assertThat(compile(later.meeting)).isNull()
        assertThat(rows(later.meeting).map { it.state }).containsOnly(BookState.READY.name)
        assertThat(BookEventsRecorder.READY.count { it.meetingId == later.meeting.id }).isEqualTo(3)

        val asked =
            TenantContext.call(tenant.id) {
                ActorContext.asSystem("book-backfill") { transactions.inTenant(tenant.id) { backfill.backfill() } }
            }
        assertThat(asked).isGreaterThanOrEqualTo(1)
        await().atMost(Duration.ofMinutes(2)).until { planned(earlier.meeting) }
        assertThat(compile(earlier.meeting)).isNull()
        assertThat(rows(earlier.meeting).map { it.state }).containsOnly(BookState.READY.name)
    }

    /** [meeting]'s three books are planned (PENDING). */
    private fun planned(meeting: MeetingRow): Boolean =
        rows(meeting).let { books -> books.size == 3 && books.all { it.state == BookState.PENDING.name } }

    private companion object {
        /** In titles and paper text; never in a log line or an audit entry. */
        const val CANARY = "Zq7Canary"

        /** A progress write as jOOQ renders it with its value inlined. */
        val PROGRESS = Regex("""set "pages_done" = least\([^,]+, (\d+)\)""")
    }
}
