package com.memo.book.plan

import com.memo.audit.AuditLog
import com.memo.book.compile.BookPlan
import com.memo.book.store.BookRow
import com.memo.book.store.BookState
import com.memo.book.store.BookStore
import com.memo.book.store.NewBook
import com.memo.book.store.PlanError
import com.memo.common.authz.Clearances
import com.memo.common.id.IdGenerator
import com.memo.files.FileRenditions
import com.memo.meeting.BookRevision
import com.memo.meeting.BookSources
import com.memo.meeting.Visibility
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.HexFormat
import java.util.UUID

/** What one plan of a meeting did. */
sealed interface PlanOutcome {
    /** Nothing to plan: the meeting was never published and has no books. */
    data object Nothing : PlanOutcome

    /** Planned: the keys wanted now, and how many books were added, wanted again or skipped; [seq] is the plan sequence. */
    data class Planned(
        val seq: Int,
        val wanted: Set<String>,
        val added: Int,
        val revived: Int,
        val skipped: Int,
    ) : PlanOutcome {
        val changed: Boolean get() = added + revived + skipped > 0
    }

    /** Refused: the books stay as they were. */
    data class Refused(
        val error: PlanError,
    ) : PlanOutcome
}

/** A meeting's readers now by the key of their book, and the latest revision's number they were read from. */
data class BookReaders(
    val revision: Int,
    val byKey: Map<String, List<UUID>>,
) {
    /** The key of [userId]'s book, or null when they are not a reader. */
    fun keyOf(userId: UUID): String? = byKey.entries.firstOrNull { userId in it.value }?.key
}

/** A reader's book now: the key of their plan, and the view it is made from (E03 design §4.3). */
data class ReaderBook(
    val key: String,
    val view: Visibility,
)

/**
 * Plans a meeting's board books (design E01 §3.1), in one tenant transaction with the meeting's planning row locked: the
 * latest revision, its readers and their views ([BookSources]); a plan and key per reader ([PlanBuilder]), readers with
 * equal keys sharing one book; missing keys inserted PENDING and SKIPPED ones wanted again, and PENDING, WAITING or FAILED
 * books nobody wants now SKIPPED. A cancelled or unpublished meeting wants none. More than [MAX_VIEWS] distinct views, or a
 * plan larger than a book row holds, is refused and audited, and the books are left as they were. Readers' keys are not
 * stored: a reader's book is found from their view when they ask (§4). A plan that changed a book bumps the plan sequence
 * and is audited (`book.planned`, ids and counts only).
 */
@Component
class BookPlanner(
    private val sources: BookSources,
    private val renditions: FileRenditions,
    private val clearances: Clearances,
    private val store: BookStore,
    private val audit: AuditLog,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    fun plan(meetingId: UUID): PlanOutcome =
        if (sources.latest(meetingId) == null && store.meeting(meetingId) == null) PlanOutcome.Nothing else locked(meetingId)

    /**
     * The plan with the meeting's planning row locked; a cancelled or unpublished meeting (no latest revision) wants no
     * book. The revision is read after the lock (PR #409 review B-S4): a plan that waited for another reads what that one
     * read or newer, never an older revision over a newer plan.
     */
    private fun locked(meetingId: UUID): PlanOutcome {
        val before = store.lockMeeting(meetingId)
        val latest = sources.latest(meetingId)
        val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
        val byReader = latest?.let(::plans).orEmpty()
        // A reader's view changed (their key did): the annotation feed tells clients to load the list again (review B-S7).
        store.viewed(meetingId, sha256(byReader.entries.sortedBy { it.key }.joinToString("\n") { "${it.key}:${it.value.contentKey}" }))
        val books = byReader.values.associateBy { it.contentKey }
        val error =
            when {
                books.size > MAX_VIEWS -> PlanError.TOO_MANY_VIEWS
                books.values.any { it.canonical.toByteArray(Charsets.UTF_8).size > BookPlan.MAX_BYTES } -> PlanError.PLAN_TOO_LARGE
                else -> null
            }
        if (error == null) return apply(meetingId, latest, books, now)
        store.planned(meetingId, changed = false, error = error, now = now)
        // Audited once, not again for each plan that is refused the same way.
        if (before.planError != error) refused(meetingId, latest, books.size, error)
        return PlanOutcome.Refused(error)
    }

    /** Adds the missing books, wants SKIPPED ones again and skips the unwanted, then records the plan. */
    private fun apply(
        meetingId: UUID,
        latest: BookRevision?,
        books: Map<String, PlannedBook>,
        now: Instant,
    ): PlanOutcome.Planned {
        val existing = store.books(meetingId).associateBy { it.contentKey }
        val added =
            books.values.count { book ->
                existing[book.contentKey] == null && store.insert(newBook(meetingId, latest, book, now))
            }
        val revived =
            books.keys.count { key ->
                val row = existing[key]
                row != null && row.state == BookState.SKIPPED && store.revive(row.id, row.version, checkNotNull(latest).number, now)
            }
        val skipped = existing.values.count { it.contentKey !in books && it.state in BookStore.SKIPPABLE && store.skip(it.id, it.version) }
        val outcome = PlanOutcome.Planned(0, books.keys, added, revived, skipped)
        val seq = store.planned(meetingId, outcome.changed, error = null, now = now)
        if (outcome.changed) planned(meetingId, latest, outcome.copy(seq = seq), existing.values)
        return outcome.copy(seq = seq)
    }

    /**
     * [userId]'s book of [meetingId] now: the key of the plan of what they see of the latest revision, made as [plan] makes
     * it (a reader's book is found from their view when they ask, design E01 §4), and that view (the members' book, E03
     * design §4.3). Null when the meeting has no published revision, is cancelled, or they are not among its readers.
     */
    fun readerOf(
        meetingId: UUID,
        userId: UUID,
    ): ReaderBook? =
        sources.latest(meetingId)?.let { latest ->
            sources.readerView(meetingId, latest.revisionId, userId)?.let { view ->
                ReaderBook(PlanBuilder.plan(latest, view, pages(latest), clearances.levels()).contentKey, view)
            }
        }

    /**
     * The keys of [meetingId]'s books in the order a compile run takes them (design E01 §3.2): the officers' books first,
     * then by how many read them, most first. Null when the meeting has no published revision, or is cancelled: nothing of
     * it is compiled then (the next plan skips its books).
     */
    fun compileOrder(meetingId: UUID): List<String>? {
        val readers = readers(meetingId) ?: return null
        val officers = sources.officers(meetingId)
        return readers.byKey.entries
            .sortedWith(
                compareByDescending<Map.Entry<String, List<UUID>>> { entry -> entry.value.any { it in officers } }
                    .thenByDescending { it.value.size },
            ).map { it.key }
    }

    /**
     * [meetingId]'s readers now, grouped by the key of their book (the officers' status, design E01 §4): each reader's
     * plan made as [plan] makes it. Null when the meeting has no published revision, or is cancelled.
     */
    fun readers(meetingId: UUID): BookReaders? {
        val latest = sources.latest(meetingId) ?: return null
        val pages = pages(latest)
        val levels = clearances.levels()
        val byKey =
            sources
                .views(meetingId, latest.revisionId, sources.readers(meetingId))
                .entries
                .groupBy({ PlanBuilder.plan(latest, it.value, pages, levels).contentKey }, { it.key })
        return BookReaders(latest.number, byKey)
    }

    /** Each reader's plan of [revision], by user id (readers with the same view have equal plans). */
    private fun plans(revision: BookRevision): Map<UUID, PlannedBook> {
        val readers = sources.readers(revision.meetingId)
        val views = sources.views(revision.meetingId, revision.revisionId, readers)
        val pages = pages(revision)
        val levels = clearances.levels()
        return views.mapValues { PlanBuilder.plan(revision, it.value, pages, levels) }
    }

    /** The pages of the PDF renditions of [revision]'s papers that are not PDFs themselves (done ones; others plan 0). */
    private fun pages(revision: BookRevision): Map<UUID, Int> =
        renditions.pages(revision.papers.filter { it.pages == null }.map { it.fileVersionId })

    private fun newBook(
        meetingId: UUID,
        revision: BookRevision?,
        book: PlannedBook,
        now: Instant,
    ) = NewBook(
        id = ids.next(),
        meetingId = meetingId,
        contentKey = book.contentKey,
        plan = book.canonical,
        planVersion = BookPlan.VERSION,
        builtForRevision = checkNotNull(revision).number,
        classificationId = book.classificationId,
        pagesTotal = book.pagesTotal,
        plannedAt = now,
    )

    private fun planned(
        meetingId: UUID,
        revision: BookRevision?,
        outcome: PlanOutcome.Planned,
        before: Collection<BookRow>,
    ) = audit.record(
        "book.planned",
        "meeting",
        meetingId.toString(),
        after =
            mapOf(
                "meetingId" to meetingId.toString(),
                "revision" to revision?.number,
                "planSeq" to outcome.seq,
                "wanted" to outcome.wanted.size,
                "new" to outcome.added,
                "revived" to outcome.revived,
                "skipped" to outcome.skipped,
                "books" to before.size + outcome.added,
            ),
    )

    private fun refused(
        meetingId: UUID,
        revision: BookRevision?,
        views: Int,
        error: PlanError,
    ) = audit.record(
        "book.planned",
        "meeting",
        meetingId.toString(),
        after =
            mapOf(
                "meetingId" to meetingId.toString(),
                "revision" to revision?.number,
                "refused" to error.name,
                "views" to views,
            ),
    )

    companion object {
        /** The most distinct views (books) one meeting may have (design E01 §3.1). */
        const val MAX_VIEWS = 60
    }
}

/** The SHA-256 of [text] in lower-case hex (the readers' keys of a plan, for the view epoch). */
private fun sha256(text: String): String =
    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)))
