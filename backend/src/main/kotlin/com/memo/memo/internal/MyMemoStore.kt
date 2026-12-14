package com.memo.memo.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEMO_LAST_SEEN
import com.memo.jooq.tables.references.MEMO_NOTE_MENTION
import com.memo.jooq.tables.references.MEMO_TYPE
import com.memo.jooq.tables.references.MEMO_WATCH
import com.memo.memo.MemoOrigin
import com.memo.workflow.TaskRole
import com.memo.workflow.WorkflowInvolvement
import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/** A row of the Inbox's memo lists, before the workflow and the names are added. */
data class MyMemoRow(
    val id: UUID,
    val reference: String?,
    val subject: String,
    val typeId: UUID,
    val typeName: String,
    val status: MemoStatus,
    val round: Int,
    val updatedAt: Instant,
    val instanceId: UUID?,
    val initiatorId: UUID?,
    /** The list's order: when it last changed, or (ended memos) when it ended. */
    val at: Instant,
    val kind: ParticipantKind,
    val watch: WatchReason?,
    val mentioned: Boolean,
    val unread: Boolean,
)

/**
 * The Inbox's memo lists (2026-12-14): the memos the reader has an active participant row for (their part in it), cleared
 * for, native (imported memos are found by search), in the view's statuses, under the filters; keyset on the order and
 * the id, one query a page and one count. The participant row is the read rule's way in, so every row is readable.
 * Inside a tenant transaction.
 */
@Repository
class MyMemoStore(
    private val tenantDsl: TenantDsl,
    private val readable: MemoReadable,
    private val involvement: WorkflowInvolvement,
) {
    fun page(
        user: UUID,
        clearanceRank: Int,
        query: CheckedMemoListQuery,
        now: Instant,
        limit: Int,
    ): List<MyMemoRow> {
        val order = orderOf(query.view)
        val kind = readable.kindField(user).`as`("kind")
        val mentioned = DSL.field(mentions(user)).`as`("mentioned")
        return tenantDsl
            .current()
            .select(
                MEMO.ID,
                MEMO.REFERENCE,
                MEMO.SUBJECT,
                MEMO_TYPE.ID,
                MEMO_TYPE.NAME,
                MEMO.STATUS,
                MEMO.CURRENT_ROUND,
                MEMO.UPDATED_AT,
                MEMO.WORKFLOW_INSTANCE_ID,
                MEMO.INITIATOR_ID,
                order,
                kind,
                MEMO_WATCH.REASON,
                mentioned,
                MEMO.NEWS_AT,
                MEMO_LAST_SEEN.SEEN_AT,
            ).from(MEMO)
            .join(MEMO_TYPE)
            .on(MEMO_TYPE.ID.eq(MEMO.MEMO_TYPE_ID))
            .leftJoin(MEMO_WATCH)
            .on(MEMO_WATCH.TENANT_ID.eq(MEMO.TENANT_ID), MEMO_WATCH.MEMO_ID.eq(MEMO.ID), MEMO_WATCH.USER_ID.eq(user))
            .leftJoin(MEMO_LAST_SEEN)
            .on(seenBy(user))
            .where(conditions(user, clearanceRank, query, now))
            .and(query.after?.let { (at, id) -> DSL.row(order, MEMO.ID).lt(at.atOffset(ZoneOffset.UTC), id) } ?: DSL.noCondition())
            .orderBy(order.desc(), MEMO.ID.desc())
            .limit(limit)
            .fetch {
                MyMemoRow(
                    id = checkNotNull(it.value1()),
                    reference = it.value2(),
                    subject = checkNotNull(it.value3()),
                    typeId = checkNotNull(it.value4()),
                    typeName = checkNotNull(it.value5()),
                    status = MemoStatus.valueOf(checkNotNull(it.value6())),
                    round = checkNotNull(it.value7()),
                    updatedAt = checkNotNull(it.value8()).toInstant(),
                    instanceId = it.value9(),
                    initiatorId = it.value10(),
                    at = checkNotNull(it.value11()).toInstant(),
                    kind = ParticipantKind.valueOf(checkNotNull(it.value12())),
                    watch = it.value13()?.let(WatchReason::valueOf),
                    mentioned = it.value14() == true,
                    unread = MemoNewsRule.unread(it.value15()?.toInstant(), it.value16()?.toInstant()),
                )
            }
    }

    /** How many memos [page]'s query matches in all, without a position. */
    fun count(
        user: UUID,
        clearanceRank: Int,
        query: CheckedMemoListQuery,
        now: Instant,
    ): Int =
        tenantDsl
            .current()
            .selectCount()
            .from(MEMO)
            .where(conditions(user, clearanceRank, query, now))
            .fetchSingle()
            .value1()

    private fun conditions(
        user: UUID,
        clearanceRank: Int,
        query: CheckedMemoListQuery,
        now: Instant,
    ): List<Condition> {
        val view = query.view
        return listOfNotNull(
            MEMO.CLASSIFICATION_RANK.le(clearanceRank),
            MEMO.ORIGIN.eq(MemoOrigin.NATIVE.name),
            MEMO.STATUS.`in`((query.statuses.ifEmpty { view.statuses }).map { it.name }),
            readable.involved(user, if (view.authorsOnly) AUTHORS else null),
            // jOOQ escapes `%`, `_` and its escape character in the value, so the words match as typed.
            query.q?.let { MEMO.SUBJECT.containsIgnoreCase(it).or(MEMO.REFERENCE.startsWithIgnoreCase(it)) },
            query.types.takeIf { it.isNotEmpty() }?.let { MEMO.MEMO_TYPE_ID.`in`(it) },
            query.parts.takeIf { it.isNotEmpty() }?.let { parts -> DSL.or(parts.map { part(it, user) }) },
            query.watching?.let { if (it) DSL.exists(watch(user)) else DSL.notExists(watch(user)) },
            query.endedWithinDays?.let { days ->
                orderOf(MyMemoView.ENDED).ge(OffsetDateTime.ofInstant(now, ZoneOffset.UTC).minusDays(days.toLong()))
            },
        )
    }

    private fun part(
        part: MemoPartFilter,
        user: UUID,
    ): Condition {
        fun tasked(vararg roles: TaskRole) = involvement.tasked(MemoWorkflowSubject.TYPE, user, roles.toSet(), MEMO.ID)

        fun kind(vararg kinds: ParticipantKind) = readable.involved(user, kinds.toList())
        return when (part) {
            MemoPartFilter.WROTE -> {
                kind(*AUTHORS.toTypedArray())
            }

            MemoPartFilter.STARTED -> {
                kind(ParticipantKind.INITIATOR)
            }

            MemoPartFilter.COAUTHORED -> {
                kind(ParticipantKind.COAUTHOR)
            }

            MemoPartFilter.DECIDED -> {
                kind(ParticipantKind.APPROVER).and(tasked(TaskRole.DECIDE))
            }

            MemoPartFilter.OPINION -> {
                kind(ParticipantKind.APPROVER)
                    .and(tasked(TaskRole.OPINION, TaskRole.CLARIFY))
                    .andNot(tasked(TaskRole.DECIDE))
            }

            MemoPartFilter.COPY -> {
                kind(*COPIES.toTypedArray())
            }

            MemoPartFilter.MENTIONED -> {
                mentions(user)
            }

            MemoPartFilter.COMMITTEE -> {
                kind(ParticipantKind.FORUM)
            }
        }
    }

    private fun watch(user: UUID) = DSL.selectOne().from(MEMO_WATCH).where(MEMO_WATCH.MEMO_ID.eq(MEMO.ID), MEMO_WATCH.USER_ID.eq(user))

    private fun mentions(user: UUID): Condition =
        DSL.exists(
            DSL
                .selectOne()
                .from(MEMO_NOTE_MENTION)
                .where(MEMO_NOTE_MENTION.MEMO_ID.eq(MEMO.ID), MEMO_NOTE_MENTION.USER_ID.eq(user)),
        )

    private companion object {
        val AUTHORS = listOf(ParticipantKind.INITIATOR, ParticipantKind.COAUTHOR)
        val COPIES = listOf(ParticipantKind.COPY, ParticipantKind.SHARED, ParticipantKind.NOTIFIED)

        /**
         * The list's order: when the memo last changed; for ended memos when it ended (closed, else approved, else its last
         * change: a rejection, a withdrawal or a cancellation changes it last).
         */
        fun orderOf(view: MyMemoView): Field<OffsetDateTime?> =
            if (view == MyMemoView.ENDED) {
                DSL.coalesce(
                    MEMO.CLOSED_AT,
                    DSL.`when`(MEMO.STATUS.eq(MemoStatus.APPROVED.name), MEMO.APPROVED_AT),
                    MEMO.UPDATED_AT,
                )
            } else {
                MEMO.UPDATED_AT
            }
    }
}
