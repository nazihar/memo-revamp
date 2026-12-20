package com.memo.voting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.forum.PassRule
import com.memo.jooq.tables.records.VotingVoteRecord
import com.memo.jooq.tables.references.VOTING_VOTE
import org.jooq.JSONB
import org.springframework.stereotype.Repository
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** How [VoteStore.find] locks a vote. */
enum class VoteLock { SHARE, UPDATE }

/**
 * The votes (design §1.1, §6), inside a tenant transaction. State changes are guarded updates on the version (0 rows: a
 * concurrent change); the database's guard trigger refuses anything else. Nothing is deleted.
 */
@Repository
class VoteStore(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
) {
    fun insert(row: VoteRow) {
        val v = VOTING_VOTE
        tenantDsl
            .current()
            .insertInto(v)
            .set(v.ID, row.id)
            .set(v.TENANT_ID, tenantDsl.tenant().value)
            .set(v.KIND, row.kind.name)
            .set(v.FORM, row.form.name)
            .set(v.FORUM_ID, row.forumId)
            .set(v.MEETING_ID, row.meetingId)
            .set(v.ITEM_ID, row.itemId)
            .set(v.STATE, row.state.name)
            .set(v.MOTION_TEXT, row.motion.text)
            .set(v.CARRIED_OUTCOME, row.motion.carriedOutcome.name)
            .set(v.CONDITIONS, row.motion.conditions.toTypedArray<String?>())
            .set(v.VALID_UNTIL, row.motion.validUntil)
            .set(v.NOT_CARRIED, row.motion.notCarried.name)
            .set(v.SECRET, row.motion.secret)
            .set(v.PREPARED_BY, row.preparedBy)
            .set(v.PREPARED_AT, utc(row.preparedAt))
            .execute()
    }

    /**
     * [id], locked to the end of the transaction when [lock] says so: SHARE for a ballot (casts do not wait for each other,
     * but a close waits for every cast in flight, and a cast after it reads the closed state), UPDATE for a change.
     */
    fun find(
        id: UUID,
        lock: VoteLock? = null,
    ): VoteRow? =
        tenantDsl
            .current()
            .selectFrom(VOTING_VOTE)
            .where(VOTING_VOTE.ID.eq(id))
            .let {
                when (lock) {
                    null -> it
                    VoteLock.SHARE -> it.forShare()
                    VoteLock.UPDATE -> it.forUpdate()
                }
            }.fetchOne { it.row() }

    /** The votes of [meetingIds], oldest first; only those in [states] when given. */
    fun ofMeetings(
        meetingIds: Collection<UUID>,
        states: Collection<VoteState>? = null,
    ): List<VoteRow> {
        if (meetingIds.isEmpty()) return emptyList()
        val v = VOTING_VOTE
        return tenantDsl
            .current()
            .selectFrom(v)
            .where(v.MEETING_ID.`in`(meetingIds))
            .let { q -> if (states == null) q else q.and(v.STATE.`in`(states.map { it.name })) }
            .orderBy(v.PREPARED_AT, v.ID)
            .fetch { it.row() }
    }

    /** The votes on [itemIds] in [states]. */
    fun onItems(
        itemIds: Collection<UUID>,
        states: Collection<VoteState>,
    ): List<VoteRow> {
        if (itemIds.isEmpty()) return emptyList()
        val v = VOTING_VOTE
        return tenantDsl
            .current()
            .selectFrom(v)
            .where(v.ITEM_ID.`in`(itemIds), v.STATE.`in`(states.map { it.name }))
            .fetch { it.row() }
    }

    /** The motion of a prepared vote, at [version]. */
    fun motion(
        id: UUID,
        version: Long,
        motion: Motion,
    ): Boolean =
        update(id, version, VoteState.PREPARED) {
            it
                .set(VOTING_VOTE.MOTION_TEXT, motion.text)
                .set(VOTING_VOTE.CARRIED_OUTCOME, motion.carriedOutcome.name)
                .set(VOTING_VOTE.CONDITIONS, motion.conditions.toTypedArray<String?>())
                .set(VOTING_VOTE.VALID_UNTIL, motion.validUntil)
                .set(VOTING_VOTE.NOT_CARRIED, motion.notCarried.name)
                .set(VOTING_VOTE.SECRET, motion.secret)
        }

    /** Opens a prepared vote with [rule] (copied from the pinned type version). */
    fun open(
        id: UUID,
        version: Long,
        rule: PassRule,
        by: UUID,
        at: Instant,
    ): Boolean =
        update(id, version, VoteState.PREPARED) {
            it
                .set(VOTING_VOTE.STATE, VoteState.OPEN.name)
                .set(VOTING_VOTE.RULE, JSONB.jsonb(json.writeValueAsString(rule)))
                .set(VOTING_VOTE.OPENED_BY, by)
                .set(VOTING_VOTE.OPENED_AT, utc(at))
        }

    /** Closes an open vote with its [result], once. */
    fun close(
        id: UUID,
        version: Long,
        result: VoteResult,
    ): Boolean =
        update(id, version, VoteState.OPEN) {
            it
                .set(VOTING_VOTE.STATE, VoteState.CLOSED.name)
                .set(VOTING_VOTE.RESULT, result.outcome.name)
                .set(VOTING_VOTE.VOTES_FOR, result.votesFor)
                .set(VOTING_VOTE.VOTES_AGAINST, result.votesAgainst)
                .set(VOTING_VOTE.VOTES_ABSTAIN, result.votesAbstain)
                .set(VOTING_VOTE.BASE, result.base)
                .set(VOTING_VOTE.NEEDED, result.needed)
                .set(VOTING_VOTE.TIE, result.tie)
                .set(VOTING_VOTE.ELIGIBLE, result.eligible.toTypedArray<UUID?>())
                .set(VOTING_VOTE.CLOSED_BY, result.closedBy)
                .set(VOTING_VOTE.CLOSED_AT, utc(result.closedAt))
        }

    /** Cancels a vote in [from] (an active state). */
    fun cancel(
        id: UUID,
        version: Long,
        from: VoteState,
        cancel: VoteCancel,
    ): Boolean =
        update(id, version, from) {
            it
                .set(VOTING_VOTE.STATE, VoteState.CANCELLED.name)
                .set(VOTING_VOTE.CANCEL_KIND, cancel.kind.name)
                .set(VOTING_VOTE.CANCEL_REASON, cancel.reason)
                .set(VOTING_VOTE.CANCELLED_FOR, cancel.declarant)
                .set(VOTING_VOTE.CANCELLED_BY, cancel.by)
                .set(VOTING_VOTE.CANCELLED_AT, utc(cancel.at))
        }

    private fun update(
        id: UUID,
        version: Long,
        state: VoteState,
        changes: (org.jooq.UpdateSetFirstStep<VotingVoteRecord>) -> org.jooq.UpdateSetMoreStep<VotingVoteRecord>,
    ): Boolean =
        changes(tenantDsl.current().update(VOTING_VOTE))
            .set(VOTING_VOTE.VERSION, version + 1)
            .where(VOTING_VOTE.ID.eq(id), VOTING_VOTE.VERSION.eq(version), VOTING_VOTE.STATE.eq(state.name))
            .execute() == 1

    private fun VotingVoteRecord.row() =
        VoteRow(
            id = id,
            kind = VoteKind.valueOf(kind),
            form = VoteForm.valueOf(form),
            forumId = forumId,
            meetingId = meetingId,
            itemId = itemId,
            state = VoteState.valueOf(state),
            motion =
                Motion(
                    text = motionText,
                    carriedOutcome = OutcomeKind.valueOf(carriedOutcome),
                    conditions = conditions.orEmpty().filterNotNull(),
                    validUntil = validUntil,
                    notCarried = NotCarried.valueOf(notCarried),
                    secret = secret == true,
                ),
            rule = rule?.let { json.readValue(it.data(), PassRule::class.java) },
            deadlineAt = deadlineAt?.toInstant(),
            result = result?.let { result(PassOutcome.valueOf(it)) },
            preparedBy = preparedBy,
            preparedAt = preparedAt.toInstant(),
            openedBy = openedBy,
            openedAt = openedAt?.toInstant(),
            cancel =
                cancelKind?.let {
                    VoteCancel(CancelKind.valueOf(it), cancelReason, cancelledFor, cancelledBy, checkNotNull(cancelledAt).toInstant())
                },
            version = checkNotNull(version),
        )

    /** The result columns, set together (the table's check). */
    private fun VotingVoteRecord.result(outcome: PassOutcome) =
        VoteResult(
            outcome = outcome,
            votesFor = checkNotNull(votesFor),
            votesAgainst = checkNotNull(votesAgainst),
            votesAbstain = checkNotNull(votesAbstain),
            base = checkNotNull(base),
            needed = checkNotNull(needed),
            tie = tie == true,
            eligible = eligible.orEmpty().filterNotNull(),
            closedBy = closedBy,
            closedAt = checkNotNull(closedAt).toInstant(),
        )
}

private fun utc(at: Instant): OffsetDateTime = at.atOffset(ZoneOffset.UTC)
