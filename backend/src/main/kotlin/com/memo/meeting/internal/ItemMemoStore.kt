package com.memo.meeting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MeetingItemMemoRecord
import com.memo.jooq.tables.references.MEETING_ITEM
import com.memo.jooq.tables.references.MEETING_ITEM_MEMO
import com.memo.jooq.tables.references.MEETING_ITEM_MEMO_PERSON
import org.jooq.Condition
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** What the agenda follows of the memo on an item (ADR-0086, V16). */
data class ItemMemoRow(
    val itemId: UUID,
    val meetingId: UUID,
    val memoId: UUID,
    /** The memo's files the item knows, each with its version as last submitted; one that is no paper was left out. */
    val files: Map<UUID, UUID>,
    /** The memo's subject when it was added: the title the item has until the organiser gives it another. */
    val subject: String,
    /** The memo changed after the agenda went out: when, by whom, and the revision that carries it. */
    val changedAt: Instant? = null,
    val changedBy: UUID? = null,
    val changedRevision: Int? = null,
    /** When the organiser told the people about that change. */
    val toldAt: Instant? = null,
    val withdrawnAt: Instant? = null,
    val withdrawnBy: UUID? = null,
    val remindedAt: Instant? = null,
)

/** Whether a person who could not read an item's memo may read its papers at the meeting. */
enum class MemoConsent { ASKED, ALLOWED, REFUSED }

/** The answer for one person on one item; nobody has decided while it is [MemoConsent.ASKED]. */
data class ItemMemoPerson(
    val itemId: UUID,
    val userId: UUID,
    val state: MemoConsent,
    val askedBy: UUID?,
)

/** The memos on agendas without a committee and whom they are open to, inside a tenant transaction. */
@Repository
@Suppress("TooManyFunctions") // The two tables are one record: an item's memo and who may read it.
class ItemMemoStore(
    private val tenantDsl: TenantDsl,
    private val agendas: AgendaStore,
) {
    /** The memos on the live items of each of [meetingIds], by item. */
    fun ofMeetings(meetingIds: Collection<UUID>): Map<UUID, ItemMemoRow> = live(M.MEETING_ID.`in`(meetingIds))

    /** What each of [itemIds] followed of its memo, also of one that has left it since. */
    fun ofItems(itemIds: Collection<UUID>): Map<UUID, ItemMemoRow> =
        if (itemIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .selectFrom(M)
                .where(M.ITEM_ID.`in`(itemIds))
                .fetch { row(it) }
                .associateBy { it.itemId }
        }

    /** The live items [memoId] is on, by item. */
    fun ofMemo(memoId: UUID): Map<UUID, ItemMemoRow> = live(M.MEMO_ID.eq(memoId))

    /** An item whose memo it no longer carries ("Keep as a plain item") is not among them. */
    private fun live(condition: Condition): Map<UUID, ItemMemoRow> =
        tenantDsl
            .current()
            .select(M.asterisk())
            .from(M)
            .join(MEETING_ITEM)
            .on(MEETING_ITEM.TENANT_ID.eq(M.TENANT_ID), MEETING_ITEM.ID.eq(M.ITEM_ID))
            .where(condition, MEETING_ITEM.REMOVED_AT.isNull, MEETING_ITEM.MEMO_ID.isNotNull)
            .orderBy(M.MEETING_ID, M.ITEM_ID)
            .fetchInto(M)
            .associate { it.itemId to row(it) }

    fun insert(row: ItemMemoRow) {
        val files = row.files.entries.toList()
        tenantDsl
            .current()
            .insertInto(M)
            .set(M.TENANT_ID, tenantDsl.tenant().value)
            .set(M.ITEM_ID, row.itemId)
            .set(M.MEETING_ID, row.meetingId)
            .set(M.MEMO_ID, row.memoId)
            .set(M.FILES, files.map { it.key as UUID? }.toTypedArray())
            .set(M.VERSIONS, files.map { it.value as UUID? }.toTypedArray())
            .set(M.SUBJECT, row.subject)
            .execute()
    }

    /**
     * The answers and the last reminder of the items [itemId]'s memo was on before at the same meeting come to it: taking an
     * item off and putting the memo back asks nobody again. An answer goes before a question.
     */
    fun inherit(itemId: UUID) {
        val dsl = tenantDsl.current()
        val row = checkNotNull(ofItems(listOf(itemId))[itemId])
        val earlier =
            DSL
                .select(M.ITEM_ID)
                .from(M)
                .where(M.MEETING_ID.eq(row.meetingId), M.MEMO_ID.eq(row.memoId), M.ITEM_ID.ne(itemId))
        dsl
            .insertInto(P, P.TENANT_ID, P.ITEM_ID, P.USER_ID, P.STATE, P.ASKED_BY, P.ASKED_AT, P.DECIDED_BY, P.DECIDED_AT)
            .select(
                DSL
                    .select(P.TENANT_ID, DSL.inline(itemId), P.USER_ID, P.STATE, P.ASKED_BY, P.ASKED_AT, P.DECIDED_BY, P.DECIDED_AT)
                    .distinctOn(P.USER_ID)
                    .from(P)
                    .where(P.ITEM_ID.`in`(earlier))
                    .orderBy(P.USER_ID, P.DECIDED_AT.asc().nullsLast()),
            ).execute()
        dsl
            .update(M)
            .set(
                M.REMINDED_AT,
                DSL.select(DSL.max(OLD.REMINDED_AT)).from(OLD).where(OLD.MEETING_ID.eq(row.meetingId), OLD.MEMO_ID.eq(row.memoId)),
            ).where(M.ITEM_ID.eq(itemId))
            .execute()
    }

    fun update(row: ItemMemoRow) {
        val files = row.files.entries.toList()
        tenantDsl
            .current()
            .update(M)
            .set(M.FILES, files.map { it.key as UUID? }.toTypedArray())
            .set(M.VERSIONS, files.map { it.value as UUID? }.toTypedArray())
            .set(M.CHANGED_AT, row.changedAt?.utc())
            .set(M.CHANGED_BY, row.changedBy)
            .set(M.CHANGED_REVISION, row.changedRevision)
            .set(M.TOLD_AT, row.toldAt?.utc())
            .set(M.WITHDRAWN_AT, row.withdrawnAt?.utc())
            .set(M.WITHDRAWN_BY, row.withdrawnBy)
            .set(M.REMINDED_AT, row.remindedAt?.utc())
            .where(M.ITEM_ID.eq(row.itemId))
            .execute()
    }

    /** The people asked for on each of [itemIds], answered or not. */
    fun people(itemIds: Collection<UUID>): Map<UUID, List<ItemMemoPerson>> =
        if (itemIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .selectFrom(P)
                .where(P.ITEM_ID.`in`(itemIds))
                .orderBy(P.ITEM_ID, P.ASKED_AT, P.USER_ID)
                .fetch { ItemMemoPerson(it.itemId, it.userId, MemoConsent.valueOf(it.state), it.askedBy) }
                .groupBy { it.itemId }
        }

    /** Adds [users] to [itemId]: asked for by [by], or let in by them at once. Someone already there keeps their row. */
    fun ask(
        itemId: UUID,
        users: Collection<UUID>,
        by: UUID?,
        allowed: Boolean,
    ) {
        val now = agendas.now()
        users.sorted().forEach { user ->
            tenantDsl
                .current()
                .insertInto(P)
                .set(P.TENANT_ID, tenantDsl.tenant().value)
                .set(P.ITEM_ID, itemId)
                .set(P.USER_ID, user)
                .set(P.STATE, (if (allowed) MemoConsent.ALLOWED else MemoConsent.ASKED).name)
                .set(P.ASKED_BY, by)
                .set(P.ASKED_AT, now)
                .set(P.DECIDED_BY, by.takeIf { allowed })
                .set(P.DECIDED_AT, now.takeIf { allowed })
                .onConflictDoNothing()
                .execute()
        }
    }

    /** Records [answer] by [by] for those of [users] still asked for on [itemId]; whom it reached (the first answer counts). */
    fun answer(
        itemId: UUID,
        users: Collection<UUID>,
        by: UUID,
        answer: MemoConsent,
    ): Set<UUID> =
        tenantDsl
            .current()
            .update(P)
            .set(P.STATE, answer.name)
            .set(P.DECIDED_BY, by)
            .set(P.DECIDED_AT, agendas.now())
            .where(P.ITEM_ID.eq(itemId), P.USER_ID.`in`(users), P.STATE.eq(MemoConsent.ASKED.name))
            .returning(P.USER_ID)
            .fetchSet(P.USER_ID)
            .filterNotNull()
            .toSet()

    fun now(): Instant = agendas.now().toInstant()

    private fun row(r: MeetingItemMemoRecord) =
        ItemMemoRow(
            itemId = r.itemId,
            meetingId = r.meetingId,
            memoId = r.memoId,
            files =
                r.files
                    .filterNotNull()
                    .zip(r.versions.filterNotNull())
                    .toMap(),
            subject = r.subject,
            changedAt = r.changedAt?.toInstant(),
            changedBy = r.changedBy,
            changedRevision = r.changedRevision,
            toldAt = r.toldAt?.toInstant(),
            withdrawnAt = r.withdrawnAt?.toInstant(),
            withdrawnBy = r.withdrawnBy,
            remindedAt = r.remindedAt?.toInstant(),
        )

    private fun Instant.utc(): OffsetDateTime = atOffset(ZoneOffset.UTC)

    private companion object {
        val M = MEETING_ITEM_MEMO
        val P = MEETING_ITEM_MEMO_PERSON
        val OLD = MEETING_ITEM_MEMO.`as`("earlier")
    }
}
