package com.memo.book.api

import io.swagger.v3.oas.annotations.media.Schema
import java.time.Instant
import java.util.UUID

/** A book's state as the officers read it (design E01 §1.3); PLANNING for a reader whose book is not planned yet. */
enum class BookStateView { PLANNING, PENDING, WAITING, COMPILING, READY, FAILED }

/** A meeting's books together (design E01 §4): what the Board book panel shows. */
enum class BookOverallState {
    /** No published revision: the book is made when the agenda is published. */
    NONE,

    /** A reader's book is not planned yet (a declaration, a change of the audience, waiting for the next plan). */
    PLANNING,

    /** Waiting for papers to finish converting. */
    WAITING,

    /** A book is being compiled or waits for its turn. */
    COMPILING,

    READY,

    /** Some books failed, the others are READY. */
    PARTLY_FAILED,

    /** Every book failed, or the meeting's plan was refused (`planError`). */
    FAILED,
}

@Schema(description = "One version of a meeting's board book: the book of the readers whose views are equal (design E01 §1.1)")
data class BookVersionResponse(
    val bookId: UUID,
    val state: BookStateView,
    @field:Schema(description = "The book's pages (an estimate from the plan until it is READY)")
    val pages: Int,
    @field:Schema(description = "Pages done so far while compiling; equal to pages once READY")
    val pagesDone: Int,
    @field:Schema(description = "The revision the book was first built for: kept across revisions that leave its plan unchanged")
    val builtForRevision: Int,
    @field:Schema(description = "How many of the meeting's readers read this book now")
    val readers: Int,
    @field:Schema(description = "Who reads this book now; absent for an officer recused from an item of the meeting")
    val readerIds: List<UUID>?,
    @field:Schema(description = "Papers shown as \"could not be included\"")
    val unavailablePapers: Int,
    @field:Schema(description = "Why the book FAILED: TOO_MANY_PAGES, TIME_LIMIT, SPOOL_FULL, GAVE_UP")
    val error: String?,
    @field:Schema(description = "READY and within what the caller sees of the meeting: they may open it")
    val mayOpen: Boolean,
    @field:Schema(description = "The caller's own book")
    val mine: Boolean,
    @field:Schema(description = "Its readers' copies, once the book is READY (E02)")
    val copies: CopyCountsResponse?,
)

@Schema(description = "A meeting's board book for its officers (design E01 §4): the state, the progress and each version")
data class BookStatusResponse(
    val meetingId: UUID,
    @field:Schema(description = "The latest published revision; absent before the first")
    val revision: Int?,
    val state: BookOverallState,
    @field:Schema(description = "Pages done over the wanted books")
    val pagesDone: Int,
    @field:Schema(description = "Pages over the wanted books (estimates until READY)")
    val pagesTotal: Int,
    val books: List<BookVersionResponse>,
    @field:Schema(description = "The caller's own book, when they read the meeting")
    val myBookId: UUID?,
    @field:Schema(description = "Why the meeting's last plan was refused: TOO_MANY_VIEWS or PLAN_TOO_LARGE")
    val planError: String?,
    @field:Schema(description = "The caller may ask for a compile again (secretaries and forums.manage)")
    val mayCompile: Boolean,
    @field:Schema(description = "The caller may see someone's book (an officer recused from no item)")
    val mayPreview: Boolean,
    @field:Schema(description = "The readers' copies of the READY books, together (E02)")
    val copies: CopyCountsResponse,
    val copiesState: BookCopiesState,
    @field:Schema(description = "The caller's own copy of their book now, once it is READY: \"Open the book\" opens it")
    val myCopyId: UUID?,
    @field:Schema(description = "Papers of WAITING books still waiting for their PDF rendition")
    val waitingPapers: Int,
    @field:Schema(description = "Papers the READY books show as \"could not be included\", counted once each")
    val unavailablePapers: Int,
    @field:Schema(description = "Those of them the caller may read, with their titles (the others are only counted)")
    val unavailable: List<UnavailablePaperResponse>,
    @field:Schema(description = "The organisation's page cap per book (TOO_MANY_PAGES)")
    val pageCap: Int,
    val checkedAt: Instant,
)

@Schema(description = "Someone's board book now (the officers' preview \"as\", design E01 §4)")
data class BookAsResponse(
    val userId: UUID,
    @field:Schema(description = "Their book; absent while it is not planned yet")
    val bookId: UUID?,
    val state: BookStateView,
    @field:Schema(description = "Their copy of that book, once issued (E02)")
    val copy: CopyResponse?,
    @field:Schema(description = "Their older copies still within their view and the caller's, newest first (E02)")
    val versions: List<CopyVersionResponse>,
)

/** How far the copies of a meeting's READY books are (E02 design §4): READY, every one made; PARTLY_FAILED once none is left to make. */
enum class BookCopiesState {
    /** No READY book yet: no copy is wanted. */
    NONE,

    /** Copies are being made, or wait for their turn. */
    MAKING,

    READY,

    /** Some copies could not be made, and none is left to make: "Compile again" asks again. */
    PARTLY_FAILED,
}

@Schema(description = "The copies wanted of READY books (E02 design §4): one per reader of the book, marked with their name")
data class CopyCountsResponse(
    @field:Schema(description = "Readers of READY books: each should have a copy")
    val wanted: Int,
    val ready: Int,
    val making: Int,
    @field:Schema(description = "Waiting to be made, including copies not issued yet")
    val pending: Int,
    val failed: Int,
)

@Schema(description = "A paper a book shows as \"could not be included\" that the caller may read, with its title")
data class UnavailablePaperResponse(
    val paperId: UUID,
    val title: String,
)

@Schema(description = "Someone's copy of their book now: its state and, once made, the code printed on it")
data class CopyResponse(
    val copyId: UUID,
    @field:Schema(description = "PENDING, MAKING, READY, FAILED or SKIPPED")
    val state: String,
    @field:Schema(description = "The 8-character code printed on every page, once the copy is made")
    val code: String?,
)

@Schema(description = "An older copy of someone's book, still within their view and the caller's: it opens")
data class CopyVersionResponse(
    val copyId: UUID,
    @field:Schema(description = "The revision its book was first built for, as printed on it")
    val revision: Int,
    val issuedAt: Instant,
)

@Schema(description = "A changed line of a new book, as of that book (titles only when the caller may open it)")
data class BookChangedItemResponse(
    val number: String,
    @field:Schema(description = "The number it had before (MOVED)")
    val oldNumber: String?,
    @field:Schema(description = "Its title in the new book; absent when that book is not within the caller's view or it has none")
    val title: String?,
    @field:Schema(description = "ADDED, NOW_IN_BOOK, NOW_PLACEHOLDER, RETITLED, MOVED, PAPER_ADDED, PAPER_REPLACED, PAPER_REMOVED")
    val flags: List<String>,
    @field:Schema(description = "Papers that left the line (PAPER_REMOVED)")
    val papersRemoved: Int,
)

@Schema(description = "Readers who moved from one book to another in a revision, and what changed for them")
data class BookChangeGroupResponse(
    val toBookId: UUID,
    @field:Schema(description = "Their previous book; absent for a first copy")
    val fromBookId: UUID?,
    @field:Schema(description = "How many readers made this move")
    val readers: Int,
    val itemsChanged: Int,
    @field:Schema(description = "The changed lines; absent for an officer recused from an item (counts only)")
    val items: List<BookChangedItemResponse>?,
    @field:Schema(description = "Lines no longer in the book (counted, never named)")
    val removed: Int,
    @field:Schema(description = "The meeting's date, time, place or mode changed")
    val details: Boolean,
)

@Schema(description = "What changed in a revision (E02 design §4): who got a new version of their book, and the lines that changed")
data class BookChangesResponse(
    val meetingId: UUID,
    val revision: Int,
    @field:Schema(description = "People issued a new version of their book in this revision")
    val newVersionFor: Int,
    @field:Schema(description = "Readers now whose book did not change in this revision")
    val unchanged: Int,
    val groups: List<BookChangeGroupResponse>,
    @field:Schema(description = "Counts only: the caller is recused from an item of the meeting")
    val countsOnly: Boolean,
)
