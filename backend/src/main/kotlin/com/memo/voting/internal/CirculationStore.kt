package com.memo.voting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.VOTING_REMINDER
import com.memo.jooq.tables.references.VOTING_VOTE
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** Who a circulation's reminder is for (design §8): before the deadline, once per vote and person; or the secretary's nudge. */
enum class ReminderKind { DEADLINE, NUDGE }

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

    /** The open circulation votes whose deadline is after [now] and not after [until]: their reminders may be due. */
    fun closing(
        now: Instant,
        until: Instant,
        limit: Int,
    ): List<UUID> = open(VOTING_VOTE.DEADLINE_AT.gt(utc(now)).and(VOTING_VOTE.DEADLINE_AT.le(utc(until))), limit)

    /**
     * Records a [kind] reminder on [voteId] for each of [people] at [at]: the people it was new for (a DEADLINE reminder
     * already sent is not sent again, whoever raced to send it).
     */
    fun remind(
        voteId: UUID,
        people: Collection<UUID>,
        kind: ReminderKind,
        at: Instant,
    ): Set<UUID> =
        people
            .filter { person ->
                val r = VOTING_REMINDER
                tenantDsl
                    .current()
                    .insertInto(r)
                    .set(r.TENANT_ID, tenantDsl.tenant().value)
                    .set(r.VOTE_ID, voteId)
                    .set(r.USER_ID, person)
                    .set(r.KIND, kind.name)
                    .set(r.SENT_AT, utc(at))
                    .onConflictDoNothing()
                    .execute() == 1
            }.toSet()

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
