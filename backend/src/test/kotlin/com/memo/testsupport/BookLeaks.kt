package com.memo.testsupport

import com.memo.book.copy.CopyPlanner
import com.memo.book.copy.CopyRuns
import com.memo.book.job.BookRuns
import com.memo.book.plan.BookPlanner
import com.memo.book.store.BookState
import com.memo.book.store.BookStore
import com.memo.book.store.CopyState
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileContents
import com.memo.files.Files
import com.memo.jooq.tables.records.BookCopyRecord
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_CHANGE
import com.memo.jooq.tables.references.BOOK_COPY
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.interactive.documentnavigation.outline.PDOutlineNode
import org.apache.pdfbox.text.PDFTextStripper
import org.springframework.stereotype.Component
import java.io.ByteArrayOutputStream
import java.util.UUID

/**
 * The board books of a planted meeting for the leak suites (E01 T4, BOOK surface): planned and compiled as the jobs would,
 * and everything a reader could get of one: every page's text, the outline's titles, the document information and XMP, and
 * the book's text file (`book.text`). E02 T3: the readers' copies, issued and made as the jobs would, each copy's text,
 * and the stored "what changed" summaries (COPY surface).
 */
@Component
class BookLeaks(
    private val planner: BookPlanner,
    private val runs: BookRuns,
    private val copyPlanner: CopyPlanner,
    private val copyRuns: CopyRuns,
    private val store: BookStore,
    private val files: Files,
    private val contents: FileContents,
    private val tenantDsl: TenantDsl,
    private val transactions: TenantTransactions,
) {
    /** Plans [meetingId]'s books and runs its compile; every book ends READY. */
    fun compile(
        tenant: TenantId,
        meetingId: UUID,
    ) {
        TenantContext.call(tenant) {
            ActorContext.asSystem("book-plan") { transactions.inTenant(tenant) { planner.plan(meetingId) } }
            val seq = transactions.inTenant(tenant) { checkNotNull(store.meeting(meetingId)).planSeq }
            ActorContext.asSystem("book-compile") { runs.run(meetingId, seq) }
            val states = transactions.inTenant(tenant) { store.books(meetingId).filter { it.state != BookState.SKIPPED }.map { it.state } }
            check(states.isNotEmpty() && states.all { it == BookState.READY }) { "books not READY: $states" }
        }
    }

    /** The READY book of [userId] on [meetingId] now, or null when they have none. */
    fun bookOf(
        tenant: TenantId,
        meetingId: UUID,
        userId: UUID,
    ): UUID? =
        transactions.inTenant(tenant) {
            val key = planner.readerOf(meetingId, userId)?.key
            store.books(meetingId).firstOrNull { it.contentKey == key && it.state == BookState.READY }?.id
        }

    /** [meetingId]'s READY books. */
    fun books(
        tenant: TenantId,
        meetingId: UUID,
    ): List<UUID> = transactions.inTenant(tenant) { store.books(meetingId).filter { it.state == BookState.READY }.map { it.id } }

    /** Everything a reader could read of book [bookId], as one text: pages, outline, metadata and the text file. */
    fun everything(
        tenant: TenantId,
        bookId: UUID,
    ): String {
        val (pdf, text) =
            transactions.inTenant(tenant) {
                tenantDsl
                    .current()
                    .select(BOOK.FILE_VERSION_ID, BOOK.TEXT_FILE_VERSION_ID)
                    .from(BOOK)
                    .where(BOOK.ID.eq(bookId))
                    .fetchSingle()
                    .let { checkNotNull(it.value1()) to checkNotNull(it.value2()) }
            }
        return pdfText(bytes(tenant, pdf)) + "\n" + bytes(tenant, text).toString(Charsets.UTF_8)
    }

    private fun pdfText(bytes: ByteArray): String =
        Loader.loadPDF(bytes).use { doc ->
            listOf(PDFTextStripper().getText(doc), outline(doc), metadata(doc)).joinToString("\n")
        }

    /** Issues [meetingId]'s copies and makes them, as the `book-plan` and `book-copy` jobs would; every copy ends READY or SKIPPED. */
    fun copies(
        tenant: TenantId,
        meetingId: UUID,
    ) {
        TenantContext.call(tenant) {
            ActorContext.asSystem("book-plan") { transactions.inTenant(tenant) { copyPlanner.issue(meetingId) } }
            val seq = transactions.inTenant(tenant) { checkNotNull(store.meeting(meetingId)).copySeq }
            ActorContext.asSystem("book-copy") { copyRuns.run(meetingId, seq) }
            val states = copyRows(tenant, meetingId).map { it.state }.filter { it != CopyState.SKIPPED.name }
            check(states.isNotEmpty() && states.all { it == CopyState.READY.name }) { "copies not READY: $states" }
        }
    }

    /** [meetingId]'s copies, every state, oldest first. */
    fun copyRows(
        tenant: TenantId,
        meetingId: UUID,
    ): List<BookCopyRecord> =
        transactions.inTenant(tenant) {
            tenantDsl
                .current()
                .selectFrom(BOOK_COPY)
                .where(BOOK_COPY.MEETING_ID.eq(meetingId))
                .orderBy(BOOK_COPY.ISSUED_AT, BOOK_COPY.ID)
                .fetch()
                .toList()
        }

    /** Everything a reader could read of READY copy [copy]: every page's text, the outline and the metadata. */
    fun copyText(
        tenant: TenantId,
        copy: BookCopyRecord,
    ): String = pdfText(bytes(tenant, checkNotNull(copy.fileVersionId)))

    /** Every stored "what changed" summary of [meetingId] (`book_change.summary`). */
    fun summaries(
        tenant: TenantId,
        meetingId: UUID,
    ): List<String> =
        transactions.inTenant(tenant) {
            tenantDsl
                .current()
                .select(BOOK_CHANGE.SUMMARY)
                .from(BOOK_CHANGE)
                .where(BOOK_CHANGE.MEETING_ID.eq(meetingId))
                .fetch { it.value1()!!.data() }
        }

    private fun bytes(
        tenant: TenantId,
        versionId: UUID,
    ): ByteArray {
        val version = checkNotNull(transactions.inTenant(tenant) { files.version(versionId) })
        val out = ByteArrayOutputStream()
        TenantContext.call(tenant) { contents.write(version, out) }
        return out.toByteArray()
    }

    private fun outline(doc: PDDocument): String {
        val titles = mutableListOf<String>()

        fun walk(node: PDOutlineNode) {
            node.children().forEach { item ->
                titles += item.title.orEmpty()
                walk(item)
            }
        }
        doc.documentCatalog.documentOutline?.let(::walk)
        return titles.joinToString("\n")
    }

    private fun metadata(doc: PDDocument): String {
        val info = doc.documentInformation
        val fields = info.metadataKeys.map { "$it=${info.getCustomMetadataValue(it)}" }
        val xmp =
            doc.documentCatalog.metadata
                ?.toByteArray()
                ?.toString(Charsets.UTF_8)
                .orEmpty()
        return (fields + xmp).joinToString("\n")
    }
}
