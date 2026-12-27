package com.memo.meeting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MeetingAgreedRecord
import com.memo.jooq.tables.references.MEETING_AGREED
import org.springframework.stereotype.Repository
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** One wording of what was agreed on an item (ADR-0085); [correctsId]: the wording it replaced after it was shared. */
data class AgreedRow(
    val id: UUID,
    val meetingId: UUID,
    val itemId: UUID,
    val correctsId: UUID?,
    /** Null: nothing was agreed. */
    val text: String?,
    val showOnMemo: Boolean,
    val authorId: UUID,
    val writtenAt: Instant,
    val version: Long,
)

/** What was agreed, per item (`meeting_agreed`): each item's wordings in a line, the last one the current. */
@Repository
class AgreedStore(
    private val tenantDsl: TenantDsl,
    private val clock: Clock,
) {
    /** Every wording of [meetingId]'s items, each item's from the first to the current. */
    fun ofMeeting(meetingId: UUID): Map<UUID, List<AgreedRow>> =
        tenantDsl
            .current()
            .selectFrom(MEETING_AGREED)
            .where(MEETING_AGREED.MEETING_ID.eq(meetingId))
            .fetch { it.row() }
            .groupBy { it.itemId }
            .mapValues { inOrder(it.value) }

    /** The current wording of each of [itemIds] that has one. */
    fun current(itemIds: Collection<UUID>): Map<UUID, AgreedRow> =
        if (itemIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .selectFrom(MEETING_AGREED)
                .where(MEETING_AGREED.ITEM_ID.`in`(itemIds))
                .fetch { it.row() }
                .groupBy { it.itemId }
                .mapValues { inOrder(it.value).last() }
        }

    /** Adds [row]; false when another wording took its place in the line meanwhile. */
    fun insert(row: AgreedRow): Boolean =
        tenantDsl
            .current()
            .insertInto(MEETING_AGREED)
            .set(MEETING_AGREED.ID, row.id)
            .set(MEETING_AGREED.TENANT_ID, tenantDsl.tenant().value)
            .set(MEETING_AGREED.MEETING_ID, row.meetingId)
            .set(MEETING_AGREED.ITEM_ID, row.itemId)
            .set(MEETING_AGREED.CORRECTS_ID, row.correctsId)
            .set(MEETING_AGREED.TEXT, row.text)
            .set(MEETING_AGREED.SHOW_ON_MEMO, row.showOnMemo)
            .set(MEETING_AGREED.AUTHOR_ID, row.authorId)
            .set(MEETING_AGREED.WRITTEN_AT, OffsetDateTime.ofInstant(row.writtenAt, ZoneOffset.UTC))
            .onConflictDoNothing()
            .execute() == 1

    /** Replaces the wording [row] in place (the database refuses it once it was shared, but for "show on the memo"). */
    fun update(row: AgreedRow): Boolean =
        tenantDsl
            .current()
            .update(MEETING_AGREED)
            .set(MEETING_AGREED.TEXT, row.text)
            .set(MEETING_AGREED.SHOW_ON_MEMO, row.showOnMemo)
            .set(MEETING_AGREED.AUTHOR_ID, row.authorId)
            .set(MEETING_AGREED.WRITTEN_AT, OffsetDateTime.ofInstant(row.writtenAt, ZoneOffset.UTC))
            .set(MEETING_AGREED.VERSION, MEETING_AGREED.VERSION.plus(1))
            .where(MEETING_AGREED.ID.eq(row.id), MEETING_AGREED.VERSION.eq(row.version))
            .execute() == 1

    fun now(): Instant = clock.instant()

    /** The line of corrections, from the first wording on: each has at most one correction. */
    private fun inOrder(rows: List<AgreedRow>): List<AgreedRow> {
        val next = rows.associateBy { it.correctsId }
        return generateSequence(next[null]) { next[it.id] }.toList()
    }

    private fun MeetingAgreedRecord.row() =
        AgreedRow(id, meetingId, itemId, correctsId, text, showOnMemo ?: false, authorId, writtenAt.toInstant(), version ?: 0)
}
