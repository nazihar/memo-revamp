package com.memo.book.store

import com.memo.book.compile.BookEntry
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_ENTRY
import com.memo.jooq.tables.references.BOOK_MEETING
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** A book as the compile run reads it (its plan is read on its own, [BookBuilds.plan]). */
data class BuildRow(
    val id: UUID,
    val meetingId: UUID,
    val contentKey: String,
    val builtForRevision: Int,
    val state: BookState,
    val attempts: Int,
    val plannedAt: Instant,
    val startedAt: Instant?,
    val version: Long,
)

/** What a compiled and stored book records with its READY (design E01 §1.4). */
data class BuiltBook(
    val pages: Int,
    val unavailablePapers: Int,
    val fileId: UUID,
    val fileVersionId: UUID,
    val sha256: String,
    val bytes: Long,
    val textFileVersionId: UUID,
    val builtAt: Instant,
)

/**
 * The compile run's writes on books (design E01 §3.2), inside tenant transactions: each a guarded update by state and
 * version (AGENTS.md §4) that the `book_guard` trigger holds to design §1.3, answering false when it lost.
 */
@Repository
class BookBuilds(
    private val tenantDsl: TenantDsl,
) {
    /** [meetingId]'s books a run may have to do: PENDING, WAITING and COMPILING. */
    fun queue(meetingId: UUID): List<BuildRow> =
        tenantDsl
            .current()
            .select(
                BOOK.ID,
                BOOK.MEETING_ID,
                BOOK.CONTENT_KEY,
                BOOK.BUILT_FOR_REVISION,
                BOOK.STATE,
                BOOK.ATTEMPTS,
                BOOK.PLANNED_AT,
                BOOK.STARTED_AT,
                BOOK.VERSION,
            ).from(BOOK)
            .where(BOOK.MEETING_ID.eq(meetingId), BOOK.STATE.`in`(QUEUED.map { it.name }))
            .orderBy(BOOK.PLANNED_AT, BOOK.ID)
            .fetch {
                BuildRow(
                    id = it.value1()!!,
                    meetingId = it.value2()!!,
                    contentKey = it.value3()!!,
                    builtForRevision = it.value4()!!,
                    state = BookState.valueOf(it.value5()!!),
                    attempts = it.value6()!!,
                    plannedAt = it.value7()!!.toInstant(),
                    startedAt = it.value8()?.toInstant(),
                    version = it.value9()!!,
                )
            }

    /** Book [bookId]'s plan, in the canonical form it was planned in (jsonb keeps the same values). */
    fun plan(bookId: UUID): String =
        tenantDsl
            .current()
            .select(BOOK.PLAN)
            .from(BOOK)
            .where(BOOK.ID.eq(bookId))
            .fetchSingle()
            .value1()!!
            .data()

    /** PENDING → COMPILING for this run, started at [now], its progress back to 0. */
    fun start(
        id: UUID,
        version: Long,
        now: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK)
            .set(BOOK.STATE, BookState.COMPILING.name)
            .set(BOOK.STARTED_AT, now.atOffset(ZoneOffset.UTC))
            .set(BOOK.PAGES_DONE, 0)
            .set(BOOK.VERSION, version + 1)
            .where(BOOK.ID.eq(id), BOOK.STATE.eq(BookState.PENDING.name), BOOK.VERSION.eq(version))
            .execute() == 1

    /** A COMPILING book's progress: [pagesDone], held to its pages in all. */
    fun progress(
        id: UUID,
        version: Long,
        pagesDone: Int,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK)
            .set(BOOK.PAGES_DONE, DSL.least(BOOK.PAGES_TOTAL, DSL.inline(pagesDone)))
            .set(BOOK.VERSION, version + 1)
            .where(BOOK.ID.eq(id), BOOK.STATE.eq(BookState.COMPILING.name), BOOK.VERSION.eq(version))
            .execute() == 1

    /** COMPILING → READY with what was [built]; its pages in all become the book's own. */
    fun ready(
        id: UUID,
        version: Long,
        built: BuiltBook,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK)
            .set(BOOK.STATE, BookState.READY.name)
            .set(BOOK.PAGES_TOTAL, built.pages)
            .set(BOOK.PAGES_DONE, built.pages)
            .set(BOOK.UNAVAILABLE_PAPERS, built.unavailablePapers)
            .set(BOOK.FILE_ID, built.fileId)
            .set(BOOK.FILE_VERSION_ID, built.fileVersionId)
            .set(BOOK.SHA256, built.sha256)
            .set(BOOK.BYTES, built.bytes)
            .set(BOOK.TEXT_FILE_VERSION_ID, built.textFileVersionId)
            .set(BOOK.BUILT_AT, built.builtAt.atOffset(ZoneOffset.UTC))
            .set(BOOK.VERSION, version + 1)
            .where(BOOK.ID.eq(id), BOOK.STATE.eq(BookState.COMPILING.name), BOOK.VERSION.eq(version))
            .execute() == 1

    /** A READY book's parts, written once with its READY. */
    fun entries(
        bookId: UUID,
        entries: List<BookEntry>,
    ) {
        val dsl = tenantDsl.current()
        val tenant = tenantDsl.tenant().value
        dsl
            .batch(
                entries.map { entry ->
                    dsl
                        .insertInto(BOOK_ENTRY)
                        .set(BOOK_ENTRY.TENANT_ID, tenant)
                        .set(BOOK_ENTRY.BOOK_ID, bookId)
                        .set(BOOK_ENTRY.POSITION, entry.position)
                        .set(BOOK_ENTRY.KIND, entry.kind.name)
                        .set(BOOK_ENTRY.SECTION_ID, entry.sectionId)
                        .set(BOOK_ENTRY.ITEM_ID, entry.itemId)
                        .set(BOOK_ENTRY.PAPER_ID, entry.paperId)
                        .set(BOOK_ENTRY.FILE_VERSION_ID, entry.fileVersionId)
                        .set(BOOK_ENTRY.FIRST_PAGE, entry.firstPage)
                        .set(BOOK_ENTRY.PAGES, entry.pages)
                },
            ).execute()
    }

    /**
     * Any other move of design §1.3 the run makes: PENDING ⇄ WAITING, COMPILING → PENDING (a transient failure, with its
     * [attempts]) and COMPILING → FAILED (with its [error] code and [attempts]). False on a stale [version] or another state.
     */
    fun move(
        id: UUID,
        version: Long,
        from: BookState,
        to: BookState,
        attempts: Int? = null,
        error: String? = null,
    ): Boolean {
        val update =
            tenantDsl
                .current()
                .update(BOOK)
                .set(BOOK.STATE, to.name)
                .set(BOOK.ERROR, error)
                .set(BOOK.VERSION, version + 1)
        val withAttempts = if (attempts != null) update.set(BOOK.ATTEMPTS, attempts) else update
        return withAttempts.where(BOOK.ID.eq(id), BOOK.STATE.eq(from.name), BOOK.VERSION.eq(version)).execute() == 1
    }

    /**
     * A book a dead run left COMPILING, PENDING again with its [attempts] and no start: due at once (the lease's expiry
     * was its wait). False on a stale [version] or another state.
     */
    fun requeue(
        id: UUID,
        version: Long,
        attempts: Int,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK)
            .set(BOOK.STATE, BookState.PENDING.name)
            .set(BOOK.ATTEMPTS, attempts)
            .setNull(BOOK.STARTED_AT)
            .set(BOOK.VERSION, version + 1)
            .where(BOOK.ID.eq(id), BOOK.STATE.eq(BookState.COMPILING.name), BOOK.VERSION.eq(version))
            .execute() == 1

    /**
     * The meetings with books waiting for a run, with their plan sequence: the backfill's and the sweep's kick. PENDING or
     * WAITING books, and COMPILING ones whose meeting's lease is free or expired (a run that died or was dropped after its
     * retries, PR #409 review B-S2).
     */
    fun waitingMeetings(now: Instant): Map<UUID, Int> =
        tenantDsl
            .current()
            .selectDistinct(BOOK_MEETING.MEETING_ID, BOOK_MEETING.PLAN_SEQ)
            .from(BOOK_MEETING)
            .join(BOOK)
            .on(BOOK.TENANT_ID.eq(BOOK_MEETING.TENANT_ID), BOOK.MEETING_ID.eq(BOOK_MEETING.MEETING_ID))
            .where(
                BOOK.STATE
                    .`in`(BookState.PENDING.name, BookState.WAITING.name)
                    .or(
                        BOOK.STATE
                            .eq(BookState.COMPILING.name)
                            .and(BOOK_MEETING.LEASE_UNTIL.isNull.or(BOOK_MEETING.LEASE_UNTIL.lt(now.atOffset(ZoneOffset.UTC)))),
                    ),
            ).fetchMap({ it.value1()!! }, { it.value2()!! })

    /** The meetings that were ever planned, of [meetingIds]. */
    fun planned(meetingIds: Collection<UUID>): Set<UUID> =
        if (meetingIds.isEmpty()) {
            emptySet()
        } else {
            tenantDsl
                .current()
                .select(BOOK_MEETING.MEETING_ID)
                .from(BOOK_MEETING)
                .where(BOOK_MEETING.MEETING_ID.`in`(meetingIds))
                .fetchSet { it.value1()!! }
        }

    companion object {
        /** The states a compile run looks at. */
        val QUEUED = setOf(BookState.PENDING, BookState.WAITING, BookState.COMPILING)
    }
}

/**
 * The compile run's lease on a meeting (design E01 §3.2, invariant 5): one run per meeting at a time. A lease is taken
 * when free or expired, renewed with each progress write, and released at the run's end; a run that dies leaves it to
 * expire. Each call in its own tenant transaction (the caller's).
 */
@Repository
class BookLeases(
    private val tenantDsl: TenantDsl,
) {
    /** Takes [meetingId]'s lease for [holder] until [until] when nobody holds it at [now]; false when another run does. */
    fun take(
        meetingId: UUID,
        holder: String,
        now: Instant,
        until: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_MEETING)
            .set(BOOK_MEETING.LEASE_UNTIL, until.atOffset(ZoneOffset.UTC))
            .set(BOOK_MEETING.LEASE_HOLDER, holder)
            .where(
                BOOK_MEETING.MEETING_ID.eq(meetingId),
                BOOK_MEETING.LEASE_UNTIL.isNull.or(BOOK_MEETING.LEASE_UNTIL.lt(now.atOffset(ZoneOffset.UTC))),
            ).execute() == 1

    /** Extends [holder]'s lease to [until]; false when it is no longer theirs. */
    fun renew(
        meetingId: UUID,
        holder: String,
        until: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_MEETING)
            .set(BOOK_MEETING.LEASE_UNTIL, until.atOffset(ZoneOffset.UTC))
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId), BOOK_MEETING.LEASE_HOLDER.eq(holder))
            .execute() == 1

    /** Gives [holder]'s lease back. */
    fun release(
        meetingId: UUID,
        holder: String,
    ) {
        tenantDsl
            .current()
            .update(BOOK_MEETING)
            .setNull(BOOK_MEETING.LEASE_UNTIL)
            .setNull(BOOK_MEETING.LEASE_HOLDER)
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId), BOOK_MEETING.LEASE_HOLDER.eq(holder))
            .execute()
    }
}
