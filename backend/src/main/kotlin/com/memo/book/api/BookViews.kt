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
    val checkedAt: Instant,
)

@Schema(description = "Someone's board book now (the officers' preview \"as\", design E01 §4)")
data class BookAsResponse(
    val userId: UUID,
    @field:Schema(description = "Their book; absent while it is not planned yet")
    val bookId: UUID?,
    val state: BookStateView,
)
