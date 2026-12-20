package com.memo.book

import com.memo.book.compile.BookFixtures
import com.memo.book.compile.BookWords
import com.memo.book.copy.BookChange
import com.memo.book.copy.ChangeFlag
import com.memo.book.copy.CopyCode
import com.memo.book.job.BookBackfill
import com.memo.book.job.BookBuilder
import com.memo.book.job.PaperFetcher
import com.memo.book.store.BookCopies
import com.memo.book.store.BookState
import com.memo.book.store.CopyBuilds
import com.memo.book.store.CopyState
import com.memo.book.store.MadeCopy
import com.memo.common.context.ActorContext
import com.memo.common.storage.StorageUnavailableException
import com.memo.common.tenant.TenantContext
import com.memo.files.FileContents
import com.memo.files.Files
import com.memo.forum.ForumRole
import com.memo.forum.internal.MemberInput
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK_CHANGE
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.meeting.internal.DeclarationRow
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.BookEventsRecorder
import com.memo.testsupport.Latency
import com.memo.testsupport.Person
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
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
import java.sql.SQLException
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
 * Issuing and making copies (test plan E02 T2 `BookCopyIT`, design E02 §3.1–§3.2, the T2 acceptance criteria): BRC
 * 3/2026's readers get one READY copy each of their book, each book fetched once, audited and announced; revision 2's
 * new paper gives new copies to its two readers only, with what changed; a withdrawn declaration moves `director` to
 * everyone's book with no compile; a key that moves before the copy is made skips it (at the issue and in the run); a
 * killed run is taken over; two runs at once make nothing twice; a storage outage backs off and gives up; a cancelled
 * meeting's copies are skipped; the states move only along design §1.3; another tenant sees nothing; the jobs, the
 * listener and the backfill reach READY copies; no name or title reaches the logs or the audit.
 */
@ExtendWith(OutputCaptureExtension::class)
class BookCopyIT : BookFixture() {
    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var copyBuilds: CopyBuilds

    @Autowired lateinit var bookCopies: BookCopies

    @Autowired lateinit var backfill: BookBackfill

    @Autowired lateinit var files: Files

    @Autowired lateinit var contents: FileContents

    @Autowired lateinit var sqlRecorder: SqlRecorder

    /** In front of the real fetcher: counts the fetches per version, can fail every fetch or hold the first until [gate] opens. */
    private inner class Scripted : PaperFetcher {
        private val real = renditionFetcher
        val fetched = ConcurrentHashMap<UUID, AtomicInteger>()
        val entered = CountDownLatch(1)

        @Volatile var failing = false

        @Volatile var gate: CountDownLatch? = null

        override fun waiting(versionIds: Collection<UUID>): Set<UUID> = real.waiting(versionIds)

        override fun fetch(
            versionId: UUID,
            target: Path,
        ): Boolean {
            fetched.computeIfAbsent(versionId) { AtomicInteger() }.incrementAndGet()
            entered.countDown()
            gate?.await(1, TimeUnit.MINUTES)
            if (failing) throw StorageUnavailableException()
            return real.fetch(versionId, target)
        }
    }

    private fun scripted(): Scripted = Scripted().also { copyBuilder.fetcher = it }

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
     * BRC 3/2026 as the acceptance criteria have it, published, planned and compiled: item 5 restricted to d1 and d2,
     * `director` recused from item 7 (three books); canaries in the titles, the papers' text and director's name.
     */
    private inner class Brc3 {
        val meeting = meeting()
        val item5 = addItem(meeting, "$CANARY-restricted-item")
        val item6 = addItem(meeting, "Liquidity report")
        val item7 = addItem(meeting, "$CANARY-recused-item")
        val file5: UUID
        val declaration: DeclarationRow

        init {
            commit("update identity_user set display_name = ? where id = ?", NAME, director.id)
            change(meeting, item5, ItemChange("$CANARY-restricted-item", restrictedTo = listOf(d1.id, d2.id)))
            file5 = upload(meeting, "credit.pdf", pdf("$CANARY-text-5"))
            paper(meeting, item5, file5, "$CANARY-paper-5")
            paper(meeting, item6, upload(meeting, "liquidity.pdf", pdf("Liquidity text", pages = 3)), "Liquidity paper")
            paper(meeting, item7, upload(meeting, "delta.pdf", pdf("$CANARY-text-7")), "$CANARY-paper-7")
            publish(meeting)
            declaration = declare(director, meeting, item7)
            plan(meeting)
            assertThat(compile(meeting)).isNull()
            assertThat(books(meeting)).hasSize(3).allSatisfy { assertThat(it.state).isEqualTo(BookState.READY) }
        }

        /** Everyone who reads the meeting now. */
        fun readers(): Set<UUID> =
            transactions.inTenant(tenant.id) {
                checkNotNull(planner.readers(meeting.id))
                    .byKey.values
                    .flatten()
                    .toSet()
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

    private fun copyOf(
        person: Person,
        meeting: MeetingRow,
        state: CopyState = CopyState.READY,
    ): BookCopyRecord = copyRows(meeting).filter { it.userId == person.id && it.state == state.name }.maxBy { it.issuedAt }

    private fun bookOf(
        person: Person,
        meeting: MeetingRow,
    ) = books(meeting).single { it.contentKey == key(person, meeting) }

    /** Copy [copy]'s PDF text, every page. */
    private fun text(copy: BookCopyRecord): String {
        val version = checkNotNull(transactions.inTenant(tenant.id) { files.version(checkNotNull(copy.fileVersionId)) })
        val out = ByteArrayOutputStream()
        TenantContext.call(tenant.id) { contents.write(version, out) }
        return Loader.loadPDF(out.toByteArray()).use { PDFTextStripper().getText(it) }
    }

    /** The change a copy carries. */
    private fun change(copy: BookCopyRecord): BookChange =
        transactions.inTenant(tenant.id) {
            BookChange.parse(
                tenantDsl
                    .current()
                    .select(BOOK_CHANGE.SUMMARY)
                    .from(BOOK_CHANGE)
                    .where(BOOK_CHANGE.ID.eq(checkNotNull(copy.changeId)))
                    .fetchSingle()
                    .value1()!!
                    .data(),
            )
        }

    private fun <T> system(block: () -> T): T =
        TenantContext.call(tenant.id) { ActorContext.asSystem("book-copy") { transactions.inTenant(tenant.id, block) } }

    @Test
    fun `each reader gets one READY copy of their book, each book fetched once, audited and announced, no name in the logs`(
        output: CapturedOutput,
    ) {
        val brc3 = Brc3()
        val fetcher = scripted()
        val announced = BookEventsRecorder.COPY_READY.size

        val issued = issue(brc3.meeting)
        assertThat(issued.added).isEqualTo(brc3.readers().size)
        assertThat(issue(brc3.meeting).changed).describedAs("a second issue changes nothing").isFalse()
        assertThat(makeCopies(brc3.meeting)).isNull()

        val copies = copyRows(brc3.meeting)
        assertThat(copies.map { it.userId }).containsExactlyInAnyOrderElementsOf(brc3.readers())
        assertThat(copies).allSatisfy {
            assertThat(it.state).isEqualTo(CopyState.READY.name)
            assertThat(CopyCode.of(it.code!!).value).hasSize(CopyCode.LENGTH)
            assertThat(it.sha256).matches("[0-9a-f]{64}")
            assertThat(it.bytes).isPositive()
            assertThat(it.changeId).describedAs("a first copy has no change").isNull()
            assertThat(it.issuedForRevision).isEqualTo(1)
            assertThat(it.attempts).isZero()
        }
        // Each reader's copy is of the book their key names.
        brc3.readers().forEach { user ->
            val person = listOf(d1, d2, d3, director, secretary, secretary2, chair, vice, observer, guest).firstOrNull { it.id == user }
            if (person != null) assertThat(copies.single { it.userId == user }.bookId).isEqualTo(bookOf(person, brc3.meeting).id)
        }
        // Three books, each fetched once however many copies were made of it.
        val bookVersions = transactions.inTenant(tenant.id) { books(brc3.meeting).map { reads(it.id) } }
        assertThat(fetcher.fetched.keys).containsExactlyInAnyOrderElementsOf(bookVersions)
        assertThat(fetcher.fetched.values.map { it.get() }).containsOnly(1)

        val directorCopy = copyOf(director, brc3.meeting)
        val text = text(directorCopy)
        assertThat(text).contains(NAME, "Copy ${directorCopy.code}", "Liquidity text page 3").doesNotContain("$CANARY-text-7")

        val made = Audit.entries(tenant.id).filter { it.action == "book.copy.made" }
        assertThat(made.map { it.objectId }).containsExactlyInAnyOrderElementsOf(copies.map { it.id.toString() })
        assertThat(made).allSatisfy {
            assertThat(it.actorId).isEqualTo("book-copy")
            assertThat(it.canonical).doesNotContain(CANARY, NAME, "Liquidity")
        }
        val madeForDirector = json.readTree(made.single { it.objectId == directorCopy.id.toString() }.canonical)
        assertThat(madeForDirector.findValue("code").asString()).isEqualTo(directorCopy.code)
        assertThat(madeForDirector.findValue("sha256").asString()).isEqualTo(directorCopy.sha256)
        val issuedAudit = Audit.assertAudited(tenant.id, "book.copies.issued", brc3.meeting.id.toString(), actorId = "book-plan")
        assertThat(json.readTree(issuedAudit.canonical).findValue("new").asInt()).isEqualTo(copies.size)

        val events = BookEventsRecorder.COPY_READY.drop(announced).filter { it.meetingId == brc3.meeting.id }
        assertThat(events.map { Triple(it.copyId, it.userId, it.bookId) })
            .containsExactlyInAnyOrderElementsOf(copies.map { Triple(it.id, it.userId, it.bookId) })
        // Ids, counts, hashes and codes only in the logs: no name, title or paper text (threat model I3).
        assertThat(output.all).doesNotContain(CANARY, NAME, "Liquidity text")
    }

    /** Book [bookId]'s stored file version. */
    private fun reads(bookId: UUID): UUID =
        checkNotNull(
            tenantDsl
                .current()
                .select(com.memo.jooq.tables.references.BOOK.FILE_VERSION_ID)
                .from(com.memo.jooq.tables.references.BOOK)
                .where(
                    com.memo.jooq.tables.references.BOOK.ID
                        .eq(bookId),
                ).fetchSingle()
                .value1(),
        )

    @Test
    fun `revision 2 changing only item 5's paper gives new copies to its two readers only, flagged PAPER_REPLACED`() {
        val brc3 = Brc3()
        assertThat(copies(brc3.meeting)).isNull()
        val before = copyRows(brc3.meeting)

        replace(brc3.file5, pdf("$CANARY-text-5-v2"))
        assertThat(publish(brc3.meeting, "The credit paper was replaced")).isEqualTo(2)
        plan(brc3.meeting)
        // Issued before the new book is READY: nobody's key names a READY book they lack a copy of.
        assertThat(issue(brc3.meeting).changed).isFalse()
        assertThat(compile(brc3.meeting)).isNull()

        // The renewed book's readers: the two named members and the officers who may read item 5 (their view is the same).
        val renewed =
            transactions.inTenant(
                tenant.id,
            ) { checkNotNull(planner.readers(brc3.meeting.id)).byKey.getValue(key(d1, brc3.meeting)) }
        assertThat(renewed).contains(d1.id, d2.id).doesNotContain(d3.id, director.id, observer.id, guest.id)
        val outcome = issue(brc3.meeting)
        assertThat(outcome.added to outcome.skipped).isEqualTo(renewed.size to 0)
        assertThat(makeCopies(brc3.meeting)).isNull()

        val fresh = copyRows(brc3.meeting).filter { it.id !in before.map { b -> b.id } }
        assertThat(fresh.map { it.userId }).containsExactlyInAnyOrderElementsOf(renewed)
        assertThat(fresh).allSatisfy {
            assertThat(it.state).isEqualTo(CopyState.READY.name)
            assertThat(it.issuedForRevision).isEqualTo(2)
            assertThat(it.bookId).isEqualTo(bookOf(d1, brc3.meeting).id)
        }
        // One change for the pair of books, shared by all its readers.
        assertThat(fresh.map { it.changeId }.distinct()).hasSize(1)
        val change = change(fresh.first())
        val line = change.items.single()
        assertThat(line.itemId).isEqualTo(brc3.item5)
        assertThat(line.flags).containsExactly(ChangeFlag.PAPER_REPLACED)
        assertThat(change.removed).isZero()
        val text = text(fresh.first())
        assertThat(text).contains(BookWords.CHANGED_IN_VERSION, "$CANARY-text-5-v2", "Revision 2")
        // The old copies stay READY; their summaries never name anything (no title stored).
        assertThat(copyRows(brc3.meeting).filter { it.id in before.map { b -> b.id } }).allSatisfy {
            assertThat(it.state).isEqualTo(CopyState.READY.name)
        }
        val summaries =
            transactions.inTenant(tenant.id) {
                tenantDsl
                    .current()
                    .select(BOOK_CHANGE.SUMMARY)
                    .from(BOOK_CHANGE)
                    .where(BOOK_CHANGE.MEETING_ID.eq(brc3.meeting.id))
                    .fetch { it.value1()!!.data() }
            }
        assertThat(summaries).singleElement().asString().doesNotContain(CANARY, "Liquidity")
    }

    @Test
    fun `a withdrawn declaration gives director a copy of everyone's book without a compile, flagged NOW_IN_BOOK for item 7`() {
        val brc3 = Brc3()
        assertThat(copies(brc3.meeting)).isNull()
        val everyone = bookOf(d3, brc3.meeting)

        asUser(director.account) {
            declarations.withdraw(brc3.meeting.id, brc3.declaration.id, brc3.declaration.version, "Entered in error")
        }
        val planned = plan(brc3.meeting) as com.memo.book.plan.PlanOutcome.Planned
        assertThat(planned.added).isZero()
        val outcome = issue(brc3.meeting)
        assertThat(outcome.added to outcome.skipped).isEqualTo(1 to 0)
        assertThat(makeCopies(brc3.meeting)).isNull()

        assertThat(books(brc3.meeting).map { it.state }).doesNotContain(BookState.PENDING, BookState.COMPILING)
        val copy = copyOf(director, brc3.meeting)
        assertThat(copy.bookId).isEqualTo(everyone.id)
        assertThat(change(copy).items.single { it.itemId == brc3.item7 }.flags).contains(ChangeFlag.NOW_IN_BOOK)
        assertThat(text(copy)).contains(NAME, "$CANARY-text-7")
        assertThat(copyRows(brc3.meeting).count { it.userId == director.id }).isEqualTo(2)
    }

    @Test
    fun `a key that moves before the copy is made skips it, at the issue and in the run's own check`() {
        val brc3 = Brc3()
        issue(brc3.meeting)
        val own = copyOf(director, brc3.meeting, CopyState.PENDING)
        asUser(director.account) {
            declarations.withdraw(brc3.meeting.id, brc3.declaration.id, brc3.declaration.version, "Entered in error")
        }

        // The run's check: the key moved and no issue has run yet; the copy is SKIPPED, not made.
        assertThat(makeCopies(brc3.meeting)).isNull()
        assertThat(copyRows(brc3.meeting).single { it.id == own.id }.state).isEqualTo(CopyState.SKIPPED.name)
        assertThat(copyRows(brc3.meeting).single { it.id == own.id }.fileVersionId).isNull()
        assertThat(Audit.entries(tenant.id).filter { it.action == "book.copy.made" }.map { it.objectId }).doesNotContain(own.id.toString())

        // The issue gives director everyone's book; declared again, the old copy is wanted anew and the PENDING one skipped.
        plan(brc3.meeting)
        assertThat(issue(brc3.meeting).added).isEqualTo(1)
        val moved = copyOf(director, brc3.meeting, CopyState.PENDING)
        val again = declare(director, brc3.meeting, brc3.item7)
        assertThat(again.id).isNotNull()
        plan(brc3.meeting)
        val outcome = issue(brc3.meeting)
        assertThat(outcome.revived to outcome.skipped).isEqualTo(1 to 1)
        assertThat(copyRows(brc3.meeting).single { it.id == moved.id }.state).isEqualTo(CopyState.SKIPPED.name)
        assertThat(copyRows(brc3.meeting).single { it.id == own.id }.state).isEqualTo(CopyState.PENDING.name)
        assertThat(makeCopies(brc3.meeting)).isNull()
        assertThat(copyOf(director, brc3.meeting).id).isEqualTo(own.id)
    }

    @Test
    fun `a run killed mid-copy is taken over once its lease expires, the copy PENDING again with one attempt, then READY`() {
        val brc3 = Brc3()
        issue(brc3.meeting)
        val copy = copyOf(d3, brc3.meeting, CopyState.PENDING)
        commit(
            "update book_meeting set copy_lease_until = now() + interval '1 minute', copy_lease_holder = 'dead' where meeting_id = ?",
            brc3.meeting.id,
        )
        commit("update book_copy set state = 'MAKING', started_at = now(), version = version + 1 where id = ?", copy.id)

        assertThat(makeCopies(brc3.meeting)).isEqualTo(com.memo.book.copy.CopyRuns.LEASE_WAIT)
        assertThat(copyRows(brc3.meeting).map { it.state }).doesNotContain(CopyState.READY.name)

        commit("update book_meeting set copy_lease_until = now() - interval '1 second' where meeting_id = ?", brc3.meeting.id)
        assertThat(makeCopies(brc3.meeting)).isNull()
        assertThat(copyRows(brc3.meeting)).allSatisfy { assertThat(it.state).isEqualTo(CopyState.READY.name) }
        assertThat(copyRows(brc3.meeting).single { it.id == copy.id }.attempts).isEqualTo(1)
        val audited = Audit.assertAudited(tenant.id, "book.copy.made", copy.id.toString())
        assertThat(json.readTree(audited.canonical).findValue("attempts").asInt()).isEqualTo(1)
        assertThat(transactions.inTenant(tenant.id) { bookStore.meeting(brc3.meeting.id) }!!.copySeq).isPositive()
        val holder =
            transactions.inTenant(tenant.id) {
                tenantDsl
                    .current()
                    .select(com.memo.jooq.tables.references.BOOK_MEETING.COPY_LEASE_HOLDER)
                    .from(com.memo.jooq.tables.references.BOOK_MEETING)
                    .where(
                        com.memo.jooq.tables.references.BOOK_MEETING.MEETING_ID
                            .eq(brc3.meeting.id),
                    ).fetchSingle()
                    .value1()
            }
        assertThat(holder).describedAs("the lease is given back").isNull()
    }

    @Test
    fun `of two runs at once one takes the lease and the other comes back later, and no copy is made twice`() {
        val brc3 = Brc3()
        issue(brc3.meeting)
        val fetcher = scripted()
        fetcher.gate = CountDownLatch(1)
        val pool = Executors.newSingleThreadExecutor()
        try {
            val first = pool.submit<Duration?> { makeCopies(brc3.meeting) }
            assertThat(fetcher.entered.await(1, TimeUnit.MINUTES)).isTrue()

            assertThat(makeCopies(brc3.meeting)).isEqualTo(com.memo.book.copy.CopyRuns.LEASE_WAIT)
            fetcher.gate?.countDown()
            assertThat(first.get(2, TimeUnit.MINUTES)).isNull()
        } finally {
            pool.shutdownNow()
        }
        val copies = copyRows(brc3.meeting)
        assertThat(copies).allSatisfy {
            assertThat(it.state).isEqualTo(CopyState.READY.name)
            assertThat(it.attempts).isZero()
        }
        assertThat(fetcher.fetched.values.map { it.get() }).containsOnly(1)
        assertThat(Audit.entries(tenant.id).count { it.action == "book.copy.made" }).isEqualTo(copies.size)
        // A run of an older issue leaves the work to the newer issue's run.
        assertThat(TenantContext.call(tenant.id) { ActorContext.asSystem("book-copy") { copyRuns.run(brc3.meeting.id, -1) } }).isNull()
    }

    @Test
    fun `a storage outage puts the copies back to PENDING with backoff, and after five retries they are FAILED with GAVE_UP`() {
        val brc3 = Brc3()
        issue(brc3.meeting)
        val count = copyRows(brc3.meeting).size
        val fetcher = scripted()
        fetcher.failing = true

        (1..BookBuilder.MAX_ATTEMPTS).forEach { attempt ->
            assertThat(makeCopies(brc3.meeting)).isEqualTo(BookBuilder.backoff(attempt))
            assertThat(copyRows(brc3.meeting)).allSatisfy {
                assertThat(it.state).isEqualTo(CopyState.PENDING.name)
                assertThat(it.attempts).isEqualTo(attempt)
            }
            // Not due yet: the run leaves the copies alone and says when they are.
            val fetches = fetcher.fetched.values.sumOf { it.get() }
            assertThat(makeCopies(brc3.meeting)).isPositive().isLessThanOrEqualTo(BookBuilder.backoff(attempt))
            assertThat(fetcher.fetched.values.sumOf { it.get() }).isEqualTo(fetches)
            commit(
                "update book_copy set started_at = started_at - interval '1 hour', version = version + 1 where meeting_id = ?",
                brc3.meeting.id,
            )
        }

        assertThat(makeCopies(brc3.meeting)).isNull()
        assertThat(copyRows(brc3.meeting)).allSatisfy {
            assertThat(it.state).isEqualTo(CopyState.FAILED.name)
            assertThat(it.error).isEqualTo(BookBuilder.GAVE_UP)
        }
        assertThat(Audit.entries(tenant.id).count { it.action == "book.copy.failed" }).isEqualTo(count)
        // A failed copy still wanted is not issued again (an officer asks for it, T3).
        assertThat(issue(brc3.meeting).changed).isFalse()
    }

    @Test
    fun `a cancelled meeting skips its unmade copies, and nothing is made`() {
        val brc3 = Brc3()
        issue(brc3.meeting)
        val count = copyRows(brc3.meeting).size
        val current = checkNotNull(transactions.inTenant(tenant.id) { meetingStore.find(brc3.meeting.id) })
        asUser(secretary.account) { lifecycle.cancel(current.id, current.version, "No quorum") }
        val fetcher = scripted()

        val outcome = issue(brc3.meeting)
        assertThat(outcome.skipped).isEqualTo(count)
        assertThat(makeCopies(brc3.meeting)).isNull()
        assertThat(copyRows(brc3.meeting)).allSatisfy { assertThat(it.state).isEqualTo(CopyState.SKIPPED.name) }
        assertThat(fetcher.fetched).isEmpty()
    }

    @Test
    fun `issue for 60 readers inserts their copies in one statement, and answers within its budget`() {
        // Design E02 §5: `issue` for 60 readers < 150 ms, reusing the planner's readers and one set-based insert.
        repeat(EXTRA_MEMBERS) {
            val user = accounts.anActiveUser(transactions, tenant, aPassword()).id.value
            asUser(admin) { members.add(brc, MemberInput(userId = user, role = ForumRole.MEMBER)) }
        }
        // A first meeting warms the issue's code paths, so the second's first issue is timed as a running node's would be.
        val (warm, meeting) = List(2) { compiledWithOnePaper() }
        issue(warm)

        val (first, statements) = sqlRecorder.record { timed { issue(meeting) } }
        val readers = copyRows(meeting).size
        assertThat(readers).isGreaterThanOrEqualTo(MIN_READERS)
        assertThat(first.first.added).isEqualTo(readers)
        assertThat(statements.filter { it.trimStart().lowercase().startsWith("insert into") && "book_copy" in it.lowercase() })
            .describedAs("the copies are inserted in one statement")
            .hasSize(1)
        assertThat(statements).describedAs("statements of the first issue for %d readers", readers).hasSizeLessThan(MAX_STATEMENTS)

        // Every later plan issues again: nothing new to insert, the same reads.
        val p95 = Latency.p95(WARM_UP, RUNS) { assertThat(issue(meeting).changed).isFalse() }
        println("BookCopyIT budget: issue for $readers readers: first ${first.second} ms (${statements.size} statements), p95 $p95 ms")
        // Held to twice the budget, as the other performance checks of the normal suite are (testsupport/Latency).
        assertThat(p95).describedAs("issue for %d readers (ms)", readers).isLessThan(2 * ISSUE_BUDGET_MS)
    }

    /** A meeting of the committee with one item and its paper, published, planned and compiled. */
    private fun compiledWithOnePaper(): MeetingRow {
        val meeting = meeting()
        val item = addItem(meeting, "Liquidity report")
        paper(meeting, item, upload(meeting, "liquidity.pdf", pdf("Liquidity text")), "Liquidity paper")
        publish(meeting)
        plan(meeting)
        assertThat(compile(meeting)).isNull()
        return meeting
    }

    /** [block] and how long it took, in milliseconds. */
    private fun <T> timed(block: () -> T): Pair<T, Long> {
        val started = System.nanoTime()
        val result = block()
        return result to Duration.ofNanos(System.nanoTime() - started).toMillis()
    }

    @Test
    fun `copies move only along design E02 §1_3, by guarded updates that a stale version loses, and a READY copy stays as it is`() {
        val brc3 = Brc3()
        issue(brc3.meeting)
        val (a, b, c) = copyRows(brc3.meeting)
        val now = Instant.now()
        val made = MadeCopy(UUID.randomUUID(), UUID.randomUUID(), "0".repeat(64), 1, now)
        system {
            // PENDING → MAKING → PENDING → MAKING → FAILED → PENDING → SKIPPED → PENDING
            assertThat(copyBuilds.start(a.id, a.version!!, "AAAAAAAA", now)).isTrue()
            assertThat(copyBuilds.start(a.id, a.version!!, "AAAAAAAB", now)).describedAs("stale").isFalse()
            // A second run cannot take a MAKING copy.
            assertThat(copyBuilds.start(a.id, a.version!! + 1, "AAAAAAAB", now)).isFalse()
            assertThat(copyBuilds.move(a.id, a.version!! + 1, CopyState.MAKING, CopyState.PENDING, attempts = 1)).isTrue()
            assertThat(copyBuilds.start(a.id, a.version!! + 2, "AAAAAAAC", now)).isTrue()
            // The code drawn first is kept by later attempts.
            assertThat(copyBuilds.code(a.id)).isEqualTo("AAAAAAAA")
            assertThat(copyBuilds.move(a.id, a.version!! + 3, CopyState.MAKING, CopyState.FAILED, 1, "TIME_LIMIT")).isTrue()
            assertThat(copyBuilds.move(a.id, a.version!! + 4, CopyState.FAILED, CopyState.PENDING)).isTrue()
            assertThat(bookCopies.skip(a.id, a.version!! + 5)).isTrue()
            assertThat(bookCopies.revive(a.id, a.version!! + 6, null, 1, now)).isTrue()
            // FAILED → SKIPPED.
            assertThat(copyBuilds.start(b.id, b.version!!, "BBBBBBBB", now)).isTrue()
            assertThat(copyBuilds.move(b.id, b.version!! + 1, CopyState.MAKING, CopyState.FAILED, 0, "SPOOL_FULL")).isTrue()
            assertThat(bookCopies.skip(b.id, b.version!! + 2)).isTrue()
            // MAKING → READY.
            assertThat(copyBuilds.start(c.id, c.version!!, "CCCCCCCC", now)).isTrue()
            assertThat(copyBuilds.ready(c.id, c.version!! + 1, made)).isTrue()
        }
        // Another copy's code is refused.
        val d = copyRows(brc3.meeting).first { it.state == CopyState.PENDING.name && it.id != a.id }
        assertThatThrownBy { system { copyBuilds.start(d.id, d.version!!, "CCCCCCCC", now) } }.isInstanceOf(DataAccessException::class.java)

        fun version(id: UUID) = copyRows(brc3.meeting).single { it.id == id }.version!!
        // Forbidden moves are refused by the guard even when the update names them.
        listOf(
            Triple(a, CopyState.PENDING, CopyState.READY),
            Triple(b, CopyState.SKIPPED, CopyState.MAKING),
            Triple(c, CopyState.READY, CopyState.PENDING),
            Triple(c, CopyState.READY, CopyState.SKIPPED),
        ).forEach { (copy, from, to) ->
            assertThatThrownBy { system { copyBuilds.move(copy.id, version(copy.id), from, to) } }
                .describedAs("$from → $to")
                .isInstanceOf(DataAccessException::class.java)
        }
        system { copyBuilds.start(a.id, version(a.id), "AAAAAAAA", now) }
        assertThatThrownBy { system { copyBuilds.move(a.id, version(a.id), CopyState.MAKING, CopyState.SKIPPED) } }
            .isInstanceOf(DataAccessException::class.java)
        // A drawn code never changes; a READY copy changes only its notice time, once.
        assertThatThrownBy { commit("update book_copy set code = 'ZZZZZZZZ', version = version + 1 where id = ?", a.id) }
            .isInstanceOf(DataAccessException::class.java)
        assertThatThrownBy { commit("update book_copy set sha256 = ?, version = version + 1 where id = ?", "1".repeat(64), c.id) }
            .isInstanceOf(DataAccessException::class.java)
        commit("update book_copy set notified_at = now(), version = version + 1 where id = ?", c.id)
        assertThatThrownBy { commit("update book_copy set notified_at = now(), version = version + 1 where id = ?", c.id) }
            .isInstanceOf(DataAccessException::class.java)
        assertThatThrownBy { commit("update book_copy set attempts = 3 where id = ?", d.id) }
            .describedAs("the version moves by one")
            .isInstanceOf(DataAccessException::class.java)
    }

    @Test
    fun `another tenant neither sees nor changes the copies or the changes, and nothing is deleted`() {
        val brc3 = Brc3()
        assertThat(copies(brc3.meeting)).isNull()
        replace(brc3.file5, pdf("Second version"))
        publish(brc3.meeting, "Replaced")
        plan(brc3.meeting)
        compile(brc3.meeting)
        assertThat(copies(brc3.meeting)).isNull()
        val copy = copyRows(brc3.meeting).first()
        val changeId = copyRows(brc3.meeting).firstNotNullOf { it.changeId }

        val b = registry.aTestTenant(transactions, settings, "copyb", mfaRequired = false)
        assertThat(
            TenantContext
                .call(b.id) {
                    ActorContext.asSystem("book-plan") { transactions.inTenant(b.id) { copyPlanner.issue(brc3.meeting.id) } }
                }.changed,
        ).isFalse()
        AppRoleJdbc.inTransaction(b.id) { c ->
            listOf("book_copy", "book_change").forEach {
                assertThat(c.long("select count(*) from $it where tenant_id = ?", tenant.id.value)).describedAs(it).isZero()
                assertThat(c.long("select count(*) from $it where meeting_id = ?", brc3.meeting.id)).describedAs(it).isZero()
            }
            assertThat(c.update("update book_copy set notified_at = now(), version = version + 1 where id = ?", copy.id)).isZero()
            assertThat(c.update("update book_meeting set copy_seq = copy_seq + 1 where meeting_id = ?", brc3.meeting.id)).isZero()
        }
        assertThatThrownBy {
            AppRoleJdbc.inTransaction(b.id) { c ->
                c.update(
                    "insert into book_change (id, tenant_id, meeting_id, to_book_id, summary, items_changed, created_at) " +
                        "values (?, ?, ?, ?, '{}'::jsonb, 0, now())",
                    UUID.randomUUID(),
                    tenant.id.value,
                    brc3.meeting.id,
                    copy.bookId,
                )
            }
        }.isInstanceOf(SQLException::class.java)
        // Nothing is deleted, and a change is written once.
        listOf(
            "delete from book_copy where id = ?" to copy.id,
            "delete from book_change where id = ?" to changeId,
            "update book_change set items_changed = 0 where id = ?" to changeId,
        ).forEach { (sql, id) ->
            assertThatThrownBy { AppRoleJdbc.inTransaction(tenant.id) { c -> c.update(sql, id) } }
                .describedAs(sql)
                .isInstanceOf(SQLException::class.java)
        }
    }

    @Test
    fun `with the jobs on, a READY book issues its copies, and the backfill reaches meetings whose copies were never issued`() {
        // Compiled while the copy jobs were off: no copies, as for books made before E02.
        val earlier = Brc3()
        assertThat(copyRows(earlier.meeting)).isEmpty()
        copyScheduler.jobs = true

        // A READY book asks for an issue (one per book). Test contexts share the scheduler table: the issue needs only the
        // database, but the run may be taken by any context, so the copies are made by hand once issued.
        val later = Brc3()
        await().atMost(Duration.ofMinutes(2)).until { copyRows(later.meeting).size == later.readers().size }
        val asked = system { backfill.backfill() }
        assertThat(asked).isGreaterThanOrEqualTo(1)
        await().atMost(Duration.ofMinutes(2)).until { copyRows(earlier.meeting).size == earlier.readers().size }
        copyScheduler.jobs = false

        listOf(later, earlier).forEach { brc3 ->
            await().atMost(Duration.ofMinutes(3)).pollInterval(Duration.ofSeconds(1)).until {
                makeCopies(brc3.meeting) == null && copyRows(brc3.meeting).all { it.state == CopyState.READY.name }
            }
        }
    }

    private companion object {
        /** In titles and paper text; never in a log line or an audit entry. */
        const val CANARY = "Zq7Canary"

        /** Director's display name: on every page of their copy, never in a log line, an audit entry or a stored row. */
        const val NAME = "Farida Qx9Rahman"

        /** Members added to the fixture's committee for the issue budget: 60 readers and more. */
        const val EXTRA_MEMBERS = 53
        const val MIN_READERS = 60

        /** 26 measured (the readers' views, the audit); a statement per reader would pass 60. */
        const val MAX_STATEMENTS = 40
        const val ISSUE_BUDGET_MS = 150L
        const val WARM_UP = 3
        const val RUNS = 20
    }
}
