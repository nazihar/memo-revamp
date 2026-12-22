package com.memo.book.api

import com.memo.book.compile.BookLimits
import com.memo.book.compile.BookPlan
import com.memo.book.job.BookBuilder
import com.memo.book.job.BookRuns
import com.memo.book.store.CopyReads
import com.memo.tenancy.TenantSettings
import org.springframework.stereotype.Component
import java.util.UUID

/** The papers the READY books show as "could not be included": how many, and those the caller may read, with titles. */
data class UnavailablePapers(
    val count: Int,
    val readable: List<UnavailablePaperResponse>,
)

/**
 * What E01's panel could only hint at (E02 design §4, §6): how many papers WAITING books still wait for, which papers
 * could not be included (titles only of papers the officer may read, threat model I5), and the tenant's page cap. Inside
 * a tenant transaction.
 */
@Component
class BookGaps(
    private val copies: CopyReads,
    private val builder: BookBuilder,
    private val settings: TenantSettings,
) {
    /** The papers of [waiting] (WAITING books' plans) whose PDF rendition is still pending, each counted once. */
    fun waitingPapers(waiting: Collection<BookPlan>): Int {
        val papers = waiting.flatMap { it.papers }.distinctBy { it.paperId }
        if (papers.isEmpty()) return 0
        val pending = builder.fetcher.waiting(papers.map { it.fileVersionId }.distinct())
        return papers.count { it.fileVersionId in pending }
    }

    /** The papers READY books ([ready], id to plan, those with any) show as "could not be included". */
    fun unavailable(
        ready: Map<UUID, BookPlan>,
        officer: BookOfficer,
    ): UnavailablePapers {
        val byBook = copies.unavailable(ready.keys)
        val ids = byBook.values.flatten().distinct()
        val titles = ready.values.flatMap { it.papers }.associate { it.paperId to it.title }
        val readable = officer.own?.papers.orEmpty()
        return UnavailablePapers(
            count = ids.size,
            readable = ids.filter { it in readable }.mapNotNull { id -> titles[id]?.let { UnavailablePaperResponse(id, it) } },
        )
    }

    /** The tenant's page cap per book (`book.pages.max`). */
    fun pageCap(): Int = BookLimits.capOf(settings.get(BookRuns.PAGES_SETTING)?.value)
}
