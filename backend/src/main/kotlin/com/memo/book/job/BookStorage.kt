package com.memo.book.job

import com.memo.audit.AuditLog
import com.memo.book.BookReady
import com.memo.book.store.BuildRow
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.files.GeneratedFiles
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import java.nio.file.Path
import java.util.UUID

/** A compiled book's two stored files: the PDF and its text. */
data class StoredBook(
    val fileVersionId: UUID,
    val textVersionId: UUID,
)

/**
 * Where a compiled book goes (design E01 §3.2, steps 6 and 7): its PDF and its text stored as generated files (ADR-0029
 * amendment of ADR-0075), its [BookReady] and its audit entries (ids, counts and hashes only, design §4.2).
 */
@Component
class BookStorage(
    private val generated: GeneratedFiles,
    private val files: Files,
    private val events: ApplicationEventPublisher,
    private val audit: AuditLog,
) {
    /**
     * Stores [book] ([pages] pages) and its [text] for [row]. Outside a transaction. Idempotent per claim of the row (its
     * `version`, review #409 N4): a retried run assembles the book again, and its bytes differ (a PDF's id and dates), so
     * it stores a new file. Keyed on `attempts`, a run after a reset (attempts back to 0) reused an old key and lost one try.
     */
    fun store(
        row: BuildRow,
        book: Path,
        text: Path,
        pages: Int,
    ): StoredBook {
        val owner = row.id.toString()
        // Unique per claim (a claim bumps `version`): the purge sweep relies on this key never repeating (BookPurgeSweep).
        val attempt = "${row.id}:v${row.version}"
        return StoredBook(
            fileVersionId = generated.store(BookFilePurpose.KEY, owner, BOOK_NAME, book, pages, "book:$attempt"),
            textVersionId = generated.store(BookTextPurpose.KEY, owner, TEXT_NAME, text, null, "book-text:$attempt"),
        )
    }

    /** The stored version [versionId] (its file, size and SHA-256). In a tenant transaction. */
    fun version(versionId: UUID): FileVersionInfo? = files.version(versionId)

    /** Publishes [event] in the transaction that marks the book READY. */
    fun ready(event: BookReady) = events.publishEvent(event)

    /** Audits [action] on [row]'s book with [details] (ids, counts, codes and hashes only). In a tenant transaction. */
    fun audit(
        action: String,
        row: BuildRow,
        details: Map<String, Any?>,
    ) = audit.record(
        action,
        "book",
        row.id.toString(),
        after = mapOf("bookId" to row.id.toString(), "meetingId" to row.meetingId.toString()) + details,
    )

    private companion object {
        /** No title or label in the names: they are the same for every book. */
        const val BOOK_NAME = "board-book.pdf"
        const val TEXT_NAME = "board-book-text.txt"
    }
}
