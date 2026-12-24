package com.memo.memo.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEMO_LAST_SEEN
import com.memo.jooq.tables.references.MEMO_TYPE
import com.memo.jooq.tables.references.MEMO_WATCH
import com.memo.memo.MemoOrigin
import com.memo.workflow.SubjectSummary
import org.jooq.Condition
import org.jooq.Record1
import org.jooq.Select
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/** A row of a box (drafts, sent, closed). */
data class MemoListItem(
    val id: UUID,
    /** Null until the memo is numbered (ADR-0044). */
    val reference: String?,
    val subject: String,
    val status: MemoStatus,
    val round: Int,
    val updatedAt: Instant,
    /** The memo's current workflow run; null for a draft. */
    val instanceId: UUID? = null,
)

/** A memo as a My tasks row shows it (redesign E04 design §9.2): its reference, subject, type, and whether the reader follows it. */
data class TaskMemoRow(
    /** Null until the memo is numbered (ADR-0044). */
    val reference: String?,
    val subject: String,
    val typeId: UUID,
    val typeName: String,
    val watching: Boolean,
    /** News since the reader last looked (ADR-0073, [MemoNewsRule.unread]). */
    val unread: Boolean = false,
)

/** List reads of memos (design E01 §10): one query per page, keyset on `(updated_at desc, id)`. Inside a tenant transaction. */
@Repository
class MemoListStore(
    private val tenantDsl: TenantDsl,
    private val readable: MemoReadable,
) {
    /**
     * The memos among [ids] that [user] may read at [clearanceRank], as My tasks rows show them, in one query (the type by
     * its key, the watch by `memo_watch`'s); the others are absent, so the caller shows them restricted.
     */
    fun taskRows(
        ids: Collection<UUID>,
        user: UUID,
        clearanceRank: Int,
    ): Map<UUID, TaskMemoRow> {
        if (ids.isEmpty()) return emptyMap()
        val watching =
            DSL.field(
                DSL.exists(
                    DSL
                        .selectOne()
                        .from(MEMO_WATCH)
                        .where(MEMO_WATCH.MEMO_ID.eq(MEMO.ID), MEMO_WATCH.USER_ID.eq(user)),
                ),
            )
        return tenantDsl
            .current()
            .select(MEMO.ID, MEMO.REFERENCE, MEMO.SUBJECT, MEMO_TYPE.ID, MEMO_TYPE.NAME, watching, MEMO.NEWS_AT, MEMO_LAST_SEEN.SEEN_AT)
            .from(MEMO)
            .join(MEMO_TYPE)
            .on(MEMO_TYPE.ID.eq(MEMO.MEMO_TYPE_ID))
            .leftJoin(MEMO_LAST_SEEN)
            .on(seenBy(user))
            .where(MEMO.ID.`in`(ids), readable.condition(user, clearanceRank))
            .fetch()
            .associate {
                checkNotNull(it.value1()) to
                    TaskMemoRow(
                        reference = it.value2(),
                        subject = checkNotNull(it.value3()),
                        typeId = checkNotNull(it.value4()),
                        typeName = checkNotNull(it.value5()),
                        watching = it.value6() == true,
                        unread = MemoNewsRule.unread(it.value7()?.toInstant(), it.value8()?.toInstant()),
                    )
            }
    }

    /** Each memo's reference, subject, classification and type name (the type for Open tasks, redesign E07 X2). */
    fun summaries(ids: Collection<UUID>): Map<UUID, SubjectSummary> {
        if (ids.isEmpty()) return emptyMap()
        return tenantDsl
            .current()
            .select(MEMO.ID, MEMO.REFERENCE, MEMO.SUBJECT, MEMO.CLASSIFICATION_RANK, MEMO_TYPE.NAME)
            .from(MEMO)
            .leftJoin(MEMO_TYPE)
            .on(MEMO_TYPE.ID.eq(MEMO.MEMO_TYPE_ID))
            .where(MEMO.ID.`in`(ids))
            .fetch()
            .associate { it.value1()!! to SubjectSummary(it.value2(), it.value3()!!, it.value4()!!, it.value5()) }
    }

    /**
     * The ids of the memos an administrator's search finds: [words] at the start of the reference or in the subject, of one
     * of the types [types] (any when empty); a subject and a type match only up to [clearanceRank].
     */
    fun found(
        words: String?,
        types: Collection<UUID>,
        clearanceRank: Int,
    ): Select<Record1<UUID?>> {
        val shown = MEMO.CLASSIFICATION_RANK.le(clearanceRank)
        // jOOQ escapes `%`, `_` and its escape character in the value, so the words match as typed.
        val conditions =
            listOfNotNull(
                words?.let { MEMO.REFERENCE.startsWithIgnoreCase(it).or(shown.and(MEMO.SUBJECT.containsIgnoreCase(it))) },
                types.takeIf { it.isNotEmpty() }?.let { shown.and(MEMO.MEMO_TYPE_ID.`in`(it)) },
            )
        return DSL.select(MEMO.ID).from(MEMO).where(conditions)
    }

    /** Every memo type by name, the inactive ones too (their memos may still be on their way). */
    fun types(): Map<UUID, String> =
        tenantDsl
            .current()
            .select(MEMO_TYPE.ID, MEMO_TYPE.NAME)
            .from(MEMO_TYPE)
            .fetch()
            .associate { it.value1()!! to it.value2()!! }

    /** Which of [ids] [user] takes part in and is cleared for ([clearanceRank]). */
    fun visibleAmong(
        ids: Collection<UUID>,
        user: UUID,
        clearanceRank: Int,
    ): Set<UUID> {
        if (ids.isEmpty()) return emptySet()
        return tenantDsl
            .current()
            .select(MEMO.ID)
            .from(MEMO)
            .where(MEMO.ID.`in`(ids), readable.condition(user, clearanceRank))
            .fetchSet(MEMO.ID)
            .filterNotNull()
            .toSet()
    }

    fun anyOf(initiator: UUID): Boolean = tenantDsl.current().fetchExists(MEMO, MEMO.INITIATOR_ID.eq(initiator))

    /** For seeders: every memo [initiator] started. */
    fun startedBy(initiator: UUID): List<UUID> =
        tenantDsl
            .current()
            .select(MEMO.ID)
            .from(MEMO)
            .where(MEMO.INITIATOR_ID.eq(initiator))
            .fetch(MEMO.ID)
            .filterNotNull()

    /** For seeders: [initiator]'s first memo with exactly [subject]. */
    fun bySubject(
        initiator: UUID,
        subject: String,
    ): UUID? =
        tenantDsl
            .current()
            .select(MEMO.ID)
            .from(MEMO)
            .where(MEMO.INITIATOR_ID.eq(initiator), MEMO.SUBJECT.eq(subject))
            .orderBy(MEMO.CREATED_AT)
            .limit(1)
            .fetchOne(MEMO.ID)

    /** [initiator]'s memos in [statuses], most recently changed first, after the keyset position [after]. */
    fun box(
        initiator: UUID,
        statuses: Set<MemoStatus>,
        after: Pair<Instant, UUID>?,
        limit: Int,
    ): List<MemoListItem> =
        tenantDsl
            .current()
            .select(MEMO.ID, MEMO.REFERENCE, MEMO.SUBJECT, MEMO.STATUS, MEMO.CURRENT_ROUND, MEMO.UPDATED_AT, MEMO.WORKFLOW_INSTANCE_ID)
            .from(MEMO)
            .where(
                listOfNotNull(
                    MEMO.INITIATOR_ID.eq(initiator),
                    // Imported memos are found by search, not in the initiator's boxes (design E06 §11).
                    MEMO.ORIGIN.eq(MemoOrigin.NATIVE.name),
                    MEMO.STATUS.`in`(statuses.map { it.name }),
                    after?.let { (at, id) -> DSL.row(MEMO.UPDATED_AT, MEMO.ID).lt(at.atOffset(ZoneOffset.UTC), id) },
                ),
            ).orderBy(MEMO.UPDATED_AT.desc(), MEMO.ID.desc())
            .limit(limit)
            .fetch {
                MemoListItem(
                    it.value1()!!,
                    it.value2(),
                    it.value3()!!,
                    MemoStatus.valueOf(it.value4()!!),
                    it.value5()!!,
                    it.value6()!!.toInstant(),
                    it.value7(),
                )
            }

    /**
     * How many of [initiator]'s memos are in each of [statuses], as the boxes list them (native memos only): Home's "in
     * review" and "returned" (redesign E04 design §9.3). One statement over `memo_tenant_initiator_box_idx`; a status
     * without memos is absent.
     */
    fun countsOf(
        initiator: UUID,
        statuses: Set<MemoStatus>,
    ): Map<MemoStatus, Int> =
        tenantDsl
            .current()
            .select(MEMO.STATUS, DSL.count())
            .from(MEMO)
            .where(
                MEMO.INITIATOR_ID.eq(initiator),
                MEMO.ORIGIN.eq(MemoOrigin.NATIVE.name),
                MEMO.STATUS.`in`(statuses.map { it.name }),
            ).groupBy(MEMO.STATUS)
            .fetch { MemoStatus.valueOf(checkNotNull(it.value1())) to it.value2() }
            .toMap()
}

/**
 * The ON clause of a LEFT JOIN of [user]'s `memo_last_seen` row on `memo`, on its primary key (ADR-0073): no row means
 * the person never looked, which [MemoNewsRule.unread] reads as unread once the memo has news.
 */
internal fun seenBy(user: UUID): Condition =
    MEMO_LAST_SEEN.TENANT_ID
        .eq(MEMO.TENANT_ID)
        .and(MEMO_LAST_SEEN.USER_ID.eq(user))
        .and(MEMO_LAST_SEEN.MEMO_ID.eq(MEMO.ID))
