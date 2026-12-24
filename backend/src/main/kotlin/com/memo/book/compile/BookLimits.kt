package com.memo.book.compile

import java.time.Duration

/**
 * The hostile-file and size limits of one compile (design §3.3, threat model D1). [maxPages] is the tenant's page cap
 * (500 to 5,000, 3,000 by default); [paperTime] bounds opening and sanitising one paper, [bookTime] the whole book with its
 * text. A paper keeps at most [outlinePerPaper] of its own bookmarks, [outlineDepth] levels deep, and at most
 * [annotationsPerPage] annotations on a page. A form of more than [formFields] fields is not flattened: the paper is then
 * "could not be included". So is a paper whose object numbers run more than [unusedNumbers] past the objects it has: PDFBox
 * writes an entry for every unused number, and one object numbered 744444444 in a 600-byte file took the whole heap.
 */
data class BookLimits(
    val maxPages: Int = DEFAULT_MAX_PAGES,
    val paperTime: Duration = Duration.ofSeconds(PAPER_SECONDS),
    val bookTime: Duration = Duration.ofMinutes(BOOK_MINUTES),
    val outlinePerPaper: Int = OUTLINE_PER_PAPER,
    val outlineDepth: Int = OUTLINE_DEPTH,
    val annotationsPerPage: Int = ANNOTATIONS_PER_PAGE,
    val formFields: Int = FORM_FIELDS,
    val unusedNumbers: Int = UNUSED_NUMBERS,
) {
    init {
        require(maxPages in MIN_MAX_PAGES..MAX_MAX_PAGES) { "the page cap is between $MIN_MAX_PAGES and $MAX_MAX_PAGES" }
    }

    companion object {
        const val DEFAULT_MAX_PAGES = 3_000
        const val MIN_MAX_PAGES = 500
        const val MAX_MAX_PAGES = 5_000
        private const val PAPER_SECONDS = 30L
        private const val BOOK_MINUTES = 15L
        private const val OUTLINE_PER_PAPER = 200
        private const val OUTLINE_DEPTH = 2
        private const val ANNOTATIONS_PER_PAGE = 500
        private const val FORM_FIELDS = 2_000
        private const val UNUSED_NUMBERS = 250_000

        /** The page cap a tenant setting's [value] gives: 500 to 5,000; [DEFAULT_MAX_PAGES] when unset or out of range. */
        fun capOf(value: String?): Int = value?.toIntOrNull()?.takeIf { it in MIN_MAX_PAGES..MAX_MAX_PAGES } ?: DEFAULT_MAX_PAGES
    }
}

/** Why a book could not be made at all (the book is FAILED with this code). */
enum class BookFailure {
    /** The book would be longer than the tenant's page cap. */
    TOO_MANY_PAGES,

    /** The book took longer than its time limit. */
    TIME_LIMIT,
}

/** A limit of the whole book was passed; the caller marks the book FAILED with [failure]. */
class BookLimitExceeded(
    val failure: BookFailure,
) : RuntimeException("book limit exceeded: $failure")

/** A time limit counted from its creation, on a monotonic clock ([ticker], nanoseconds). */
class Deadline(
    limit: Duration,
    private val ticker: () -> Long = System::nanoTime,
) {
    private val end = ticker() + limit.toNanos()

    val expired: Boolean get() = ticker() - end > 0

    /** Throws [BookLimitExceeded] with [BookFailure.TIME_LIMIT] once the time is up. */
    fun check() {
        if (expired) throw BookLimitExceeded(BookFailure.TIME_LIMIT)
    }
}
