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

    /**
     * The votes of [meetingIds], oldest first; only those in [states] when given. [locked]: locked for update in id order
     * (the database's), in this one statement, as every change to more than one vote takes them, after the meeting row
     * ([VoteLocks]).
     */
    fun ofMeetings(
        meetingIds: Collection<UUID>,
        states: Collection<VoteState>? = null,
        locked: Boolean = false,
    ): List<VoteRow> {
        if (meetingIds.isEmpty()) return emptyList()
        val v = VOTING_VOTE
        val query =
            tenantDsl
                .current()
                .selectFrom(v)
                .where(v.MEETING_ID.`in`(meetingIds))
                .let { q -> if (states == null) q else q.and(v.STATE.`in`(states.map { it.name })) }
        return if (locked) query.orderBy(v.ID).forUpdate().fetch { it.row() } else query.orderBy(v.PREPARED_AT, v.ID).fetch { it.row() }
    }

    /** The votes on [itemIds] in [states]; [locked]: for update in id order, as [ofMeetings] locks them. */
    fun onItems(
        itemIds: Collection<UUID>,
        states: Collection<VoteState>,
        locked: Boolean = false,
    ): List<VoteRow> {
        if (itemIds.isEmpty()) return emptyList()
        val v = VOTING_VOTE
        val query =
            tenantDsl
                .current()
                .selectFrom(v)
                .where(v.ITEM_ID.`in`(itemIds), v.STATE.`in`(states.map { it.name }))
        return if (locked) query.orderBy(v.ID).forUpdate().fetch { it.row() } else query.fetch { it.row() }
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

    /**
     * Opens a prepared vote with [rule] (copied from the pinned type version) and, for a secret ballot, its [key] (T5); a
     * circulation's with its [deadline] (T7).
     */
    fun open(
        id: UUID,
        version: Long,
        rule: PassRule,
        by: UUID,
        at: Instant,
        key: WrappedKey? = null,
        deadline: Instant? = null,
    ): Boolean =
        update(id, version, VoteState.PREPARED) {
            it
                .set(VOTING_VOTE.STATE, VoteState.OPEN.name)
                .set(VOTING_VOTE.WRAPPED_KEY, key?.bytes)
                .set(VOTING_VOTE.KEK_ID, key?.kekId)
                .set(VOTING_VOTE.RULE, JSONB.jsonb(json.writeValueAsString(rule)))
                .set(VOTING_VOTE.OPENED_BY, by)
                .set(VOTING_VOTE.OPENED_AT, utc(at))
                .set(VOTING_VOTE.DEADLINE_AT, deadline?.let(::utc))
        }

    /**
     * Closes a vote open (or waiting for the chair's casting vote, [from]) with its [result], once, and the quorum snapshot
     * and decision it was taken with (T4).
     */
    fun close(
        id: UUID,
        version: Long,
        result: VoteResult,
        from: VoteState = VoteState.OPEN,
        snapshotId: UUID? = null,
        decisionId: UUID? = null,
    ): Boolean =
        update(id, version, from) {
            keyCleared(tallied(it.set(VOTING_VOTE.STATE, VoteState.CLOSED.name), result.tally))
                .set(VOTING_VOTE.RESULT, result.outcome.name)
                .set(VOTING_VOTE.CASTING, result.casting?.name)
                .set(VOTING_VOTE.CLOSED_BY, result.closedBy)
                .set(VOTING_VOTE.CLOSED_AT, utc(result.closedAt))
                .set(VOTING_VOTE.SNAPSHOT_ID, snapshotId)
                .set(VOTING_VOTE.DECISION_ID, decisionId)
        }

    /** An open vote tied: it waits for the chair's casting vote with its [tally] and the item's quorum [snapshotId] (T4). */
    fun tie(
        id: UUID,
        version: Long,
        tally: VoteTally,
        snapshotId: UUID,
    ): Boolean =
        update(id, version, VoteState.OPEN) {
            keyCleared(tallied(it.set(VOTING_VOTE.STATE, VoteState.AWAITING_CASTING_VOTE.name), tally))
                .set(VOTING_VOTE.SNAPSHOT_ID, snapshotId)
        }

    /** Cancels a vote in [from] (an active state). */
    fun cancel(
        id: UUID,
        version: Long,
        from: VoteState,
        cancel: VoteCancel,
    ): Boolean =
        update(id, version, from) {
            keyCleared(it.set(VOTING_VOTE.STATE, VoteState.CANCELLED.name))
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

    private fun VotingVoteRecord.row() = voteRow(this, rule?.let { json.readValue(it.data(), PassRule::class.java) })
}

private fun utc(at: Instant): OffsetDateTime = at.atOffset(ZoneOffset.UTC)

private fun tallied(
    step: org.jooq.UpdateSetMoreStep<VotingVoteRecord>,
    tally: VoteTally,
): org.jooq.UpdateSetMoreStep<VotingVoteRecord> =
    step
        .set(VOTING_VOTE.VOTES_FOR, tally.votesFor)
        .set(VOTING_VOTE.VOTES_AGAINST, tally.votesAgainst)
        .set(VOTING_VOTE.VOTES_ABSTAIN, tally.votesAbstain)
        .set(VOTING_VOTE.BASE, tally.base)
        .set(VOTING_VOTE.NEEDED, tally.needed)
        .set(VOTING_VOTE.TIE, tally.tie)
        .set(VOTING_VOTE.ELIGIBLE, tally.eligible.toTypedArray<UUID?>())

private fun voteRow(
    r: VotingVoteRecord,
    rule: PassRule?,
): VoteRow {
    val tally = tally(r)
    return VoteRow(
        id = r.id,
        kind = VoteKind.valueOf(r.kind),
        form = VoteForm.valueOf(r.form),
        forumId = r.forumId,
        meetingId = r.meetingId,
        itemId = r.itemId,
        state = VoteState.valueOf(r.state),
        motion =
            Motion(
                text = r.motionText,
                carriedOutcome = OutcomeKind.valueOf(r.carriedOutcome),
                conditions = r.conditions.orEmpty().filterNotNull(),
                validUntil = r.validUntil,
                notCarried = NotCarried.valueOf(r.notCarried),
                secret = r.secret == true,
            ),
        rule = rule,
        deadlineAt = r.deadlineAt?.toInstant(),
        result =
            r.result?.let {
                VoteResult.of(
                    PassOutcome.valueOf(it),
                    checkNotNull(tally) { "a closed vote has its tally (the table's check)" },
                    r.closedBy,
                    checkNotNull(r.closedAt).toInstant(),
                    r.casting?.let(BallotChoice::valueOf),
                )
            },
        preparedBy = r.preparedBy,
        preparedAt = r.preparedAt.toInstant(),
        openedBy = r.openedBy,
        openedAt = r.openedAt?.toInstant(),
        cancel =
            r.cancelKind?.let {
                VoteCancel(CancelKind.valueOf(it), r.cancelReason, r.cancelledFor, r.cancelledBy, checkNotNull(r.cancelledAt).toInstant())
            },
        version = checkNotNull(r.version),
        tally = tally,
        snapshotId = r.snapshotId,
        decisionId = r.decisionId,
        key = r.wrappedKey?.let { WrappedKey(it, checkNotNull(r.kekId) { "a wrapped key has its KEK (the table's check)" }) },
    )
}

/** A secret ballot's key cleared (T5): its ballots were counted, or the vote cancelled. Nothing for an open ballot. */
private fun keyCleared(step: org.jooq.UpdateSetMoreStep<VotingVoteRecord>): org.jooq.UpdateSetMoreStep<VotingVoteRecord> =
    step.set(VOTING_VOTE.WRAPPED_KEY, null as ByteArray?).set(VOTING_VOTE.KEK_ID, null as String?)

/** The tally's columns, set together (the table's check): on a tie waiting for the chair, and at close. */
private fun tally(r: VotingVoteRecord): VoteTally? =
    r.votesFor?.let {
        VoteTally(
            votesFor = it,
            votesAgainst = checkNotNull(r.votesAgainst),
            votesAbstain = checkNotNull(r.votesAbstain),
            base = checkNotNull(r.base),
            needed = checkNotNull(r.needed),
            tie = r.tie == true,
            eligible = r.eligible.orEmpty().filterNotNull(),
        )
    }
