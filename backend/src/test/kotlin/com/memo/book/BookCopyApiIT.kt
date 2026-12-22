package com.memo.book

import com.memo.book.compile.BookFixtures
import com.memo.book.copy.CopyCode
import com.memo.book.job.PaperFetcher
import com.memo.book.store.BookState
import com.memo.book.store.CopyBuilds
import com.memo.book.store.CopyState
import com.memo.common.authz.Permission
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.meeting.internal.DeclarationRow
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.MeetingRow
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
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
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.nio.file.Path
import java.time.Instant
import java.util.UUID
import java.nio.file.Files as NioFiles

/**
 * The officers' copies API (E02 T3, design E02 §4, §4.1): the status with the copies' progress, the waiting papers, the
 * papers that could not be included (titles only for an officer who may read them) and the page cap; what changed in
 * revision 2 (titles within the caller's view, counts only for a recused secretary); opening someone's copy with ranges,
 * audited once with its owner; older copies listed and opened while within the owner's view, never after a later
 * declaration; every cell of the matrix for the new endpoints; "Compile again" putting a FAILED copy back in line; and the
 * response-time budgets.
 */
class BookCopyApiIT : BookFixture() {
    @Autowired lateinit var copyBuilds: CopyBuilds

    /**
     * BRC 3/2026 (the T2 fixture): item 5 restricted to d1 and d2, `director` recused from item 7 and named "Demo Director",
     * every paper with its own text; published and planned. [compiled] compiles its books, and [copied] makes the copies.
     */
    private inner class Brc3(
        compiled: Boolean = true,
    ) {
        val meeting = meeting()
        val item5 = addItem(meeting, "Credit facility")
        val item6 = addItem(meeting, "Liquidity report")
        val item7 = addItem(meeting, "Term loan, Delta Textiles")
        val file5: UUID
        val declaration: DeclarationRow
        val base = "/api/v1/meetings/${meeting.id}/book"

        init {
            commit("update identity_user set display_name = ? where id = ?", DIRECTOR_NAME, director.id)
            change(meeting, item5, ItemChange("Credit facility", restrictedTo = listOf(d1.id, d2.id)))
            file5 = upload(meeting, "credit.pdf", pdf("Credit text"))
            paper(meeting, item5, file5, "Credit paper")
            paper(meeting, item6, upload(meeting, "liquidity.pdf", pdf("Liquidity text", pages = 3)), "Liquidity paper")
            paper(meeting, item7, upload(meeting, "delta.pdf", pdf("Delta text")), "Delta paper")
            publish(meeting)
            declaration = declare(director, meeting, item7)
            plan(meeting)
            if (compiled) {
                assertThat(compile(meeting)).isNull()
                assertThat(books(meeting)).allSatisfy { assertThat(it.state).isEqualTo(BookState.READY) }
            }
        }

        fun copied() = also { assertThat(copies(meeting)).isNull() }

        /** Everyone who reads the meeting now. */
        fun readers(): Set<UUID> =
            transactions.inTenant(tenant.id) {
                checkNotNull(planner.readers(meeting.id))
                    .byKey.values
                    .flatten()
                    .toSet()
            }

        /** Revision 2: item 5's paper replaced, planned, compiled, and the new copies made. */
        fun revised() {
            replace(file5, pdf("Credit text, revised"))
            assertThat(publish(meeting, "The credit paper was replaced")).isEqualTo(2)
            plan(meeting)
            assertThat(compile(meeting)).isNull()
            copied()
        }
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

    private fun bookOf(
        person: Person,
        meeting: MeetingRow,
    ): UUID = books(meeting).single { it.contentKey == key(person, meeting) }.id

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

    private fun compileAgain(
        brc3: Brc3,
        person: Person,
        key: String = UUID.randomUUID().toString(),
    ) = send(HttpMethod.POST, "${brc3.base}/compile", person, "{}", mapOf("Idempotency-Key" to key))

    private fun MvcTestResult.text(): String = Loader.loadPDF(response.contentAsByteArray).use { PDFTextStripper().getText(it) }

    private fun JsonNode.counts(): List<Int> = listOf("wanted", "ready", "making", "pending", "failed").map { this[it].asInt() }

    @Test
    fun `while copies are made the status counts them below the wanted, and READY with the caller's own copy when done`() {
        val brc3 = Brc3()
        val readers = brc3.readers().size
        val before = read(brc3.base, secretary.session).json()
        assertThat(before["copiesState"].asString()).isEqualTo("MAKING")
        assertThat(before["copies"].counts()).containsExactly(readers, 0, 0, readers, 0)
        assertThat(before.absent("myCopyId")).isTrue()

        issue(brc3.meeting)
        val issued = read(brc3.base, secretary.session).json()
        assertThat(issued["copies"]["ready"].asInt()).isLessThan(issued["copies"]["wanted"].asInt())
        assertThat(issued["copiesState"].asString()).isEqualTo("MAKING")
        // Per book: its readers' copies.
        assertThat(issued["books"].list().sumOf { it["copies"]["wanted"].asInt() }).isEqualTo(readers)
        issued["books"].list().forEach { assertThat(it["copies"]["wanted"].asInt()).isEqualTo(it["readers"].asInt()) }

        assertThat(makeCopies(brc3.meeting)).isNull()
        val done = read(brc3.base, secretary.session).json()
        assertThat(done["copiesState"].asString()).isEqualTo("READY")
        assertThat(done["copies"].counts()).containsExactly(readers, readers, 0, 0, 0)
        assertThat(done["myCopyId"].asString()).isEqualTo(copyOf(secretary, brc3.meeting).id.toString())
        assertThat(done["pageCap"].asInt()).isEqualTo(3_000)
        assertThat(done["waitingPapers"].asInt()).isZero()
        assertThat(done["unavailablePapers"].asInt()).isZero()

        // The tenant's page cap.
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("test") { transactions.inTenant(tenant.id) { settings.put("book.pages.max", "600") } }
        }
        assertThat(read(brc3.base, secretary.session).json()["pageCap"].asInt()).isEqualTo(600)
    }

    @Test
    fun `waiting books count their papers still converting, and a paper not included is named only to those who may read it`() {
        val waiting = Brc3(compiled = false)
        builder.fetcher =
            object : PaperFetcher {
                override fun waiting(versionIds: Collection<UUID>) = versionIds.toSet()

                override fun fetch(
                    versionId: UUID,
                    target: Path,
                ) = renditionFetcher.fetch(versionId, target)
            }
        compile(waiting.meeting)
        val status = read(waiting.base, secretary.session).json()
        assertThat(status["state"].asString()).isEqualTo("WAITING")
        // Credit, liquidity and delta: each paper counted once over the books.
        assertThat(status["waitingPapers"].asInt()).isEqualTo(3)

        // Item 7's paper cannot be fetched: "could not be included" in the books that carry it.
        builder.fetcher = renditionFetcher
        val brc3 = Brc3(compiled = false)
        declare(secretary2, brc3.meeting, brc3.item7)
        plan(brc3.meeting)
        val delta = planOf(bookOf(d3, brc3.meeting)).papers.single { it.title == "Delta paper" }
        builder.fetcher =
            object : PaperFetcher {
                override fun waiting(versionIds: Collection<UUID>) = renditionFetcher.waiting(versionIds)

                override fun fetch(
                    versionId: UUID,
                    target: Path,
                ) = versionId != delta.fileVersionId && renditionFetcher.fetch(versionId, target)
            }
        assertThat(compile(brc3.meeting)).isNull()
        val ofSecretary = read(brc3.base, secretary.session).json()
        assertThat(ofSecretary["unavailablePapers"].asInt()).isEqualTo(1)
        assertThat(ofSecretary["unavailable"].list().map { it["paperId"].asString() to it["title"].asString() })
            .containsExactly(delta.paperId.toString() to "Delta paper")
        // The secretary recused from item 7 may not read its paper: the count only.
        val ofRecused = read(brc3.base, secretary2.session)
        assertThat(ofRecused.json()["unavailablePapers"].asInt()).isEqualTo(1)
        assertThat(ofRecused.json()["unavailable"].list()).isEmpty()
        assertThat(ofRecused.response.contentAsString).doesNotContain("Delta paper")
    }

    @Test
    fun `revision 2's changes - one group with item 5 replaced and its title, the rest unchanged, counts only when recused`() {
        val brc3 = Brc3().copied()
        brc3.revised()
        val renewed =
            transactions.inTenant(
                tenant.id,
            ) { checkNotNull(planner.readers(brc3.meeting.id)).byKey.getValue(key(d1, brc3.meeting)) }

        val changes = read("${brc3.base}/changes?revision=2", secretary.session)
        assertThat(changes).hasStatusOk()
        val json = changes.json()
        assertThat(json["newVersionFor"].asInt()).isEqualTo(renewed.size)
        assertThat(json["unchanged"].asInt()).isEqualTo(brc3.readers().size - renewed.size)
        val group = json["groups"].list().single()
        assertThat(group["readers"].asInt()).isEqualTo(renewed.size)
        assertThat(group["toBookId"].asString()).isEqualTo(bookOf(d1, brc3.meeting).toString())
        assertThat(group["fromBookId"].asString()).isNotEqualTo(group["toBookId"].asString())
        val line = group["items"].list().single()
        assertThat(line["flags"].list().map { it.asString() }).containsExactly("PAPER_REPLACED")
        assertThat(line["title"].asString()).isEqualTo("Credit facility")
        assertThat(json["countsOnly"].asBoolean()).isFalse()
        // Revision 1: everyone's first copy, nothing changed.
        val first = read("${brc3.base}/changes?revision=1", secretary.session).json()
        assertThat(first["newVersionFor"].asInt()).isEqualTo(brc3.readers().size)
        assertThat(first["groups"].list()).allSatisfy {
            assertThat(it.absent("fromBookId")).isTrue()
            assertThat(it["items"].list()).isEmpty()
        }
        // A revision not published: 404.
        assertThat(read("${brc3.base}/changes?revision=3", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("${brc3.base}/changes?revision=0", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)

        // A secretary recused from an item: counts only.
        declare(secretary2, brc3.meeting, brc3.item7)
        val recused = read("${brc3.base}/changes?revision=2", secretary2.session)
        assertThat(recused).hasStatusOk()
        assertThat(recused.json()["countsOnly"].asBoolean()).isTrue()
        assertThat(
            recused
                .json()["groups"]
                .list()
                .single()
                .absent("items"),
        ).isTrue()
        assertThat(
            recused
                .json()["groups"]
                .list()
                .single()["itemsChanged"]
                .asInt(),
        ).isEqualTo(1)
        assertThat(recused.response.contentAsString).doesNotContain("Credit facility")
    }

    @Test
    fun `the secretary opens director's copy with ranges, carrying their name, audited once as book copy opened with its owner`() {
        val brc3 = Brc3().copied()
        val copy = copyOf(director, brc3.meeting)
        val asDirector = read("${brc3.base}/as/${director.id}", secretary.session).json()
        assertThat(asDirector["copy"]["copyId"].asString()).isEqualTo(copy.id.toString())
        assertThat(asDirector["copy"]["state"].asString()).isEqualTo("READY")
        assertThat(asDirector["copy"]["code"].asString()).isEqualTo(copy.code)
        assertThat(asDirector["versions"].list()).isEmpty()

        val uri = "${brc3.base}/copies/${copy.id}/content"
        val first = ranged(uri, secretary, "bytes=0-1023")
        assertThat(first).hasStatus(HttpStatus.PARTIAL_CONTENT)
        assertThat(first.response.getHeader(HttpHeaders.CONTENT_RANGE)).startsWith("bytes 0-1023/")
        assertThat(ranged(uri, secretary, "bytes=1024-2047")).hasStatus(HttpStatus.PARTIAL_CONTENT)
        val whole = read(uri, secretary.session)
        assertThat(whole).hasStatusOk()
        assertThat(whole.text()).contains(DIRECTOR_NAME, "Copy ${copy.code}").doesNotContain("Delta text")

        val opened = Audit.entries(tenant.id).filter { it.action == "book.copy.opened" && it.objectId == copy.id.toString() }
        assertThat(opened).hasSize(1)
        assertThat(opened.single().actorId).isEqualTo(secretary.id.toString())
        assertThat(opened.single().canonical).contains(director.id.toString(), copy.code).doesNotContain(DIRECTOR_NAME)
        // Another meeting's copy id, or none: 404.
        assertThat(read("${brc3.base}/copies/${UUID.randomUUID()}/content", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `an older copy within the owner's view is listed and opens, and after a later declaration on its item it is neither`() {
        val brc3 = Brc3().copied()
        val older = copyOf(d1, brc3.meeting)
        brc3.revised()
        val current = copyOf(d1, brc3.meeting)
        assertThat(current.id).isNotEqualTo(older.id)

        val asD1 = read("${brc3.base}/as/${d1.id}", secretary.session).json()
        assertThat(asD1["copy"]["copyId"].asString()).isEqualTo(current.id.toString())
        val versions = asD1["versions"].list()
        assertThat(versions.map { it["copyId"].asString() }).containsExactly(older.id.toString())
        assertThat(versions.single()["revision"].asInt()).isEqualTo(1)
        assertThat(read("${brc3.base}/copies/${older.id}/content", secretary.session)).hasStatusOk()

        // d1 declares on item 5, which both their copies hold: neither is listed nor served again, at once.
        declare(d1, brc3.meeting, brc3.item5)
        val after = read("${brc3.base}/as/${d1.id}", secretary.session).json()
        assertThat(after["versions"].list()).isEmpty()
        assertThat(after.absent("copy")).isTrue()
        assertThat(read("${brc3.base}/copies/${older.id}/content", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("${brc3.base}/copies/${current.id}/content", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `every cell of the matrix for copies and changes - officers by role, everyone else and another tenant 404`() {
        val brc3 = Brc3().copied()
        val rows = copyRows(brc3.meeting)
        val copies = rows.map { it.id }

        // E03 T3 opened a copy's PDF to its owner (MemberBookApiIT): everyone else's copy stays 404 here.
        fun calls(person: Person): List<MvcTestResult> =
            listOf(read("${brc3.base}/changes?revision=1", person.session)) +
                rows.filter { it.userId != person.id }.map { read("${brc3.base}/copies/${it.id}/content", person.session) }

        // A member, a guest, an item attendee, forum.read, an outsider, the vice-chair while a chair is in office.
        listOf(d3, guest, presenter, auditor, outsider, vice).forEach { person ->
            calls(person).forEach {
                assertThat(it).describedAs("${it.mvcResult.request.requestURI} as ${person.id}").hasStatus(HttpStatus.NOT_FOUND)
            }
        }

        // The chair: changes, and someone's copy within their view.
        assertThat(read("${brc3.base}/changes?revision=1", chair.session)).hasStatusOk()
        assertThat(read("${brc3.base}/copies/${copyOf(director, brc3.meeting).id}/content", chair.session)).hasStatusOk()

        // forums.manage without a seat: changes, and someone's copy within their view; none of their own.
        val manager = person(clearance = 1)
        asUser(admin) { access.grantCustom(manager.id, "Committee administration", setOf(Permission.FORUMS_MANAGE)) }
        val managed = read(brc3.base, manager.session).json()
        assertThat(managed.absent("myCopyId")).isTrue()
        assertThat(read("${brc3.base}/changes?revision=1", manager.session)).hasStatusOk()
        assertThat(read("${brc3.base}/copies/${copyOf(d3, brc3.meeting).id}/content", manager.session)).hasStatusOk()

        // A secretary recused from item 7: their own copy (no item 7 papers in it after the next plan), nobody else's.
        declare(secretary2, brc3.meeting, brc3.item7)
        assertThat(read("${brc3.base}/copies/${copyOf(d3, brc3.meeting).id}/content", secretary2.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("${brc3.base}/copies/${copyOf(director, brc3.meeting).id}/content", secretary2.session))
            .hasStatus(HttpStatus.NOT_FOUND)
        // Their copy made before the declaration holds item 7's papers: not within their view now.
        assertThat(read("${brc3.base}/copies/${copyOf(secretary2, brc3.meeting).id}/content", secretary2.session))
            .hasStatus(HttpStatus.NOT_FOUND)
        plan(brc3.meeting)
        assertThat(compile(brc3.meeting)).isNull()
        assertThat(copies(brc3.meeting)).isNull()
        assertThat(read("${brc3.base}/copies/${copyOf(secretary2, brc3.meeting).id}/content", secretary2.session)).hasStatusOk()

        // Someone of another tenant, on their own host.
        val b = registry.aTestTenant(transactions, settings, "bookcopyb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, b, password)
        val session = mvc.signIn(b, intruder.email, password)
        (listOf("${brc3.base}/changes?revision=1") + copies.map { "${brc3.base}/copies/$it/content" }).forEach { uri ->
            assertThat(
                mvc
                    .get()
                    .uri(uri)
                    .with(onHost(b.slug))
                    .cookie(session)
                    .exchange(),
            ).describedAs(uri).hasStatus(HttpStatus.NOT_FOUND)
        }
        val compiled =
            mvc.sendJson(HttpMethod.POST, b, "${brc3.base}/compile", session, "{}", mapOf("Idempotency-Key" to "${UUID.randomUUID()}"))
        assertThat(compiled).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `compile again puts a FAILED copy back to PENDING once per key, audited, and the run makes it`() {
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
        val failing = read(brc3.base, secretary.session).json()
        assertThat(failing["copiesState"].asString()).isEqualTo("PARTLY_FAILED")
        assertThat(failing["copies"]["failed"].asInt()).isEqualTo(1)
        // Every book is READY: only the copy is put back in line. The chair may not.
        assertThat(compileAgain(brc3, chair)).hasStatus(HttpStatus.FORBIDDEN)

        val key = UUID.randomUUID().toString()
        val again = compileAgain(brc3, secretary, key)
        assertThat(again).hasStatus(HttpStatus.ACCEPTED)
        assertThat(again.json()["copiesState"].asString()).isEqualTo("MAKING")
        val row = copyRows(brc3.meeting).single { it.id == failed.id }
        assertThat(row.state).isEqualTo(CopyState.PENDING.name)
        assertThat(row.attempts).isZero()
        assertThat(row.error).isNull()
        // A double submit is the same request: answered again, nothing done twice.
        assertThat(compileAgain(brc3, secretary, key)).hasStatus(HttpStatus.ACCEPTED)
        val requested =
            Audit
                .entries(
                    tenant.id,
                ).filter { it.action == "book.compile.requested" && it.objectId == brc3.meeting.id.toString() }
        assertThat(requested).singleElement().satisfies({ assertThat(it.canonical).contains("\"copiesReset\":1", "\"booksReset\":0") })

        assertThat(makeCopies(brc3.meeting)).isNull()
        assertThat(copyRows(brc3.meeting).single { it.id == failed.id }.state).isEqualTo(CopyState.READY.name)
        val nothing = compileAgain(brc3, secretary)
        assertThat(nothing).hasStatus(HttpStatus.CONFLICT)
        assertThat(nothing.json()["reason"].asString()).isEqualTo("NOTHING_TO_COMPILE")
    }

    @Test
    fun `the status with copies, the changes and a copy's range answer within twice their budgets`() {
        val brc3 = Brc3().copied()
        brc3.revised()
        val copy = "${brc3.base}/copies/${copyOf(secretary, brc3.meeting).id}/content"
        val status = Latency.p95(WARM_UP, RUNS) { assertThat(read(brc3.base, secretary.session)).hasStatusOk() }
        val changes = Latency.p95(WARM_UP, RUNS) { assertThat(read("${brc3.base}/changes?revision=2", secretary.session)).hasStatusOk() }
        val range =
            Latency.p95(
                WARM_UP,
                RUNS,
            ) { assertThat(ranged(copy, secretary, "bytes=0-65535")).hasStatus(HttpStatus.PARTIAL_CONTENT) }
        println("BookCopyApiIT budgets: GET book p95 $status ms; changes p95 $changes ms; copy range p95 $range ms")
        // Design §5: 150 ms each, and 100 ms to a copy's first byte (MockMvc buffers the range, so its time bounds the first
        // byte), held to twice the budget as the other performance checks of the normal suite (testsupport/Latency).
        assertThat(status).isLessThan(2 * BUDGET_MS)
        assertThat(changes).isLessThan(2 * BUDGET_MS)
        assertThat(range).isLessThan(2 * FIRST_BYTE_BUDGET_MS)
    }

    private companion object {
        /** Director's display name, drawn on every page of their copy (the acceptance criteria's "Demo Director"). */
        const val DIRECTOR_NAME = "Demo Director"
        const val WARM_UP = 5
        const val RUNS = 20
        const val BUDGET_MS = 150L
        const val FIRST_BYTE_BUDGET_MS = 100L
    }
}
