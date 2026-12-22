package com.memo.book.store

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_CHANGE
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.jooq.tables.references.BOOK_MEETING
import org.jooq.JSONB
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Where a copy stands (E02 design §1.3). */
enum class CopyState { PENDING, MAKING, READY, FAILED, SKIPPED }

/** A copy as the issuer reads it: whose, of which book, from which change, and where it stands. */
data class CopyRow(
    val id: UUID,
    val bookId: UUID,
    val userId: UUID,
    val changeId: UUID?,
    val state: CopyState,
    val madeAt: Instant?,
    val version: Long,
)

/** A copy to insert as PENDING. */
data class NewCopy(
    val id: UUID,
    val meetingId: UUID,
    val bookId: UUID,
    val userId: UUID,
    val changeId: UUID?,
    val issuedForRevision: Int,
    val issuedAt: Instant,
)

/** A change to insert: from book [fromBookId] (null: none) to [toBookId], its summary JSON and its changed lines' count. */
data class NewChange(
    val id: UUID,
    val meetingId: UUID,
    val fromBookId: UUID?,
    val toBookId: UUID,
    val summary: String,
    val itemsChanged: Int,
    val createdAt: Instant,
)

/**
 * The issuer's reads and writes of copies and changes (E02 design §3.1), inside a tenant transaction: set-based inserts,
 * and moves as guarded updates by state and version (AGENTS.md §4) that the `book_copy_guard` trigger holds to design
 * §1.3. Nothing is deleted.
 */
@Repository
class BookCopies(
    private val tenantDsl: TenantDsl,
) {
    /** [meetingId]'s copies, every state. */
    fun of(meetingId: UUID): List<CopyRow> =
        tenantDsl
            .current()
            .select(
                BOOK_COPY.ID,
                BOOK_COPY.BOOK_ID,
                BOOK_COPY.USER_ID,
                BOOK_COPY.CHANGE_ID,
                BOOK_COPY.STATE,
                BOOK_COPY.MADE_AT,
                BOOK_COPY.VERSION,
            ).from(BOOK_COPY)
            .where(BOOK_COPY.MEETING_ID.eq(meetingId))
            .orderBy(BOOK_COPY.ISSUED_AT, BOOK_COPY.ID)
            .fetch {
                CopyRow(
                    id = it.value1()!!,
                    bookId = it.value2()!!,
                    userId = it.value3()!!,
                    changeId = it.value4(),
                    state = CopyState.valueOf(it.value5()!!),
                    madeAt = it.value6()?.toInstant(),
                    version = it.value7()!!,
                )
            }

    /** Inserts [copies] as PENDING in one statement, leaving out any a reader already has; how many were inserted. */
    fun insert(copies: List<NewCopy>): Int {
        if (copies.isEmpty()) return 0
        val tenant = tenantDsl.tenant().value
        val insert =
            tenantDsl
                .current()
                .insertInto(
                    BOOK_COPY,
                    BOOK_COPY.ID,
                    BOOK_COPY.TENANT_ID,
                    BOOK_COPY.MEETING_ID,
                    BOOK_COPY.BOOK_ID,
                    BOOK_COPY.USER_ID,
                    BOOK_COPY.CHANGE_ID,
                    BOOK_COPY.ISSUED_FOR_REVISION,
                    BOOK_COPY.STATE,
                    BOOK_COPY.ISSUED_AT,
                )
        return copies
            .fold(insert) { values, copy ->
                values.values(
                    copy.id,
                    tenant,
                    copy.meetingId,
                    copy.bookId,
                    copy.userId,
                    copy.changeId,
                    copy.issuedForRevision,
                    CopyState.PENDING.name,
                    copy.issuedAt.atOffset(ZoneOffset.UTC),
                )
            }.onConflictDoNothing()
            .execute()
    }

    /**
     * A SKIPPED copy wanted again: PENDING, with the change and revision of this issue, issued at [now], its attempts back
     * to 0. False on a stale [version] or another state.
     */
    fun revive(
        id: UUID,
        version: Long,
        changeId: UUID?,
        revision: Int,
        now: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_COPY)
            .set(BOOK_COPY.STATE, CopyState.PENDING.name)
            .set(BOOK_COPY.CHANGE_ID, changeId)
            .set(BOOK_COPY.ISSUED_FOR_REVISION, revision)
            .set(BOOK_COPY.ISSUED_AT, now.atOffset(ZoneOffset.UTC))
            .set(BOOK_COPY.ATTEMPTS, 0)
            .setNull(BOOK_COPY.STARTED_AT)
            .set(BOOK_COPY.VERSION, version + 1)
            .where(BOOK_COPY.ID.eq(id), BOOK_COPY.STATE.eq(CopyState.SKIPPED.name), BOOK_COPY.VERSION.eq(version))
            .execute() == 1

    /** A copy nobody wants now: PENDING or FAILED becomes SKIPPED. False on a stale [version] or another state. */
    fun skip(
        id: UUID,
        version: Long,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_COPY)
            .set(BOOK_COPY.STATE, CopyState.SKIPPED.name)
            .setNull(BOOK_COPY.ERROR)
            .set(BOOK_COPY.VERSION, version + 1)
            .where(BOOK_COPY.ID.eq(id), BOOK_COPY.STATE.`in`(SKIPPABLE.map { it.name }), BOOK_COPY.VERSION.eq(version))
            .execute() == 1

    /** The change of [meetingId] from [fromBookId] to [toBookId], if it was computed before. */
    fun change(
        meetingId: UUID,
        fromBookId: UUID?,
        toBookId: UUID,
    ): UUID? =
        tenantDsl
            .current()
            .select(BOOK_CHANGE.ID)
            .from(BOOK_CHANGE)
            .where(
                BOOK_CHANGE.MEETING_ID.eq(meetingId),
                BOOK_CHANGE.FROM_BOOK_ID.isNotDistinctFrom(fromBookId),
                BOOK_CHANGE.TO_BOOK_ID.eq(toBookId),
            ).fetchOne { it.value1() }

    /** Inserts [change]; its id, or the id of the same pair's change when one is there already. */
    fun insert(change: NewChange): UUID {
        tenantDsl
            .current()
            .insertInto(BOOK_CHANGE)
            .set(BOOK_CHANGE.ID, change.id)
            .set(BOOK_CHANGE.TENANT_ID, tenantDsl.tenant().value)
            .set(BOOK_CHANGE.MEETING_ID, change.meetingId)
            .set(BOOK_CHANGE.FROM_BOOK_ID, change.fromBookId)
            .set(BOOK_CHANGE.TO_BOOK_ID, change.toBookId)
            .set(BOOK_CHANGE.SUMMARY, JSONB.valueOf(change.summary))
            .set(BOOK_CHANGE.ITEMS_CHANGED, change.itemsChanged)
            .set(BOOK_CHANGE.CREATED_AT, change.createdAt.atOffset(ZoneOffset.UTC))
            .onConflictDoNothing()
            .execute()
        return checkNotNull(change(change.meetingId, change.fromBookId, change.toBookId))
    }

    /** Bumps [meetingId]'s copy sequence (its planning row is locked by the caller); the sequence after it. */
    fun bump(meetingId: UUID): Int =
        checkNotNull(
            tenantDsl
                .current()
                .update(BOOK_MEETING)
                .set(BOOK_MEETING.COPY_SEQ, BOOK_MEETING.COPY_SEQ.plus(1))
                .where(BOOK_MEETING.MEETING_ID.eq(meetingId))
                .returning(BOOK_MEETING.COPY_SEQ)
                .fetchOne(),
        ).copySeq!!

    /** The meetings of [meetingIds] with a READY book: the start-up backfill issues their copies. */
    fun withReadyBooks(meetingIds: Collection<UUID>): Set<UUID> =
        if (meetingIds.isEmpty()) {
            emptySet()
        } else {
            tenantDsl
                .current()
                .selectDistinct(BOOK.MEETING_ID)
                .from(BOOK)
                .where(BOOK.MEETING_ID.`in`(meetingIds), BOOK.STATE.eq(BookState.READY.name))
                .fetchSet { it.value1()!! }
        }

    /**
     * The meetings with copies waiting for a run, with their copy sequence: the backfill's and the sweep's kick. PENDING
     * copies, and MAKING ones whose meeting's copy lease is free or expired (PR #409 review B-S2).
     */
    fun waitingMeetings(now: Instant): Map<UUID, Int> =
        tenantDsl
            .current()
            .selectDistinct(BOOK_MEETING.MEETING_ID, BOOK_MEETING.COPY_SEQ)
            .from(BOOK_MEETING)
            .join(BOOK_COPY)
            .on(BOOK_COPY.TENANT_ID.eq(BOOK_MEETING.TENANT_ID), BOOK_COPY.MEETING_ID.eq(BOOK_MEETING.MEETING_ID))
            .where(
                BOOK_COPY.STATE
                    .eq(CopyState.PENDING.name)
                    .or(
                        BOOK_COPY.STATE
                            .eq(CopyState.MAKING.name)
                            .and(
                                BOOK_MEETING.COPY_LEASE_UNTIL.isNull
                                    .or(BOOK_MEETING.COPY_LEASE_UNTIL.lt(now.atOffset(ZoneOffset.UTC))),
                            ),
                    ),
            ).fetchMap({ it.value1()!! }, { it.value2()!! })

    companion object {
        /** The states a copy leaves for SKIPPED when nobody wants it (design §1.3). */
        val SKIPPABLE = setOf(CopyState.PENDING, CopyState.FAILED)
    }
}
