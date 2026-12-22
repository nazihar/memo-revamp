package com.memo.voting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.VOTING_REMINDER
import com.memo.jooq.tables.references.VOTING_VOTE
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** Who a circulation's reminder is for (design §8): before the deadline, once per vote and person; or the secretary's nudge. */
enum class ReminderKind { DEADLINE, NUDGE }

/** An open circulation vote whose deadline reminders may be due: its meeting and item. */
data class ClosingVote(
    val id: UUID,
    val meetingId: UUID,
    val itemId: UUID,
)

/**
 * A circulation's open votes as the sweep reads them (design §8, T7), through `voting_vote_open_idx` (tenant, state,
 * deadline), and the reminders it sent (`voting_reminder`: insert only). Inside a tenant transaction.
 */
@Repository
class CirculationStore(
    private val tenantDsl: TenantDsl,
) {
    /** The open circulation votes whose deadline is not after [now], earliest first: the sweep closes them. */
    fun due(
        now: Instant,
        limit: Int,
    ): List<UUID> = open(VOTING_VOTE.DEADLINE_AT.le(utc(now)), limit)

    /**
     * The open circulation votes whose deadline is after [now] and not after [until], with no DEADLINE reminder sent yet
     * (review S7: a vote reminded once is not looked at again on every pass up to its deadline): their reminders may be due.
     * Their meeting and item, which is all the reminder pass reads of them.
     */
    fun closing(
        now: Instant,
        until: Instant,
        limit: Int,
    ): List<ClosingVote> {
        val v = VOTING_VOTE
        val r = VOTING_REMINDER
        return tenantDsl
            .current()
            .select(v.ID, v.MEETING_ID, v.ITEM_ID)
            .from(v)
            .where(
                v.STATE.eq(VoteState.OPEN.name),
                v.KIND.eq(VoteKind.CIRCULATION.name),
                v.DEADLINE_AT.gt(utc(now)),
                v.DEADLINE_AT.le(utc(until)),
                DSL.notExists(
                    DSL
                        .selectOne()
                        .from(r)
                        .where(r.TENANT_ID.eq(v.TENANT_ID), r.VOTE_ID.eq(v.ID), r.KIND.eq(ReminderKind.DEADLINE.name)),
                ),
            ).orderBy(v.DEADLINE_AT, v.ID)
            .limit(limit)
            .fetch { ClosingVote(checkNotNull(it.value1()), checkNotNull(it.value2()), checkNotNull(it.value3())) }
    }

    /**
     * Records a [kind] reminder on [voteId] for each of [people] at [at], in one multi-row insert: the people it was new for
     * (a DEADLINE reminder already sent is not sent again, whoever raced to send it).
     */
    fun remind(
        voteId: UUID,
        people: Collection<UUID>,
        kind: ReminderKind,
        at: Instant,
    ): Set<UUID> {
        if (people.isEmpty()) return emptySet()
        val r = VOTING_REMINDER
        val tenant = tenantDsl.tenant().value
        val sent = utc(at)
        return tenantDsl
            .current()
            .insertInto(r, r.TENANT_ID, r.VOTE_ID, r.USER_ID, r.KIND, r.SENT_AT)
            .valuesOfRows(people.distinct().map { DSL.row(tenant, voteId, it, kind.name, sent) })
            .onConflictDoNothing()
            .returning(r.USER_ID)
            .fetch { it.userId }
            .toSet()
    }

    /** When the secretaries last nudged the voters of [voteIds] ("Remind now"); null when they never did. */
    fun lastNudge(voteIds: Collection<UUID>): Instant? {
        if (voteIds.isEmpty()) return null
        val r = VOTING_REMINDER
        return tenantDsl
            .current()
            .select(
                org.jooq.impl.DSL
                    .max(r.SENT_AT),
            ).from(r)
            .where(r.VOTE_ID.`in`(voteIds), r.KIND.eq(ReminderKind.NUDGE.name))
            .fetchOne(0, OffsetDateTime::class.java)
            ?.toInstant()
    }

    private fun open(
        deadline: org.jooq.Condition,
        limit: Int,
    ): List<UUID> =
        tenantDsl
            .current()
            .select(VOTING_VOTE.ID)
            .from(VOTING_VOTE)
            .where(VOTING_VOTE.STATE.eq(VoteState.OPEN.name), VOTING_VOTE.KIND.eq(VoteKind.CIRCULATION.name), deadline)
            .orderBy(VOTING_VOTE.DEADLINE_AT, VOTING_VOTE.ID)
            .limit(limit)
            .fetch { checkNotNull(it.value1()) }

    private fun utc(at: Instant): OffsetDateTime = at.atOffset(ZoneOffset.UTC)
}
