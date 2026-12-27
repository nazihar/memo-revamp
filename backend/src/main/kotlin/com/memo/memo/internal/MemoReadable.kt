package com.memo.memo.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEMO_PARTICIPANT
import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * Who may read a memo (ADR-0050, design E03 §5), as one SQL condition over `memo` for every get, list, inbox, link and
 * register query: the memo's classification at most the reader's clearance, and either an active participant row
 * (not revoked, a share not past its expiry) or a `memo.read.unit` grant whose scope covers the unit the memo comes
 * from. A way in never lifts classification. Unit scopes come from the actor's grants, so [user] is the actor.
 */
@Component
class MemoReadable(
    private val policy: Policy,
    private val clock: Clock,
    private val tenantDsl: TenantDsl,
) {
    /** Rows of `memo` that [user], the actor, may read at [clearanceRank]. */
    fun condition(
        user: UUID,
        clearanceRank: Int = policy.clearanceRank(),
    ): Condition = MEMO.CLASSIFICATION_RANK.le(clearanceRank).and(DSL.exists(participant(MEMO.ID, user)).or(units()))

    /** Whether [user] has an active participant row for the memo in [memoId]: the part of the rule that is not units. */
    fun participant(
        memoId: Field<UUID?>,
        user: UUID,
    ) = DSL
        .selectOne()
        .from(MEMO_PARTICIPANT)
        .where(MEMO_PARTICIPANT.MEMO_ID.eq(memoId), MEMO_PARTICIPANT.USER_ID.eq(user), active())

    /**
     * Memos in which [user] has an active participant row, of one of [kinds] when given (the Inbox's memo lists, which are
     * by part, 2026-12-14): a way in itself, without the unit grants and without classification.
     */
    fun involved(
        user: UUID,
        kinds: Collection<ParticipantKind>? = null,
    ): Condition =
        DSL.exists(
            participant(MEMO.ID, user).and(kinds?.let { k -> MEMO_PARTICIPANT.KIND.`in`(k.map { it.name }) } ?: DSL.noCondition()),
        )

    /** The kind of [user]'s active participant row of the memo, as a column of a query over `memo`. */
    fun kindField(user: UUID): Field<String?> =
        DSL.field(
            DSL
                .select(MEMO_PARTICIPANT.KIND)
                .from(MEMO_PARTICIPANT)
                .where(MEMO_PARTICIPANT.MEMO_ID.eq(MEMO.ID), MEMO_PARTICIPANT.USER_ID.eq(user), active()),
        )

    /** An active participant row: not revoked, and not a lapsed share. */
    fun active(): Condition =
        MEMO_PARTICIPANT.REVOKED_AT.isNull.and(MEMO_PARTICIPANT.EXPIRES_AT.isNull.or(MEMO_PARTICIPANT.EXPIRES_AT.gt(now())))

    /** The kind of [user]'s active participant row of [memoId]; null when they read it through a unit grant, or not at all. */
    fun kindOf(
        memoId: UUID,
        user: UUID,
    ): ParticipantKind? =
        tenantDsl
            .current()
            .select(MEMO_PARTICIPANT.KIND)
            .from(MEMO_PARTICIPANT)
            .where(MEMO_PARTICIPANT.MEMO_ID.eq(memoId), MEMO_PARTICIPANT.USER_ID.eq(user), active())
            .fetchOne(MEMO_PARTICIPANT.KIND)
            ?.let(ParticipantKind::valueOf)

    /** The people among [users] with an active participant row of [memoId], of any kind (not the unit grants). */
    fun participantsAmong(
        memoId: UUID,
        users: Collection<UUID>,
    ): Set<UUID> =
        tenantDsl
            .current()
            .selectDistinct(MEMO_PARTICIPANT.USER_ID)
            .from(MEMO_PARTICIPANT)
            .where(MEMO_PARTICIPANT.MEMO_ID.eq(memoId), MEMO_PARTICIPANT.USER_ID.`in`(users.toSet()), active())
            .fetchSet(MEMO_PARTICIPANT.USER_ID)
            .filterNotNull()
            .toSet()

    /** The people with an active participant row of [memoId] whose kind may share it (ADR-0050). */
    fun sharers(memoId: UUID): Set<UUID> =
        tenantDsl
            .current()
            .selectDistinct(MEMO_PARTICIPANT.USER_ID)
            .from(MEMO_PARTICIPANT)
            .where(
                MEMO_PARTICIPANT.MEMO_ID.eq(memoId),
                MEMO_PARTICIPANT.KIND.`in`(ParticipantKind.entries.filter { it.shares }.map { it.name }),
                active(),
            ).fetchSet(MEMO_PARTICIPANT.USER_ID)
            .filterNotNull()
            .toSet()

    /** Memos whose origin unit is in one of the actor's `memo.read.unit` scopes (none for most people). */
    private fun units(): Condition =
        if (policy.holdsAnywhere(Permission.MEMO_READ_UNIT)) {
            policy.condition(Permission.MEMO_READ_UNIT, unit = MEMO.ORIGIN_UNIT_ID)
        } else {
            DSL.falseCondition()
        }

    /** Whether the memo in [memoId] is one the actor may read by a unit grant; the caller checks its level. */
    fun granted(memoId: Field<UUID?>): Condition =
        if (policy.holdsAnywhere(Permission.MEMO_READ_UNIT)) {
            DSL.exists(DSL.selectOne().from(MEMO).where(MEMO.ID.eq(memoId), units()))
        } else {
            DSL.falseCondition()
        }

    private fun now(): OffsetDateTime = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)
}
