package com.memo.book.compile

import com.memo.memo.ReportColumn
import com.memo.memo.ReportDocument
import com.memo.memo.ReportPages
import com.memo.memo.ReportSection
import com.memo.memo.ReportTable
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

/** A part we draw, written to the spool. */
internal data class Rendered(
    val file: Path,
    val pages: Int,
)

/**
 * The pages a book draws itself, through `ReportPages` (ADR-0052) without their own page count: the cover, the contents,
 * section dividers, placeholders and "could not be included" pages. Each goes to a file of its own in [spool]; the running
 * header is the meeting's [label].
 */
internal class BookPages(
    private val pages: ReportPages,
    private val label: String,
    private val spool: Path,
) {
    private var next = 0

    fun cover(
        cover: BookCover,
        revision: Int,
    ): Rendered {
        val lines =
            listOfNotNull(
                BookWords.WHEN to BookWords.time(cover.startsAt, cover.endsAt, cover.zone),
                BookWords.MODE to cover.mode,
                cover.place?.let { BookWords.PLACE to it },
                BookWords.CLASSIFICATION to cover.classification,
                BookWords.REVISION to BookWords.revision(revision),
            )
        return render(cover.committee, listOf(ReportSection("${cover.label} · ${BookWords.BOOK}", lines = lines)))
    }

    /**
     * The contents: per section its lines, and under an item its papers, each with its first page in [firstPages] (by item
     * or paper id). An item without papers reads "No papers"; a paper in [unavailable] is marked as not included.
     */
    fun contents(
        plan: BookPlan,
        firstPages: Map<UUID, Int>,
        unavailable: Set<UUID>,
    ): Rendered {
        val sections =
            plan.sections.map { section ->
                val heading = if (section.membersOnly) "${section.title} · ${BookWords.MEMBERS_ONLY}" else section.title
                ReportSection(heading, table = ReportTable(COLUMNS, section.lines.flatMap { rows(it, firstPages, unavailable) }))
            }
        return render(BookWords.CONTENTS, sections.ifEmpty { listOf(ReportSection(BookWords.AGENDA, listOf(BookWords.NOTHING))) })
    }

    fun divider(section: PlanSection): Rendered {
        val note = ReportSection(BookWords.MEMBERS_ONLY, listOf(BookWords.MEMBERS_ONLY_TEXT))
        return render(section.title, if (section.membersOnly) listOf(note) else emptyList())
    }

    fun placeholder(line: PlanPlaceholder): Rendered =
        render(BookWords.item(line.number), listOf(ReportSection(line.title ?: BookWords.RESTRICTED_ITEM, listOf(BookWords.NOT_IN_BOOK))))

    fun unavailable(
        item: PlanItem,
        paper: PlanPaper,
    ): Rendered = render(paper.title, listOf(ReportSection(BookWords.line(item.number, item.title), listOf(BookWords.COULD_NOT_INCLUDE))))

    private fun rows(
        line: PlanLine,
        firstPages: Map<UUID, Int>,
        unavailable: Set<UUID>,
    ): List<List<String>> =
        when (line) {
            is PlanPlaceholder -> {
                listOf(listOf(line.number, line.title ?: BookWords.RESTRICTED_ITEM, page(firstPages[line.itemId])))
            }

            is PlanItem -> {
                val item = listOf(line.number, line.title, firstPages[line.itemId]?.toString() ?: BookWords.NO_PAPERS)
                listOf(item) +
                    line.papers.map { paper ->
                        val note = if (paper.paperId in unavailable) " (${BookWords.COULD_NOT_INCLUDE_SHORT})" else ""
                        listOf("", "– ${paper.title}$note", page(firstPages[paper.paperId]))
                    }
            }
        }

    private fun page(first: Int?) = first?.toString().orEmpty()

    private fun render(
        title: String,
        sections: List<ReportSection>,
    ): Rendered {
        val file = spool.resolve("generated-${next++}.pdf")
        val result =
            Files.newOutputStream(file).use { out ->
                pages.render(ReportDocument(title, label, "", sections, numbered = false), out)
            }
        return Rendered(file, result.pages)
    }

    private companion object {
        val COLUMNS =
            listOf(
                ReportColumn(BookWords.COLUMN_ITEM, ITEM_WEIGHT),
                ReportColumn(BookWords.COLUMN_TITLE, TITLE_WEIGHT),
                ReportColumn(BookWords.COLUMN_PAGE, PAGE_WEIGHT),
            )
        const val ITEM_WEIGHT = 0.6f
        const val TITLE_WEIGHT = 6f
        const val PAGE_WEIGHT = 0.8f
    }
}
