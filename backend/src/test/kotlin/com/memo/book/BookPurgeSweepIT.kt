package com.memo.book

import com.memo.book.annotate.AnnotatedCopyPurpose
import com.memo.book.annotate.AnnotatedCopyRuns
import com.memo.book.copy.CopyFilePurpose
import com.memo.book.job.BookFilePurpose
import com.memo.book.job.BookPurgeSweep
import com.memo.book.job.BookTextPurpose
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantId
import com.memo.files.Files
import com.memo.files.GeneratedFiles
import com.memo.forum.MemberBookUse
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_ANNOTATED_COPY
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.testsupport.Audit
import com.memo.testsupport.aTestTenant
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.Table
import org.jooq.impl.DSL
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.nio.file.Path
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * The book purge sweep (E10 C9 L8, N3, C13; design §6): a copy with notes left after its hour (its purge job lost) has its
 * file purged; a generated version no row points to is purged once it has settled; the files rows point to, a row at work's
 * (a compiling book's, a pending or making copy's, a preparing copy with notes') and another tenant's are never touched;
 * each purge is audited with ids only; without a tenant it fails closed.
 */
class BookPurgeSweepIT : AnnotationFixture() {
    @Autowired lateinit var sweep: BookPurgeSweep

    @Autowired lateinit var exportRuns: AnnotatedCopyRuns

    @Autowired lateinit var generated: GeneratedFiles

    @Autowired lateinit var fileReads: Files

    @TempDir lateinit var dir: Path

    @BeforeEach
    fun hold() {
        BookPurgeSweep.jobs = false
    }

    @AfterEach
    fun release() {
        BookPurgeSweep.jobs = true
    }

    private fun sweepAt(
        now: Instant,
        tenant: TenantId = this.tenant.id,
    ) = TenantContext.call(tenant) { ActorContext.asSystem("book-purge-sweep") { sweep.sweep(now) } }

    private fun purgedAt(
        versionId: UUID,
        tenant: TenantId = this.tenant.id,
    ): Instant? = transactions.inTenant(tenant) { fileReads.version(versionId)?.purgedAt }

    /** A version of [purpose] stored for [owner] as the book's jobs would, in [tenant]: a PDF, or a text for `book.text`. */
    private fun stray(
        owner: UUID,
        tenant: TenantId = this.tenant.id,
        purpose: String = CopyFilePurpose.KEY,
    ): UUID {
        val text = purpose == BookTextPurpose.KEY
        val file = dir.resolve("stray-${UUID.randomUUID()}.${if (text) "txt" else "pdf"}")
        java.nio.file.Files
            .write(file, if (text) "{\"page\":1,\"text\":\"Stray text\"}\n".toByteArray() else pdf("Stray copy", 1))
        val name = if (text) "board-book-text.txt" else "board-book.pdf"
        return TenantContext.call(tenant) {
            ActorContext.asSystem("book-copy") {
                generated.store(purpose, owner.toString(), name, file, if (text) null else 1, "stray:${UUID.randomUUID()}")
            }
        }
    }

    @Test
    fun `a copy with notes past its hour whose purge was lost has its file purged, and nothing else then`() {
        val b = Brc5()
        bookPolicy(b.meeting, MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD3 = copyOf(d3, b.meeting)
        assertThat(send(HttpMethod.POST, "${b.base}/copies/${ofD3.id}/annotated", d3)).hasStatus(HttpStatus.ACCEPTED)
        val export = exports(ofD3.id).single()
        assertThat(TenantContext.call(tenant.id) { ActorContext.asSystem("book-annotated-copy") { exportRuns.prepare(export) } }).isNull()
        val version = checkNotNull(exportRow(export).second)

        // Within its hour: kept.
        assertThat(sweepAt(Instant.now()).annotated).isZero()
        assertThat(purgedAt(version)).isNull()

        // Its hour is up and its own purge job never ran (a crash): the sweep deletes it and purges its file, once.
        val pass = sweepAt(Instant.now().plus(Duration.ofHours(2)))
        assertThat(pass.annotated).isEqualTo(1)
        assertThat(pass.failed).isZero()
        assertThat(exportRow(export).first).isEqualTo("DELETED")
        assertThat(purgedAt(version)).isNotNull()
        assertThat(Audit.entries(tenant.id).filter { it.action == "file.version.purged" && it.objectId == version.toString() })
            .singleElement()
            .satisfies({ assertThat(it.canonical).doesNotContain(d3.account.displayName) })
        assertThat(sweepAt(Instant.now().plus(Duration.ofHours(2))).annotated).isZero()

        // The book and the copy it was made from are untouched.
        val (bookFile, bookText) = bookVersions(ofD3.bookId)
        listOf(bookFile, bookText, ofD3.fileVersionId!!).forEach { assertThat(purgedAt(it)).isNull() }
    }

    @Test
    fun `a stored version no row points to is purged once settled, a pointed one, a preparing one's and another tenant's never`() {
        val b = Brc5()
        val ofD3 = copyOf(d3, b.meeting)
        val (bookFile, bookText) = bookVersions(ofD3.bookId)
        val ofNobody = stray(UUID.randomUUID())
        val stale = stray(ofD3.id)
        // A copy with notes still being prepared: the version its run stored is not recorded yet.
        bookPolicy(b.meeting, MemberBookUse.PRINT_AND_DOWNLOAD)
        val ofD1 = copyOf(d1, b.meeting)
        assertThat(send(HttpMethod.POST, "${b.base}/copies/${ofD1.id}/annotated", d1)).hasStatus(HttpStatus.ACCEPTED)
        val ofBusy = stray(exports(ofD1.id).single(), purpose = AnnotatedCopyPurpose.KEY)
        val other = registry.aTestTenant(transactions, settings, "purgeb", mfaRequired = false)
        val ofOther = stray(UUID.randomUUID(), other.id)

        // Not settled yet (stored under six hours ago): nothing.
        assertThat(sweepAt(Instant.now()).orphans).isZero()
        assertThat(purgedAt(ofNobody)).isNull()

        // Settled: the copy's earlier attempt and the version of no row go; the book, its text, the copy itself, the copy
        // with notes being prepared, and the other tenant's stray stay.
        val pass = sweepAt(Instant.now().plus(Duration.ofHours(7)))
        assertThat(pass.orphans).isEqualTo(2)
        assertThat(pass.failed).isZero()
        assertThat(purgedAt(ofNobody)).isNotNull()
        assertThat(purgedAt(stale)).isNotNull()
        listOf(bookFile, bookText, ofD3.fileVersionId!!, ofBusy).forEach { assertThat(purgedAt(it)).isNull() }
        assertThat(purgedAt(ofOther, other.id)).isNull()
        assertThat(Audit.entries(tenant.id).filter { it.action == "file.version.purged" }.map { it.objectId })
            .containsExactlyInAnyOrder(ofNobody.toString(), stale.toString())

        // Rows and hashes stay: the purged versions still answer, marked purged.
        assertThat(transactions.inTenant(tenant.id) { fileReads.version(stale) }?.sha256).isNotNull()

        // The other tenant's own sweep purges its stray.
        assertThat(sweepAt(Instant.now().plus(Duration.ofHours(7)), other.id).orphans).isEqualTo(1)
        assertThat(purgedAt(ofOther, other.id)).isNotNull()
    }

    @Test
    fun `a compiling book and a pending or making copy keep their unrecorded versions, a ready book loses its stale text`() {
        // A READY book: an earlier attempt's text (the BOOK owners merge book.file and book.text) goes; its own PDF and text stay.
        val b = Brc5()
        val ofD3 = copyOf(d3, b.meeting)
        val (bookFile, bookText) = bookVersions(ofD3.bookId)
        val staleText = stray(ofD3.bookId, purpose = BookTextPurpose.KEY)

        // A meeting published and planned whose book a run has claimed (COMPILING): what that run stored is not recorded yet.
        val claimed = meeting()
        paper(claimed, addItem(claimed, "Credit facility"), upload(claimed, "credit.pdf", pdf("Credit text", 3)), "Credit paper")
        publish(claimed)
        plan(claimed)
        val compiling = books(claimed).first().id
        setState(BOOK, compiling, "COMPILING")
        val ofCompiling = stray(compiling, purpose = BookFilePurpose.KEY)
        val ofCompilingText = stray(compiling, purpose = BookTextPurpose.KEY)

        // A meeting compiled whose copies are issued but not made: one PENDING, one claimed (MAKING).
        val issued = meeting()
        paper(issued, addItem(issued, "Liquidity report"), upload(issued, "liquidity.pdf", pdf("Liquidity text", 2)), "Liquidity paper")
        publish(issued)
        plan(issued)
        assertThat(compile(issued)).isNull()
        issue(issued)
        val (pending, making) = copyRows(issued).filter { it.state == "PENDING" }.take(2).map { it.id }
        setState(BOOK_COPY, making, "MAKING")
        val ofPending = stray(pending)
        val ofMaking = stray(making)

        val pass = sweepAt(Instant.now().plus(Duration.ofHours(7)))
        assertThat(pass.failed).isZero()
        assertThat(purgedAt(staleText)).isNotNull()
        listOf(bookFile, bookText, ofCompiling, ofCompilingText, ofPending, ofMaking).forEach { assertThat(purgedAt(it)).isNull() }
        assertThat(Audit.entries(tenant.id).filter { it.action == "file.version.purged" }.map { it.objectId })
            .contains(staleText.toString())
    }

    @Test
    fun `without a tenant the sweep fails closed`() {
        assertThatThrownBy { ActorContext.asSystem("book-purge-sweep") { sweep.sweep() } }.isInstanceOf(IllegalStateException::class.java)
    }

    private fun exports(copyId: UUID): List<UUID> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .select(BOOK_ANNOTATED_COPY.ID)
                .from(BOOK_ANNOTATED_COPY)
                .where(BOOK_ANNOTATED_COPY.COPY_ID.eq(copyId))
                .fetch(BOOK_ANNOTATED_COPY.ID)
                .filterNotNull()
        }

    private fun exportRow(id: UUID): Pair<String, UUID?> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .select(BOOK_ANNOTATED_COPY.STATE, BOOK_ANNOTATED_COPY.FILE_VERSION_ID)
                .from(BOOK_ANNOTATED_COPY)
                .where(BOOK_ANNOTATED_COPY.ID.eq(id))
                .fetchSingle { it.value1()!! to it.value2() }
        }

    /** Moves [id]'s row of [table] to [state], as a run's claim would (the guard allows PENDING to COMPILING and MAKING). */
    private fun setState(
        table: Table<*>,
        id: UUID,
        state: String,
    ) {
        transactions.inTenant(tenant.id) {
            val dsl = tenantDsl.current()
            val updated =
                dsl
                    .update(table)
                    .set(DSL.field("state", String::class.java), state)
                    .set(DSL.field("version", Long::class.java), DSL.field("version", Long::class.java).plus(1L))
                    .where(DSL.field("id", UUID::class.java).eq(id))
                    .execute()
            assertThat(updated).isEqualTo(1)
        }
    }

    private fun bookVersions(bookId: UUID): Pair<UUID, UUID> =
        transactions.inTenant(tenant.id) {
            tenantDsl
                .current()
                .select(BOOK.FILE_VERSION_ID, BOOK.TEXT_FILE_VERSION_ID)
                .from(BOOK)
                .where(BOOK.ID.eq(bookId))
                .fetchSingle { it.value1()!! to it.value2()!! }
        }
}
