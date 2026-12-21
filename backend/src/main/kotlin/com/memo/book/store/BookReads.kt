package com.memo.book.store

import com.memo.book.compile.BookEntryKind
import com.memo.book.compile.BookPlan
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_ENTRY
import org.jooq.Condition
import org.jooq.Record
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.util.UUID

/** A book as the officers' API shows it (design E01 §4): its state, progress, failure and, once READY, its file. */
data class BookStatusRow(
    val id: UUID,
    val contentKey: String,
    val state: BookState,
    val builtForRevision: Int,
    val pagesDone: Int,
    val pagesTotal: Int,
    val unavailablePapers: Int,
    val error: String?,
    val fileVersionId: UUID?,
    val version: Long,
    /** The book's text for search, one JSON line a page (E03 T4); null until READY. */
    val textFileVersionId: UUID?,
)

/** The officers' reads of a meeting's books (E01 T4), inside a tenant transaction: ids, states and counts, no content. */
@Repository
class BookReads(
    private val tenantDsl: TenantDsl,
) {
    /** [meetingId]'s books, in planning order. */
    fun of(meetingId: UUID): List<BookStatusRow> = select(BOOK.MEETING_ID.eq(meetingId))

    /** Book [bookId] of [meetingId], or null when the meeting has no such book. */
    fun one(
        meetingId: UUID,
        bookId: UUID,
    ): BookStatusRow? = select(BOOK.MEETING_ID.eq(meetingId).and(BOOK.ID.eq(bookId))).singleOrNull()

    /** Book [bookId]'s plan. */
    fun plan(bookId: UUID): BookPlan =
        BookPlan.parse(
            tenantDsl
                .current()
                .select(BOOK.PLAN)
                .from(BOOK)
                .where(BOOK.ID.eq(bookId))
                .fetchSingle()
                .value1()!!
                .data(),
        )

    /** The plans of [bookIds], in one statement (the status' `mayOpen` of every READY book). */
    fun plans(bookIds: Collection<UUID>): Map<UUID, BookPlan> =
        if (bookIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(BOOK.ID, BOOK.PLAN)
                .from(BOOK)
                .where(BOOK.ID.`in`(bookIds))
                .fetch()
                .associate { it.value1()!! to BookPlan.parse(it.value2()!!.data()) }
        }

    /**
     * Where each agenda line of book [bookId] is (the members' items map, E03 design §1.1): by item, its first page and its
     * pages over its papers, placeholder and "could not be included" pages, in one statement. A line with no page ("No
     * papers") is absent.
     */
    fun places(bookId: UUID): Map<UUID, LinePlace> =
        tenantDsl
            .current()
            .select(BOOK_ENTRY.ITEM_ID, DSL.min(BOOK_ENTRY.FIRST_PAGE), DSL.sum(BOOK_ENTRY.PAGES))
            .from(BOOK_ENTRY)
            .where(BOOK_ENTRY.BOOK_ID.eq(bookId), BOOK_ENTRY.ITEM_ID.isNotNull, BOOK_ENTRY.KIND.`in`(LINE_KINDS))
            .groupBy(BOOK_ENTRY.ITEM_ID)
            .fetch()
            .associate { it.value1()!! to LinePlace(it.value2()!!, it.value3()!!.toInt()) }

    private fun select(condition: Condition): List<BookStatusRow> =
        tenantDsl
            .current()
            .select(
                BOOK.ID,
                BOOK.CONTENT_KEY,
                BOOK.STATE,
                BOOK.BUILT_FOR_REVISION,
                BOOK.PAGES_DONE,
                BOOK.PAGES_TOTAL,
                BOOK.UNAVAILABLE_PAPERS,
                BOOK.ERROR,
                BOOK.FILE_VERSION_ID,
                BOOK.VERSION,
                BOOK.TEXT_FILE_VERSION_ID,
            ).from(BOOK)
            .where(condition)
            .orderBy(BOOK.ID)
            .fetch(::row)

    private fun row(record: Record): BookStatusRow =
        BookStatusRow(
            id = record[BOOK.ID]!!,
            contentKey = record[BOOK.CONTENT_KEY]!!,
            state = BookState.valueOf(record[BOOK.STATE]!!),
            builtForRevision = record[BOOK.BUILT_FOR_REVISION]!!,
            pagesDone = record[BOOK.PAGES_DONE] ?: 0,
            pagesTotal = record[BOOK.PAGES_TOTAL] ?: 0,
            unavailablePapers = record[BOOK.UNAVAILABLE_PAPERS] ?: 0,
            error = record[BOOK.ERROR],
            fileVersionId = record[BOOK.FILE_VERSION_ID],
            version = record[BOOK.VERSION]!!,
            textFileVersionId = record[BOOK.TEXT_FILE_VERSION_ID],
        )
}

/** Where an agenda line is in a book: its first page and how many pages it has (E03 design §1.1). */
data class LinePlace(
    val firstPage: Int,
    val pages: Int,
)

/** The entries that stand for an agenda line: its papers, its placeholder page, its papers that could not be included. */
private val LINE_KINDS = listOf(BookEntryKind.PAPER, BookEntryKind.PLACEHOLDER, BookEntryKind.UNAVAILABLE).map { it.name }
