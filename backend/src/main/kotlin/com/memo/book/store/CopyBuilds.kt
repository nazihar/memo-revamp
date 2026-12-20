package com.memo.book.store

import com.memo.book.compile.BookEntry
import com.memo.book.compile.BookEntryKind
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_CHANGE
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.jooq.tables.references.BOOK_ENTRY
import com.memo.jooq.tables.references.BOOK_MEETING
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** A copy as the copy run reads it, with what it needs of its book (key, revision, file). */
data class CopyBuildRow(
    val id: UUID,
    val meetingId: UUID,
    val bookId: UUID,
    val userId: UUID,
    val changeId: UUID?,
    val state: CopyState,
    val attempts: Int,
    val code: String?,
    val issuedAt: Instant,
    val startedAt: Instant?,
    val version: Long,
    val contentKey: String,
    val builtForRevision: Int,
    val bookFileVersionId: UUID,
)

/** What a made and stored copy records with its READY (E02 design §1.4). */
data class MadeCopy(
    val fileId: UUID,
    val fileVersionId: UUID,
    val sha256: String,
    val bytes: Long,
    val madeAt: Instant,
)

/**
 * The copy run's reads and writes (E02 design §3.2), inside tenant transactions: each move a guarded update by state and
 * version that the `book_copy_guard` trigger holds to design §1.3, answering false when it lost.
 */
@Repository
class CopyBuilds(
    private val tenantDsl: TenantDsl,
) {
    /** [meetingId]'s copies a run may have to make: PENDING and MAKING, of READY books. */
    fun queue(meetingId: UUID): List<CopyBuildRow> =
        tenantDsl
            .current()
            .select(
                BOOK_COPY.ID,
                BOOK_COPY.MEETING_ID,
                BOOK_COPY.BOOK_ID,
                BOOK_COPY.USER_ID,
                BOOK_COPY.CHANGE_ID,
                BOOK_COPY.STATE,
                BOOK_COPY.ATTEMPTS,
                BOOK_COPY.CODE,
                BOOK_COPY.ISSUED_AT,
                BOOK_COPY.STARTED_AT,
                BOOK_COPY.VERSION,
                BOOK.CONTENT_KEY,
                BOOK.BUILT_FOR_REVISION,
                BOOK.FILE_VERSION_ID,
            ).from(BOOK_COPY)
            .join(BOOK)
            .on(BOOK.TENANT_ID.eq(BOOK_COPY.TENANT_ID), BOOK.ID.eq(BOOK_COPY.BOOK_ID))
            .where(
                BOOK_COPY.MEETING_ID.eq(meetingId),
                BOOK_COPY.STATE.`in`(CopyState.PENDING.name, CopyState.MAKING.name),
                BOOK.STATE.eq(BookState.READY.name),
            ).orderBy(BOOK_COPY.ISSUED_AT, BOOK_COPY.ID)
            .fetch {
                CopyBuildRow(
                    id = it.value1()!!,
                    meetingId = it.value2()!!,
                    bookId = it.value3()!!,
                    userId = it.value4()!!,
                    changeId = it.value5(),
                    state = CopyState.valueOf(it.value6()!!),
                    attempts = it.value7()!!,
                    code = it.value8(),
                    issuedAt = it.value9()!!.toInstant(),
                    startedAt = it.value10()?.toInstant(),
                    version = it.value11()!!,
                    contentKey = it.value12()!!,
                    builtForRevision = it.value13()!!,
                    bookFileVersionId = it.value14()!!,
                )
            }

    /**
     * PENDING → MAKING for this run, started at [now], with [code] unless the copy drew one before (a retry prints the same
     * code). False on a stale [version] or another state; a code another copy holds throws (the caller draws again).
     */
    fun start(
        id: UUID,
        version: Long,
        code: String,
        now: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_COPY)
            .set(BOOK_COPY.STATE, CopyState.MAKING.name)
            .set(BOOK_COPY.CODE, DSL.coalesce(BOOK_COPY.CODE, DSL.`val`(code)))
            .set(BOOK_COPY.STARTED_AT, now.atOffset(ZoneOffset.UTC))
            .set(BOOK_COPY.VERSION, version + 1)
            .where(BOOK_COPY.ID.eq(id), BOOK_COPY.STATE.eq(CopyState.PENDING.name), BOOK_COPY.VERSION.eq(version))
            .execute() == 1

    /** The code copy [id] drew. */
    fun code(id: UUID): String? =
        tenantDsl
            .current()
            .select(BOOK_COPY.CODE)
            .from(BOOK_COPY)
            .where(BOOK_COPY.ID.eq(id))
            .fetchOne { it.value1() }

    /** MAKING → READY with what was [made]. */
    fun ready(
        id: UUID,
        version: Long,
        made: MadeCopy,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_COPY)
            .set(BOOK_COPY.STATE, CopyState.READY.name)
            .set(BOOK_COPY.FILE_ID, made.fileId)
            .set(BOOK_COPY.FILE_VERSION_ID, made.fileVersionId)
            .set(BOOK_COPY.SHA256, made.sha256)
            .set(BOOK_COPY.BYTES, made.bytes)
            .set(BOOK_COPY.MADE_AT, made.madeAt.atOffset(ZoneOffset.UTC))
            .set(BOOK_COPY.VERSION, version + 1)
            .where(BOOK_COPY.ID.eq(id), BOOK_COPY.STATE.eq(CopyState.MAKING.name), BOOK_COPY.VERSION.eq(version))
            .execute() == 1

    /**
     * Any other move of design §1.3 the run makes: PENDING → SKIPPED (no longer wanted), MAKING → PENDING (a transient
     * failure, with its [attempts]) and MAKING → FAILED (with its [error] code and [attempts]). False on a stale [version]
     * or another state.
     */
    fun move(
        id: UUID,
        version: Long,
        from: CopyState,
        to: CopyState,
        attempts: Int? = null,
        error: String? = null,
    ): Boolean {
        val update =
            tenantDsl
                .current()
                .update(BOOK_COPY)
                .set(BOOK_COPY.STATE, to.name)
                .set(BOOK_COPY.ERROR, error)
                .set(BOOK_COPY.VERSION, version + 1)
        val withAttempts = if (attempts != null) update.set(BOOK_COPY.ATTEMPTS, attempts) else update
        return withAttempts.where(BOOK_COPY.ID.eq(id), BOOK_COPY.STATE.eq(from.name), BOOK_COPY.VERSION.eq(version)).execute() == 1
    }

    /** A copy a dead run left MAKING, PENDING again with its [attempts] and no start: due at once. */
    fun requeue(
        id: UUID,
        version: Long,
        attempts: Int,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_COPY)
            .set(BOOK_COPY.STATE, CopyState.PENDING.name)
            .set(BOOK_COPY.ATTEMPTS, attempts)
            .setNull(BOOK_COPY.STARTED_AT)
            .set(BOOK_COPY.VERSION, version + 1)
            .where(BOOK_COPY.ID.eq(id), BOOK_COPY.STATE.eq(CopyState.MAKING.name), BOOK_COPY.VERSION.eq(version))
            .execute() == 1

    /** Change [changeId]'s summary JSON. */
    fun summary(changeId: UUID): String =
        tenantDsl
            .current()
            .select(BOOK_CHANGE.SUMMARY)
            .from(BOOK_CHANGE)
            .where(BOOK_CHANGE.ID.eq(changeId))
            .fetchSingle()
            .value1()!!
            .data()

    /** READY book [bookId]'s parts in order. */
    fun entries(bookId: UUID): List<BookEntry> =
        tenantDsl
            .current()
            .selectFrom(BOOK_ENTRY)
            .where(BOOK_ENTRY.BOOK_ID.eq(bookId))
            .orderBy(BOOK_ENTRY.POSITION)
            .fetch {
                BookEntry(
                    position = it.position,
                    kind = BookEntryKind.valueOf(it.kind),
                    sectionId = it.sectionId,
                    itemId = it.itemId,
                    paperId = it.paperId,
                    fileVersionId = it.fileVersionId,
                    firstPage = it.firstPage,
                    pages = it.pages,
                )
            }
}

/**
 * The copy run's lease on a meeting (E02 design §3.2): one copy run per meeting at a time, apart from the compile's
 * lease so copies and compiles run side by side. Taken when free or expired, renewed after each copy, released at the
 * run's end; a run that dies leaves it to expire. Each call in the caller's tenant transaction.
 */
@Repository
class CopyLeases(
    private val tenantDsl: TenantDsl,
) {
    /** Takes [meetingId]'s copy lease for [holder] until [until] when nobody holds it at [now]. */
    fun take(
        meetingId: UUID,
        holder: String,
        now: Instant,
        until: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_MEETING)
            .set(BOOK_MEETING.COPY_LEASE_UNTIL, until.atOffset(ZoneOffset.UTC))
            .set(BOOK_MEETING.COPY_LEASE_HOLDER, holder)
            .where(
                BOOK_MEETING.MEETING_ID.eq(meetingId),
                BOOK_MEETING.COPY_LEASE_UNTIL.isNull.or(BOOK_MEETING.COPY_LEASE_UNTIL.lt(now.atOffset(ZoneOffset.UTC))),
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
            .set(BOOK_MEETING.COPY_LEASE_UNTIL, until.atOffset(ZoneOffset.UTC))
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId), BOOK_MEETING.COPY_LEASE_HOLDER.eq(holder))
            .execute() == 1

    /** Gives [holder]'s lease back. */
    fun release(
        meetingId: UUID,
        holder: String,
    ) {
        tenantDsl
            .current()
            .update(BOOK_MEETING)
            .setNull(BOOK_MEETING.COPY_LEASE_UNTIL)
            .setNull(BOOK_MEETING.COPY_LEASE_HOLDER)
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId), BOOK_MEETING.COPY_LEASE_HOLDER.eq(holder))
            .execute()
    }
}
