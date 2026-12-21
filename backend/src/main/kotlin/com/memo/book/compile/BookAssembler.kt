package com.memo.book.compile

import com.memo.memo.ReportPages
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

/** What a part of a book is (the `book_entry.kind` of design §1.4). */
enum class BookEntryKind { COVER, CONTENTS, SECTION, PAPER, PLACEHOLDER, UNAVAILABLE }

/** One part of a compiled book: where it starts (from 1) and how many pages it has, with the ids it stands for. */
data class BookEntry(
    val position: Int,
    val kind: BookEntryKind,
    val sectionId: UUID?,
    val itemId: UUID?,
    val paperId: UUID?,
    val fileVersionId: UUID?,
    val firstPage: Int,
    val pages: Int,
)

/** A compiled book: its pages, its parts in order, and the papers that could not be included. */
data class AssembledBook(
    val pages: Int,
    val entries: List<BookEntry>,
    val unavailablePapers: Int,
)

/**
 * What to compile: the [plan], the revision it is first built for (printed on the cover, not part of the plan), the
 * prepared papers by file version id (a paper missing here could not be included), the [limits], and a [progress]
 * callback that gets the pages bound so far at least every 100 pages. The generated pages are drawn in a directory
 * under [spool] (the compile run's, design §3.2; null: the temporary directory).
 */
data class BookInput(
    val plan: BookPlan,
    val builtForRevision: Int,
    val papers: Map<UUID, PreparedPaper>,
    val limits: BookLimits = BookLimits(),
    val progress: (Int) -> Unit = {},
    val ticker: () -> Long = System::nanoTime,
    val spool: Path? = null,
)

/** A part in book order, as a file in the spool, with what it stands for. */
internal data class Part(
    val kind: BookEntryKind,
    val file: Path,
    val pages: Int,
    val section: PlanSection? = null,
    val line: PlanLine? = null,
    val paper: PlanPaper? = null,
)

/**
 * Turns a plan and its prepared papers into one PDF (design §3.2): the cover, the contents with each part's first page,
 * a divider per section, each item's papers (or a placeholder, or a "could not be included" page), "{label} · Page n of
 * N" on every page, the outline, page labels and object streams. Everything runs in file-backed memory, with the sources
 * open until the book is saved. Throws [BookLimitExceeded] over the page cap or the time limit.
 */
@Component
class BookAssembler(
    private val reportPages: ReportPages,
) {
    fun assemble(
        input: BookInput,
        out: Path,
    ): AssembledBook {
        val deadline = Deadline(input.limits.bookTime, input.ticker)
        val spool = input.spool?.let { Files.createTempDirectory(it, "book-") } ?: Files.createTempDirectory("book-")
        try {
            val generated = BookPages(reportPages, input.plan.cover.label, spool)
            val body = body(input, generated, deadline)
            val cover = generated.cover(input.plan.cover, input.builtForRevision).let { Part(BookEntryKind.COVER, it.file, it.pages) }
            checkPages(cover.pages + body.sumOf { it.pages }, input.limits)
            val contents = contents(input.plan, cover, body, generated)
            val parts = listOf(cover, contents) + body
            checkPages(parts.sumOf { it.pages }, input.limits)
            deadline.check()
            return BookBinder(input.plan.cover.label, deadline, input.progress).bind(parts, out)
        } finally {
            spool.toFile().deleteRecursively()
        }
    }

    /** Dividers, papers, placeholders and "could not be included" pages, in plan order. */
    private fun body(
        input: BookInput,
        generated: BookPages,
        deadline: Deadline,
    ): List<Part> =
        input.plan.sections.flatMap { section ->
            deadline.check()
            val divider = generated.divider(section).let { Part(BookEntryKind.SECTION, it.file, it.pages, section) }
            listOf(divider) +
                section.lines.flatMap { line ->
                    when (line) {
                        is PlanPlaceholder -> {
                            val page = generated.placeholder(line)
                            listOf(Part(BookEntryKind.PLACEHOLDER, page.file, page.pages, section, line))
                        }

                        is PlanItem -> {
                            line.papers.map { paper -> paper(input, generated, section, line, paper) }
                        }
                    }
                }
        }

    private fun paper(
        input: BookInput,
        generated: BookPages,
        section: PlanSection,
        item: PlanItem,
        paper: PlanPaper,
    ): Part =
        when (val prepared = input.papers[paper.fileVersionId] ?: PreparedPaper.Unavailable(UnavailableReason.MISSING)) {
            is PreparedPaper.Ready -> {
                Part(BookEntryKind.PAPER, prepared.file, prepared.pages, section, item, paper)
            }

            is PreparedPaper.Unavailable -> {
                val page = generated.unavailable(item, paper)
                Part(BookEntryKind.UNAVAILABLE, page.file, page.pages, section, item, paper)
            }
        }

    /**
     * The contents, whose own length moves every number after it: drawn with a guess of its length, then again until the
     * length it was drawn for is the length it has (once more at most, in practice).
     */
    private fun contents(
        plan: BookPlan,
        cover: Part,
        body: List<Part>,
        generated: BookPages,
    ): Part {
        val unavailable = body.filter { it.kind == BookEntryKind.UNAVAILABLE }.mapNotNull { it.paper?.paperId }.toSet()
        var guess = 1
        repeat(CONTENTS_TRIES) {
            val drawn = generated.contents(plan, firstPages(cover.pages + guess, body), unavailable)
            if (drawn.pages == guess) return Part(BookEntryKind.CONTENTS, drawn.file, drawn.pages)
            guess = drawn.pages
        }
        error("the contents did not settle on a length")
    }

    private fun checkPages(
        pages: Int,
        limits: BookLimits,
    ) {
        if (pages > limits.maxPages) throw BookLimitExceeded(BookFailure.TOO_MANY_PAGES)
    }

    internal companion object {
        private const val CONTENTS_TRIES = 4

        /** The first page (from 1) of each item and paper in [body], which starts after [before] pages. */
        fun firstPages(
            before: Int,
            body: List<Part>,
        ): Map<UUID, Int> {
            val first = HashMap<UUID, Int>()
            var page = before + 1
            body.forEach { part ->
                part.line?.let { first.putIfAbsent(it.itemId, page) }
                part.paper?.let { first[it.paperId] = page }
                page += part.pages
            }
            return first
        }
    }
}
