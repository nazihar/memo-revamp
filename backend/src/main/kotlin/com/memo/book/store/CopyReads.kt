package com.memo.book.store

import com.memo.book.compile.BookEntryKind
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_CHANGE
import com.memo.jooq.tables.references.BOOK_COPY
import com.memo.jooq.tables.references.BOOK_ENTRY
import org.jooq.Condition
import org.jooq.Record
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** A copy as the officers' API reads it (E02 design §4): whose, of which book, where it stands and, once READY, its file. */
data class CopyViewRow(
    val id: UUID,
    val meetingId: UUID,
    val bookId: UUID,
    val userId: UUID,
    val changeId: UUID?,
    val state: CopyState,
    val issuedForRevision: Int,
    val issuedAt: Instant,
    val madeAt: Instant?,
    val notifiedAt: Instant?,
    val code: String?,
    val fileVersionId: UUID?,
    val builtForRevision: Int,
    val version: Long,
)

/** A stored change: its two books and its summary JSON (`BookChange.json`). */
data class ChangeRow(
    val id: UUID,
    val fromBookId: UUID?,
    val toBookId: UUID,
    val summary: String,
)

/**
 * The officers' and the notice's reads of copies and changes (E02 design §4, §4.3), inside a tenant transaction: ids,
 * states, codes and counts, and one claim, the notice's (`notified_at`, once, which the `book_copy_guard` trigger allows
 * on a READY copy).
 */
@Repository
class CopyReads(
    private val tenantDsl: TenantDsl,
) {
    /** [meetingId]'s copies, every state, oldest issue first. */
    fun of(meetingId: UUID): List<CopyViewRow> = select(BOOK_COPY.MEETING_ID.eq(meetingId))

    /** [userId]'s copies of [meetingId], every state, oldest issue first (the members' book, E03 design §3). */
    fun of(
        meetingId: UUID,
        userId: UUID,
    ): List<CopyViewRow> = select(BOOK_COPY.MEETING_ID.eq(meetingId).and(BOOK_COPY.USER_ID.eq(userId)))

    /** Copy [copyId] of [meetingId], or null when the meeting has no such copy. */
    fun one(
        meetingId: UUID,
        copyId: UUID,
    ): CopyViewRow? = select(BOOK_COPY.MEETING_ID.eq(meetingId).and(BOOK_COPY.ID.eq(copyId))).singleOrNull()

    /** Copy [copyId], or null. */
    fun one(copyId: UUID): CopyViewRow? = select(BOOK_COPY.ID.eq(copyId)).singleOrNull()

    /** The changes of [changeIds], by id, in one statement. */
    fun changes(changeIds: Collection<UUID>): Map<UUID, ChangeRow> =
        if (changeIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(BOOK_CHANGE.ID, BOOK_CHANGE.FROM_BOOK_ID, BOOK_CHANGE.TO_BOOK_ID, BOOK_CHANGE.SUMMARY)
                .from(BOOK_CHANGE)
                .where(BOOK_CHANGE.ID.`in`(changeIds))
                .fetch()
                .associate { it.value1()!! to ChangeRow(it.value1()!!, it.value2(), it.value3()!!, it.value4()!!.data()) }
        }

    /** The papers each of [bookIds] shows as "could not be included", by book, in one statement. */
    fun unavailable(bookIds: Collection<UUID>): Map<UUID, List<UUID>> =
        if (bookIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(BOOK_ENTRY.BOOK_ID, BOOK_ENTRY.PAPER_ID)
                .from(BOOK_ENTRY)
                .where(BOOK_ENTRY.BOOK_ID.`in`(bookIds), BOOK_ENTRY.KIND.eq(BookEntryKind.UNAVAILABLE.name), BOOK_ENTRY.PAPER_ID.isNotNull)
                .orderBy(BOOK_ENTRY.BOOK_ID, BOOK_ENTRY.POSITION)
                .fetch()
                .groupBy({ it.value1()!! }, { it.value2()!! })
        }

    /**
     * The notice's claim (design §4.3): READY copy [copyId] notified at [now], once. False when it was claimed before, or
     * is not READY.
     */
    fun claimNotice(
        copyId: UUID,
        now: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_COPY)
            .set(BOOK_COPY.NOTIFIED_AT, now.atOffset(ZoneOffset.UTC))
            .set(BOOK_COPY.VERSION, BOOK_COPY.VERSION.plus(1))
            .where(BOOK_COPY.ID.eq(copyId), BOOK_COPY.STATE.eq(CopyState.READY.name), BOOK_COPY.NOTIFIED_AT.isNull)
            .execute() == 1

    private fun select(condition: Condition): List<CopyViewRow> =
        tenantDsl
            .current()
            .select(
                BOOK_COPY.ID,
                BOOK_COPY.MEETING_ID,
                BOOK_COPY.BOOK_ID,
                BOOK_COPY.USER_ID,
                BOOK_COPY.CHANGE_ID,
                BOOK_COPY.STATE,
                BOOK_COPY.ISSUED_FOR_REVISION,
                BOOK_COPY.ISSUED_AT,
                BOOK_COPY.MADE_AT,
                BOOK_COPY.NOTIFIED_AT,
                BOOK_COPY.CODE,
                BOOK_COPY.FILE_VERSION_ID,
                BOOK.BUILT_FOR_REVISION,
                BOOK_COPY.VERSION,
            ).from(BOOK_COPY)
            .join(BOOK)
            .on(BOOK.TENANT_ID.eq(BOOK_COPY.TENANT_ID), BOOK.ID.eq(BOOK_COPY.BOOK_ID))
            .where(condition)
            .orderBy(BOOK_COPY.ISSUED_AT, BOOK_COPY.ID)
            .fetch(::row)

    private fun row(record: Record): CopyViewRow =
        CopyViewRow(
            id = record[BOOK_COPY.ID]!!,
            meetingId = record[BOOK_COPY.MEETING_ID]!!,
            bookId = record[BOOK_COPY.BOOK_ID]!!,
            userId = record[BOOK_COPY.USER_ID]!!,
            changeId = record[BOOK_COPY.CHANGE_ID],
            state = CopyState.valueOf(record[BOOK_COPY.STATE]!!),
            issuedForRevision = record[BOOK_COPY.ISSUED_FOR_REVISION]!!,
            issuedAt = record[BOOK_COPY.ISSUED_AT]!!.toInstant(),
            madeAt = record[BOOK_COPY.MADE_AT]?.toInstant(),
            notifiedAt = record[BOOK_COPY.NOTIFIED_AT]?.toInstant(),
            code = record[BOOK_COPY.CODE],
            fileVersionId = record[BOOK_COPY.FILE_VERSION_ID],
            builtForRevision = record[BOOK.BUILT_FOR_REVISION]!!,
            version = record[BOOK_COPY.VERSION]!!,
        )
}
