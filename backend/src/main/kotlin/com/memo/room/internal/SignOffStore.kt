package com.memo.room.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.RoomSignoffRecord
import com.memo.jooq.tables.references.ROOM_SIGNOFF
import com.memo.room.SignOffChoice
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** A sign-off as stored (design §1.1): insert-only; the latest per (room, matter, invitee) stands. */
data class SignOffRow(
    val id: UUID,
    val meetingId: UUID,
    val itemId: UUID,
    val userId: UUID,
    val revision: Int,
    val choice: SignOffChoice,
    /** Business content: never audited, logged or notified. */
    val comment: String?,
    val supersedesId: UUID?,
    val stepUpAt: Instant?,
    val idempotencyKey: String?,
    val createdAt: Instant,
)

/** Review rooms' sign-offs (Phase 5 E09), inside a tenant transaction. Nothing is updated or deleted. */
@Repository
class SignOffStore(
    private val tenantDsl: TenantDsl,
) {
    /** Every sign-off of [meetingId], oldest first (the tracker's history; the latest per matter and invitee stands). */
    fun ofRoom(meetingId: UUID): List<SignOffRow> =
        tenantDsl
            .current()
            .selectFrom(ROOM_SIGNOFF)
            .where(ROOM_SIGNOFF.MEETING_ID.eq(meetingId))
            .orderBy(ROOM_SIGNOFF.CREATED_AT, ROOM_SIGNOFF.ID)
            .fetch { it.row() }

    /**
     * The people with at least one sign-off on the matters of each room of [matters] (room to its matters), in one
     * statement for every room (a committee's list, review S6); a room with none is absent.
     */
    fun signers(matters: Map<UUID, Set<UUID>>): Map<UUID, Set<UUID>> {
        val items = matters.values.flatten().toSet()
        if (items.isEmpty()) return emptyMap()
        return tenantDsl
            .current()
            .selectDistinct(ROOM_SIGNOFF.MEETING_ID, ROOM_SIGNOFF.ITEM_ID, ROOM_SIGNOFF.USER_ID)
            .from(ROOM_SIGNOFF)
            .where(ROOM_SIGNOFF.MEETING_ID.`in`(matters.keys), ROOM_SIGNOFF.ITEM_ID.`in`(items))
            .fetch()
            .filter { matters[it.value1()].orEmpty().contains(it.value2()) }
            .groupBy({ checkNotNull(it.value1()) }, { checkNotNull(it.value3()) })
            .mapValues { it.value.toSet() }
    }

    /** [userId]'s sign-offs on the rooms [meetingIds], oldest first. */
    fun ofUser(
        userId: UUID,
        meetingIds: Collection<UUID>,
    ): List<SignOffRow> =
        if (meetingIds.isEmpty()) {
            emptyList()
        } else {
            tenantDsl
                .current()
                .selectFrom(ROOM_SIGNOFF)
                .where(ROOM_SIGNOFF.USER_ID.eq(userId), ROOM_SIGNOFF.MEETING_ID.`in`(meetingIds))
                .orderBy(ROOM_SIGNOFF.CREATED_AT, ROOM_SIGNOFF.ID)
                .fetch { it.row() }
        }

    /** [userId]'s current sign-off on [itemId] of [meetingId]: the last of its chain. */
    fun latest(
        meetingId: UUID,
        itemId: UUID,
        userId: UUID,
    ): SignOffRow? =
        tenantDsl
            .current()
            .selectFrom(ROOM_SIGNOFF)
            .where(ROOM_SIGNOFF.MEETING_ID.eq(meetingId), ROOM_SIGNOFF.ITEM_ID.eq(itemId), ROOM_SIGNOFF.USER_ID.eq(userId))
            .fetch { it.row() }
            .let { latestOf(it).values.firstOrNull() }

    fun find(id: UUID): SignOffRow? =
        tenantDsl
            .current()
            .selectFrom(ROOM_SIGNOFF)
            .where(ROOM_SIGNOFF.ID.eq(id))
            .fetchOne { it.row() }

    /** Inserts [row]; a second sign-off superseding the same one (or a second first one) fails on the unique indexes. */
    fun insert(row: SignOffRow) {
        tenantDsl
            .current()
            .insertInto(ROOM_SIGNOFF)
            .set(ROOM_SIGNOFF.ID, row.id)
            .set(ROOM_SIGNOFF.TENANT_ID, tenantDsl.tenant().value)
            .set(ROOM_SIGNOFF.MEETING_ID, row.meetingId)
            .set(ROOM_SIGNOFF.ITEM_ID, row.itemId)
            .set(ROOM_SIGNOFF.USER_ID, row.userId)
            .set(ROOM_SIGNOFF.REVISION, row.revision)
            .set(ROOM_SIGNOFF.CHOICE, row.choice.name)
            .set(ROOM_SIGNOFF.COMMENT, row.comment)
            .set(ROOM_SIGNOFF.SUPERSEDES_ID, row.supersedesId)
            .set(ROOM_SIGNOFF.STEP_UP_AT, row.stepUpAt?.atOffset(ZoneOffset.UTC))
            .set(ROOM_SIGNOFF.IDEMPOTENCY_KEY, row.idempotencyKey)
            .set(ROOM_SIGNOFF.CREATED_AT, row.createdAt.atOffset(ZoneOffset.UTC))
            .execute()
    }

    private fun RoomSignoffRecord.row() =
        SignOffRow(
            id = id,
            meetingId = meetingId,
            itemId = itemId,
            userId = userId,
            revision = revision,
            choice = SignOffChoice.valueOf(choice),
            comment = comment,
            supersedesId = supersedesId,
            stepUpAt = stepUpAt?.toInstant(),
            idempotencyKey = idempotencyKey,
            createdAt = createdAt.toInstant(),
        )
}

/** The current sign-off per (matter, invitee) of [rows], in any order: the last of each chain. */
internal fun latestOf(rows: Collection<SignOffRow>): Map<Pair<UUID, UUID>, SignOffRow> =
    rows
        .groupBy { it.itemId to it.userId }
        .mapValues { (_, all) ->
            // The one no other supersedes (the chain is linear: the unique indexes allow one successor each).
            val superseded = all.mapNotNull { it.supersedesId }.toSet()
            all.filter { it.id !in superseded }.maxWith(compareBy<SignOffRow>({ it.createdAt }, { it.id }))
        }
