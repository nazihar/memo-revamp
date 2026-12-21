package com.memo.book

import com.memo.book.annotate.AnnotatedCopyJobs
import com.memo.book.annotate.AnnotatedCopyRuns
import com.memo.book.annotate.AnnotatedCopyScheduler
import com.memo.book.annotate.AnnotationExport
import com.memo.book.api.BookPolicies
import com.memo.book.api.MemberBookUse
import com.memo.book.api.MyBookPolicyResponse
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.files.Files
import com.memo.jooq.tables.records.BookAnnotatedCopyRecord
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK_ANNOTATED_COPY
import com.memo.testsupport.Audit
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.apache.pdfbox.Loader
import org.assertj.core.api.Assertions.assertThat
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * One's own copy with one's notes as PDF annotations (E04 T4, design §3, §3.2; threat model I1, I3, I6, D2; lead's Q1): a
 * background job prepares it, its owner downloads it once and it is deleted then or an hour after it is ready; its state
 * names no note; only the owner's own current copy, only as the download's rule allows (E03), checked again by the job; one
 * at a time per copy, 10 starts an hour; the download audited with ids and counts only; nothing of the notes in a log; and
 * a print records whether it carries the notes.
 */
@ExtendWith(OutputCaptureExtension::class)
class AnnotationExportIT : AnnotationFixture() {
    @Autowired lateinit var policies: BookPolicies

    @Autowired lateinit var limiter: RateLimiter

    @Autowired lateinit var exportRuns: AnnotatedCopyRuns

    @Autowired lateinit var exportScheduler: AnnotatedCopyScheduler

    @Autowired lateinit var fileReads: Files

    private val pinned = mutableListOf<UUID>()

    @AfterEach
    fun back() {
        pinned.forEach { policies.pinned.remove(it) }
        exportRuns.export = AnnotationExport()
        exportScheduler.jobs = false
    }

    private fun Brc5.policy(members: MemberBookUse) {
        policies.pinned[meeting.id] = MyBookPolicyResponse(members, 15)
        pinned += meeting.id
    }

    private fun Brc5.start(
        copy: BookCopyRecord,
        person: Person,
    ): MvcTestResult = send(HttpMethod.POST, "$base/copies/${copy.id}/annotated", person)

    private fun Brc5.status(
        copy: BookCopyRecord,
        person: Person,
    ): MvcTestResult = read("$base/copies/${copy.id}/annotated/status", person.session)

    private fun Brc5.download(
        copy: BookCopyRecord,
        person: Person,
    ): MvcTestResult = read("$base/copies/${copy.id}/annotated", person.session)

    private fun Brc5.state(
        copy: BookCopyRecord,
        person: Person,
    ): String = status(copy, person).json()["state"].asString()

    /** Revision 2: item 6's paper replaced, planned, compiled and copied. */
    private fun Brc5.revised() {
        paper(meeting, item6, upload(meeting, "liquidity-2.pdf", pdf("Liquidity text, revised", 2)), "Liquidity annex")
        assertThat(publish(meeting, "An annex")).isEqualTo(2)
        rebuild()
    }

    /** The preparations of [copy], oldest first. */
    private fun exports(copy: BookCopyRecord): List<BookAnnotatedCopyRecord> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .selectFrom(BOOK_ANNOTATED_COPY)
                .where(BOOK_ANNOTATED_COPY.COPY_ID.eq(copy.id))
                .orderBy(BOOK_ANNOTATED_COPY.CREATED_AT)
                .fetch()
                .toList()
        }

    /** The job, run here as the scheduler runs it. */
    private fun prepare(id: UUID): Duration? =
        TenantContext.call(tenant.id) { ActorContext.asSystem("book-annotated-copy") { exportRuns.prepare(id) } }

    private fun purge(id: UUID) = TenantContext.call(tenant.id) { ActorContext.asSystem("book-annotated-purge") { exportRuns.purge(id) } }

    private fun purgedAt(versionId: UUID): Instant? = transactions.inTenant(tenant.id) { fileReads.version(versionId)?.purgedAt }

    private fun exported(copy: BookCopyRecord) =
        Audit.entries(tenant.id).filter { it.action == "book.annotations.exported" && it.objectId == copy.id.toString() }

    /** d3's note on the cover and highlight with a note on the credit paper, and d1's note shared with d3. */
    private fun Brc5.marks(ofD3: BookCopyRecord): Triple<UUID, UUID, UUID> {
        val note = UUID.randomUUID()
        val highlight = UUID.randomUUID()
        val page = firstPage(ofD3, d3, item5)
        val made =
            ops(
                d3,
                create(note, ofD3, 1, NOTE_SHAPE + ""","text":"$SECRET"""", type = "NOTE"),
                create(highlight, ofD3, page, ""","quote":"Credit text","text":"$SECRET on credit"""", colour = "GREEN"),
            )
        assertThat(made.json().results().distinct()).containsExactly("APPLIED" to null)
        val theirs = UUID.randomUUID()
        val ofD1 = copyOf(d1, meeting)
        assertThat(ops(d1, create(theirs, ofD1, page, NOTE_SHAPE + ""","text":"$SHARED"""", type = "NOTE")).json().results())
            .containsExactly("APPLIED" to null)
        assertThat(ops(d1, share(theirs, 2, d3)).json().results()).containsExactly("APPLIED" to null)
        assertThat(list(d3, ofD3).json().shared().keys).containsExactly(theirs.toString())
        return Triple(note, highlight, theirs)
    }

    @Test
    fun `prepared in the background, downloaded once as the copy with the owner's notes written in, then deleted`(output: CapturedOutput) {
        val b = Brc5()
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, b.meeting)
        val (note, highlight, theirs) = b.marks(ofD3)
        assertThat(b.state(ofD3, d3)).isEqualTo("NONE")

        val started = b.start(ofD3, d3)
        assertThat(started).hasStatus(HttpStatus.ACCEPTED)
        assertThat(started.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(started.json()["state"].asString()).isEqualTo("PREPARING")
        val notYet = b.download(ofD3, d3)
        assertThat(notYet).hasStatus(HttpStatus.CONFLICT)
        assertThat(notYet.json()["reason"].asString()).isEqualTo("NOT_READY")
        val id = exports(ofD3).single().id

        assertThat(prepare(id)).isNull()
        val ready = b.status(ofD3, d3)
        assertThat(ready.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(ready.json()["state"].asString()).isEqualTo("READY")
        assertThat(ready.json()["notes"].asInt()).isEqualTo(2)
        assertThat(ready.json()["name"].asString()).isEqualTo("board-book-revision-1-notes.pdf")
        assertThat(Instant.parse(ready.json()["expiresAt"].asString()))
            .isBetween(Instant.now().plus(Duration.ofMinutes(55)), Instant.now().plus(Duration.ofMinutes(61)))
        assertThat(ready.response.contentAsString).doesNotContain(SECRET, SHARED, note.toString())
        val versionId = exports(ofD3).single().fileVersionId!!

        val file = b.download(ofD3, d3)
        assertThat(file).hasStatusOk()
        assertThat(file.response.getHeader(HttpHeaders.CONTENT_DISPOSITION))
            .isEqualTo("attachment; filename=\"board-book-revision-1-notes.pdf\"")
        assertThat(file.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        assertThat(file.response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff")
        assertThat(file.response.contentType).isEqualTo("application/pdf")
        val bytes = file.response.contentAsByteArray
        // The copy as served, untouched (its marking and signature-free bytes), with the notes appended after it.
        val copy = read("${b.base}/copies/${ofD3.id}/content", d3.session).response.contentAsByteArray
        assertThat(bytes.size).isGreaterThan(copy.size)
        assertThat(bytes.copyOf(copy.size)).isEqualTo(copy)
        val written =
            Loader.loadPDF(bytes).use { doc ->
                doc.pages.flatMap { it.annotations }.filter { it.subtype != "Popup" }
            }
        val byName = written.filter { it.annotationName != null }.associateBy { it.annotationName }
        assertThat(byName.keys).describedAs("their own marks, never the note shared with them").containsExactlyInAnyOrder(
            note.toString(),
            highlight.toString(),
        )
        assertThat(byName.getValue(note.toString()).subtype).isEqualTo("Text")
        assertThat(byName.getValue(note.toString()).contents).isEqualTo(SECRET)
        assertThat(byName.getValue(highlight.toString()).subtype).isEqualTo("Highlight")
        assertThat(String(bytes, Charsets.ISO_8859_1)).doesNotContain(SHARED, theirs.toString())

        assertRecorded(ofD3, id, bytes.size.toLong())

        // Once: then deleted, its file purged; the next download 409.
        val after = b.status(ofD3, d3).json()
        assertThat(after["state"].asString() to after["deletedBecause"].asString()).isEqualTo("DELETED" to "DOWNLOADED")
        assertThat(b.download(ofD3, d3)).hasStatus(HttpStatus.CONFLICT)
        assertThat(purgedAt(versionId)).isNotNull()
        assertThat(exports(ofD3).single().purgedAt).isNotNull()
        assertThat(exported(ofD3)).hasSize(1)
        assertThat(output.all).doesNotContain(SECRET, SHARED)
        assertThat(Audit.entries(tenant.id)).allSatisfy { assertThat(it.canonical).doesNotContain(SECRET, SHARED) }
    }

    /** Recorded at its open: ids and counts, never a word of the notes or the owner's name. */
    private fun assertRecorded(
        ofD3: BookCopyRecord,
        id: UUID,
        bytes: Long,
    ) {
        val entry = exported(ofD3).single()
        assertThat(entry.actorId).isEqualTo(d3.id.toString())
        assertThat(entry.objectType).isEqualTo("book_copy")
        val details = json.readTree(entry.canonical)
        assertThat(details.findValue("exportId").asString()).isEqualTo(id.toString())
        assertThat(details.findValue("annotations").asInt()).isEqualTo(2)
        assertThat(details.findValue("bytes").asLong()).isEqualTo(bytes)
        assertThat(entry.canonical).contains(ofD3.code).doesNotContain(SECRET, SHARED, d3.account.displayName, "Credit")
    }

    @Test
    fun `the download's rule - not under PRINT or READ_ONLY, nor an earlier version, and the job checks it again`() {
        val b = Brc5()
        val ofD3 = copyOf(d3, b.meeting)
        b.marks(ofD3)

        // PRINT, the default, and READ_ONLY: 403 everywhere, nothing started.
        listOf(null, MemberBookUse.READ_ONLY).forEach { use ->
            use?.let { b.policy(it) }
            listOf(b.start(ofD3, d3), b.download(ofD3, d3)).forEach {
                assertThat(it).describedAs("${it.mvcResult.request.requestURI} under $use").hasStatus(HttpStatus.FORBIDDEN)
                assertThat(it.json()["reason"].asString()).isEqualTo("DOWNLOAD_NOT_ALLOWED")
            }
            assertThat(b.state(ofD3, d3)).isEqualTo("NONE")
        }
        assertThat(exports(ofD3)).isEmpty()

        // Allowed when it starts, turned off before the job runs: FAILED, no file.
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        assertThat(b.start(ofD3, d3)).hasStatus(HttpStatus.ACCEPTED)
        b.policy(MemberBookUse.PRINT)
        assertThat(prepare(exports(ofD3).single().id)).isNull()
        assertThat(exports(ofD3).single().let { it.state to it.error }).isEqualTo("FAILED" to "DOWNLOAD_NOT_ALLOWED")
        assertThat(exports(ofD3).single().fileVersionId).isNull()
        assertThat(b.state(ofD3, d3)).isEqualTo("FAILED")

        // A new revision before the job runs: FAILED; the earlier copy 403 from then on, the current one starts.
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        assertThat(b.start(ofD3, d3).json()["state"].asString()).isEqualTo("PREPARING")
        b.revised()
        val second = exports(ofD3).last()
        assertThat(prepare(second.id)).isNull()
        assertThat(exports(ofD3).last().let { it.state to it.error }).isEqualTo("FAILED" to "NOT_CURRENT")
        assertThat(b.start(ofD3, d3).json()["reason"].asString()).isEqualTo("DOWNLOAD_NOT_ALLOWED")
        val current = copyOf(d3, b.meeting)
        assertThat(current.id).isNotEqualTo(ofD3.id)
        assertThat(b.start(current, d3)).hasStatus(HttpStatus.ACCEPTED)
        assertThat(prepare(exports(current).single().id)).isNull()
        assertThat(
            b.status(current, d3).json()["notes"].asInt(),
        ).describedAs("the highlight; the cover note stays in its book").isEqualTo(1)
    }

    @Test
    fun `the owner's own only - anyone else's copy 404 to start, state and file, an officer's preview included`() {
        val b = Brc5()
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, b.meeting)
        b.marks(ofD3)
        assertThat(b.start(ofD3, d3)).hasStatus(HttpStatus.ACCEPTED)
        assertThat(prepare(exports(ofD3).single().id)).isNull()

        // Members, an officer (whose preview opens d3's copy), forum.read and an outsider.
        assertThat(read("${b.base}/copies/${ofD3.id}", secretary.session)).hasStatusOk()
        listOf(d1, guest, secretary, chair, auditor, outsider).forEach { person ->
            listOf(b.start(ofD3, person), b.status(ofD3, person), b.download(ofD3, person)).forEach {
                assertThat(it).describedAs("${person.id}: ${it.mvcResult.request.requestURI}").hasStatus(HttpStatus.NOT_FOUND)
                assertThat(it.response.contentAsString).doesNotContain(SECRET, "READY")
            }
        }
        // Their own copies are theirs to prepare.
        listOf(d1, secretary).forEach { person ->
            assertThat(b.start(copyOf(person, b.meeting), person)).describedAs("${person.id}'s own").hasStatus(HttpStatus.ACCEPTED)
        }
        // Another meeting's path, and someone of another tenant on their own host.
        val other = meeting()
        assertThat(read("/api/v1/meetings/${other.id}/book/copies/${ofD3.id}/annotated/status", d3.session))
            .hasStatus(HttpStatus.NOT_FOUND)
        val tenantB = registry.aTestTenant(transactions, settings, "bookexportb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, tenantB, password)
        val session = mvc.signIn(tenantB, intruder.email, password)
        listOf(
            mvc.sendJson(HttpMethod.POST, tenantB, "${b.base}/copies/${ofD3.id}/annotated", session, "{}"),
            mvc
                .get()
                .uri("${b.base}/copies/${ofD3.id}/annotated")
                .with(onHost(tenantB.slug))
                .cookie(session)
                .exchange(),
        ).forEach { assertThat(it).describedAs(it.mvcResult.request.requestURI).hasStatus(HttpStatus.NOT_FOUND) }

        // Still there for its owner, untouched.
        assertThat(b.state(ofD3, d3)).isEqualTo("READY")
        assertThat(exported(ofD3)).isEmpty()
    }

    @Test
    fun `one at a time per copy - a second start answers the first, concurrent ones too, and new ones count 10 an hour`() {
        val b = Brc5()
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, b.meeting)
        b.marks(ofD3)
        val pool = Executors.newFixedThreadPool(CONCURRENT)
        try {
            val answers = pool.invokeAll(List(CONCURRENT) { Callable { b.start(ofD3, d3) } }).map { it.get(1, TimeUnit.MINUTES) }
            answers.forEach { assertThat(it).hasStatus(HttpStatus.ACCEPTED) }
            assertThat(answers.map { it.json()["state"].asString() }).containsOnly("PREPARING")
        } finally {
            pool.shutdownNow()
        }
        assertThat(exports(ofD3)).hasSize(1)

        // Out of starts: the one under way, and then ready, is still answered; a new one 429.
        val subject = "${tenant.id}:${d3.id}"
        do {
            val taken = runCatching { limiter.consume(RateLimit.ANNOTATION_EXPORT_PER_USER, subject) }.isSuccess
        } while (taken)
        assertThat(b.start(ofD3, d3).json()["state"].asString()).isEqualTo("PREPARING")
        assertThat(prepare(exports(ofD3).single().id)).isNull()
        assertThat(b.start(ofD3, d3).json()["state"].asString()).isEqualTo("READY")
        assertThat(b.download(ofD3, d3)).hasStatusOk()
        val refused = b.start(ofD3, d3)
        assertThat(refused).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
        assertThat(refused.response.getHeader(HttpHeaders.RETRY_AFTER)).isNotNull()
        assertThat(exports(ofD3)).hasSize(1)
        // Someone else's starts are their own.
        assertThat(b.start(copyOf(d1, b.meeting), d1)).hasStatus(HttpStatus.ACCEPTED)
    }

    @Test
    fun `an hour after it is ready it is deleted with its file, and one stuck past 15 minutes is failed and started again`() {
        val b = Brc5()
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, b.meeting)
        b.marks(ofD3)
        assertThat(b.start(ofD3, d3)).hasStatus(HttpStatus.ACCEPTED)
        val first = exports(ofD3).single().id
        assertThat(prepare(first)).isNull()
        val versionId = exports(ofD3).single().fileVersionId!!

        // Its hour is up: shown DELETED at once, not served; a new start retires it; its purge deletes the file.
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .update(BOOK_ANNOTATED_COPY)
                .set(BOOK_ANNOTATED_COPY.EXPIRES_AT, OffsetDateTime.now(ZoneOffset.UTC).minusSeconds(1))
                .where(BOOK_ANNOTATED_COPY.ID.eq(first))
                .execute()
        }
        val shown = b.status(ofD3, d3).json()
        assertThat(shown["state"].asString() to shown["deletedBecause"].asString()).isEqualTo("DELETED" to "EXPIRED")
        assertThat(b.download(ofD3, d3)).hasStatus(HttpStatus.CONFLICT)
        assertThat(b.start(ofD3, d3).json()["state"].asString()).isEqualTo("PREPARING")
        assertThat(exports(ofD3).first().let { it.state to it.deletedBecause }).isEqualTo("DELETED" to "EXPIRED")
        purge(first)
        assertThat(purgedAt(versionId)).isNotNull()
        assertThat(exports(ofD3).first().purgedAt).isNotNull()
        purge(first)
        assertThat(exported(ofD3)).isEmpty()

        // A preparation whose job died: FAILED after 15 minutes, a new start begins again, the old run does nothing.
        val stuck = exports(ofD3).last().id
        OwnerJdbc.connect { c ->
            c.prepareStatement("select set_config('app.tenant_id', ?, false)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            c.prepareStatement("update book_annotated_copy set created_at = created_at - interval '16 minutes' where copy_id = ?").use {
                it.setObject(1, ofD3.id)
                assertThat(it.executeUpdate()).isEqualTo(2)
            }
        }
        assertThat(b.state(ofD3, d3)).isEqualTo("FAILED")
        assertThat(b.start(ofD3, d3).json()["state"].asString()).isEqualTo("PREPARING")
        assertThat(exports(ofD3).single { it.id == stuck }.let { it.state to it.error }).isEqualTo("FAILED" to "STALE")
        assertThat(prepare(stuck)).isNull()
        assertThat(exports(ofD3).single { it.id == stuck }.fileVersionId).isNull()
        assertThat(prepare(exports(ofD3).last().id)).isNull()
        assertThat(b.state(ofD3, d3)).isEqualTo("READY")
    }

    @Test
    fun `past its time limit it fails with the code, and nothing of the notes is logged`(output: CapturedOutput) {
        val b = Brc5()
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, b.meeting)
        b.marks(ofD3)
        var now = 0L
        exportRuns.export = AnnotationExport(Duration.ofSeconds(1)) { now.also { now += 2_000_000_000L } }
        assertThat(b.start(ofD3, d3)).hasStatus(HttpStatus.ACCEPTED)
        assertThat(prepare(exports(ofD3).single().id)).isNull()
        assertThat(exports(ofD3).single().let { Triple(it.state, it.error, it.fileVersionId) })
            .isEqualTo(Triple("FAILED", "TIME_LIMIT", null))
        val failed = b.status(ofD3, d3)
        assertThat(failed.json()["state"].asString()).isEqualTo("FAILED")
        assertThat(failed.response.contentAsString).doesNotContain("TIME_LIMIT")
        assertThat(output.all).doesNotContain(SECRET, SHARED)
    }

    @Test
    fun `with the jobs on, a start is run by the scheduler, and when ready its purge is asked for at its hour`() {
        val b = Brc5()
        b.policy(MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, b.meeting)
        b.marks(ofD3)
        exportScheduler.jobs = true
        assertThat(b.start(ofD3, d3)).hasStatus(HttpStatus.ACCEPTED)
        val id = exports(ofD3).single().id
        // Test contexts share the scheduler table, the database and storage: any of them may take the run. The policy is
        // pinned in this context only (BookPolicies, until E03 T2 stores it), so a run another context takes fails with
        // DOWNLOAD_NOT_ALLOWED: either way the job ran in the tenant, as the system, and checked the rule again.
        await().atMost(Duration.ofMinutes(2)).pollInterval(Duration.ofMillis(200)).until { exports(ofD3).single().state != "PREPARING" }
        val ran = exports(ofD3).single()
        if (ran.state != "READY") {
            assertThat(ran.state to ran.error).isEqualTo("FAILED" to "DOWNLOAD_NOT_ALLOWED")
            return
        }
        val purges =
            OwnerJdbc.connect { c ->
                c.prepareStatement("select count(*) from system_scheduled_task where task_name = ? and task_instance = ?").use {
                    it.setString(1, AnnotatedCopyJobs.PURGE)
                    it.setString(2, id.toString())
                    it.executeQuery().use { rs -> rs.next() && rs.getLong(1) == 1L }
                }
            }
        assertThat(purges).isTrue()
    }

    @Test
    fun `a print records whether it carries the notes, and its key stands for that`() {
        val b = Brc5()
        val ofD3 = copyOf(d3, b.meeting)
        val key = UUID.randomUUID().toString()
        val print = { withNotes: Boolean?, k: String ->
            val notes = withNotes?.let { ""","withNotes":$it""" }.orEmpty()
            send(HttpMethod.POST, "${b.base}/copies/${ofD3.id}/prints", d3, """{"from":1,"to":2$notes}""", mapOf("Idempotency-Key" to k))
        }
        assertThat(print(true, key)).hasStatus(HttpStatus.CREATED)
        assertThat(print(true, key)).hasStatus(HttpStatus.CREATED)
        assertThat(print(false, key)).describedAs("the same key without notes").hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(print(null, UUID.randomUUID().toString())).hasStatus(HttpStatus.CREATED)
        val printed =
            Audit
                .entries(tenant.id)
                .filter { it.action == "book.copy.printed" && it.objectId == ofD3.id.toString() }
                .map { json.readTree(it.canonical).findValue("withNotes").asBoolean() }
        assertThat(printed).containsExactlyInAnyOrder(true, false)
    }

    private companion object {
        const val SHARED = "Zq7Shared with d3"
        const val CONCURRENT = 4
    }
}
