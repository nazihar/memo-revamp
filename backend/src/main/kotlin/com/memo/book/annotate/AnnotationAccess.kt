package com.memo.book.annotate

import com.memo.book.api.BookAccess
import com.memo.book.api.BookNotFoundException
import com.memo.book.compile.BookEntryKind
import com.memo.book.compile.BookPlan
import com.memo.book.plan.BookPlanner
import com.memo.book.plan.ReaderBook
import com.memo.book.store.BookReads
import com.memo.book.store.BookStatusRow
import com.memo.book.store.CopyReads
import com.memo.book.store.CopyState
import com.memo.book.store.CopyViewRow
import org.springframework.stereotype.Component
import java.util.UUID

/** One of the author's own copies served to them now, with its book and whether it is their current copy. */
data class AuthorCopy(
    val copy: CopyViewRow,
    val book: BookStatusRow,
    val current: Boolean,
)

/**
 * The signed-in author of a meeting's annotations (E04 design §1.2), read once per request: a reader of the meeting
 * ([reader]: their book key and view now), their READY copies and the meeting's books. Their own copies only, the serving
 * rule's (E03: a copy of a book within their view now); and invariant 2: an annotation is theirs to see only while its
 * anchor is within their view now: a PAPER anchor's item seen in full, not recused from, and its paper readable; a
 * BOOK_PAGE anchor's book still served to them. Anything else is hidden entirely.
 */
class AnnotationAuthor(
    val meetingId: UUID,
    val userId: UUID,
    val reader: ReaderBook,
    private val copies: List<CopyViewRow>,
    val books: Map<UUID, BookStatusRow>,
    private val plansOf: (Collection<UUID>) -> Map<UUID, BookPlan>,
) {
    private val plans: Map<UUID, BookPlan> by lazy { plansOf(copies.map { it.bookId }.toSet()) }

    /** The books whose copy of theirs is served to them now. */
    val servedBooks: Set<UUID> by lazy {
        copies
            .filter { BookAccess.servesCopy(plans.getValue(it.bookId), reader.view, reader.view, callerRecused = false, own = true) }
            .map { it.bookId }
            .toSet()
    }

    /** Their copy [copyId] while served to them, else null (someone else's, not READY, no longer within their view). */
    fun copy(copyId: UUID): AuthorCopy? =
        copies
            .firstOrNull { it.id == copyId && it.bookId in servedBooks }
            ?.let { copy -> books[copy.bookId]?.let { AuthorCopy(copy, it, current = it.contentKey == reader.key) } }

    /** Their current copy while it is served to them, else null (E04 T7, the demo's seeder). */
    fun current(): AuthorCopy? = copies.asSequence().mapNotNull { copy(it.id) }.firstOrNull { it.current }

    /** Whether an annotation at [anchor] is within their view now (invariant 2). */
    fun sees(anchor: Anchor): Boolean =
        when (anchor.kind) {
            AnchorKind.PAPER -> {
                reader.view.holds(anchor)
            }

            AnchorKind.BOOK_PAGE -> {
                anchor.madeOnBookId in servedBooks
            }
        }

    /** The plans of [bookIds], those of their copies' books read once. */
    fun plans(bookIds: Collection<UUID>): Map<UUID, BookPlan> {
        val missing = bookIds.filter { it !in plans }
        return plans.filterKeys { it in bookIds } + if (missing.isEmpty()) emptyMap() else plansOf(missing)
    }
}

/**
 * Who may use the annotation endpoints (E04 design §3.1): a reader of the meeting (members, guests and item attendees in
 * the audience, the officers in office), on their own annotations and copies only. The meeting module's 404 for a meeting
 * the caller does not see; 404 for someone who sees it without reading it (`forum.read` or `forums.manage` without a seat,
 * a tenant administrator). No endpoint takes another person's id: an officer's previews never reach anyone's annotations
 * (invariant 5). Inside a tenant transaction.
 */
@Component
class AnnotationAccess(
    private val access: BookAccess,
    private val planner: BookPlanner,
    private val copies: CopyReads,
    private val reads: BookReads,
) {
    /** The signed-in actor's id when they see [meetingId] (the meeting module's 404 otherwise): the rate's subject. */
    fun member(meetingId: UUID): UUID = access.member(meetingId)

    /** The signed-in actor as the author of [meetingId]'s annotations; 404 when they do not read the meeting. */
    fun author(meetingId: UUID): AnnotationAuthor = authorOf(meetingId, access.member(meetingId))

    /** [userId] as the author of [meetingId]'s annotations, for a job working for them (E04 T4); 404 when they do not read it. */
    fun authorOf(
        meetingId: UUID,
        userId: UUID,
    ): AnnotationAuthor {
        val reader = planner.readerOf(meetingId, userId) ?: throw BookNotFoundException("book")
        val ready = copies.of(meetingId, userId).filter { it.state == CopyState.READY && it.fileVersionId != null }
        val books = reads.of(meetingId).associateBy { it.id }
        return AnnotationAuthor(meetingId, userId, reader, ready, books, reads::plans)
    }
}

/**
 * Where annotations sit (design §1.1, ADR-0081): the anchor of a book page, resolved from the book's parts, and the page an
 * anchor is placed at in a copy (the carry-forward, computed when read; nothing is copied when a version arrives).
 */
object AnnotationPlacement {
    /**
     * The anchor of page [page] of book [bookId] with parts [entries]: a page inside a PAPER part is that paper version's
     * page; any other page (cover, contents, divider, placeholder, "could not be included") is the book's own. Null for a
     * page outside the book.
     */
    fun anchor(
        bookId: UUID,
        page: Int,
        entries: List<EntryRow>,
    ): Anchor? {
        val entry = entries.firstOrNull { it.holds(page) } ?: return null
        val paper = entry.kind == BookEntryKind.PAPER && entry.itemId != null && entry.paperId != null && entry.fileVersionId != null
        return if (paper) {
            Anchor(AnchorKind.PAPER, bookId, page, entry.itemId, entry.paperId, entry.fileVersionId, page - entry.firstPage + 1)
        } else {
            Anchor(AnchorKind.BOOK_PAGE, bookId, page)
        }
    }

    /**
     * The page of book [bookId] (parts [entries]) that [anchor] is placed at, or null when that book does not carry it: a
     * PAPER anchor wherever the book has the same paper at the same file version (its own item's part first), at
     * `firstPage + paperPage − 1`; a BOOK_PAGE anchor only in the book it was made on.
     */
    fun page(
        anchor: Anchor,
        bookId: UUID,
        entries: List<EntryRow>,
    ): Int? =
        when (anchor.kind) {
            AnchorKind.BOOK_PAGE -> {
                anchor.madeOnPage.takeIf { anchor.madeOnBookId == bookId }
            }

            AnchorKind.PAPER -> {
                val paperPage = checkNotNull(anchor.paperPage)
                val same =
                    entries.filter {
                        it.kind == BookEntryKind.PAPER && it.paperId == anchor.paperId && it.fileVersionId == anchor.fileVersionId &&
                            paperPage <= it.pages
                    }
                (same.firstOrNull { it.itemId == anchor.itemId } ?: same.firstOrNull())?.let { it.firstPage + paperPage - 1 }
            }
        }
}
