package com.memo.voting.internal

import com.memo.autograph.SignedAs
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.VotingBallotRecord
import com.memo.jooq.tables.references.VOTING_BALLOT
import org.jooq.JSONB
import org.springframework.stereotype.Repository
import tools.jackson.databind.json.JsonMapper
import java.time.ZoneOffset
import java.util.UUID

/**
 * The ballots (design §1.1, §6), insert only: one per seat and one per person on a vote, decided by the primary key and the
 * unique key in the inserting transaction (threat T1). Inside a tenant transaction.
 */
@Repository
class BallotStore(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
) {
    /**
     * Inserts [row] (with a secret ballot's [sealed] choice, T5); false when its seat or its person already has a ballot on
     * the vote (nothing written).
     */
    fun insert(
        row: BallotRow,
        sealed: ByteArray? = null,
    ): Boolean {
        val b = VOTING_BALLOT
        return tenantDsl
            .current()
            .insertInto(b)
            .set(b.TENANT_ID, tenantDsl.tenant().value)
            .set(b.VOTE_ID, row.voteId)
            .set(b.SEAT_MEMBER_ID, row.seatMemberId)
            .set(b.USER_ID, row.userId)
            .set(b.FOR_USER_ID, row.forUserId)
            .set(b.CHOICE, row.choice?.name)
            .set(b.SEALED_CHOICE, sealed)
            .set(b.CAST_AT, row.castAt.atOffset(ZoneOffset.UTC))
            .set(b.HOW, row.how.name)
            .set(b.RECORDED_BY, row.recordedBy)
            .set(b.NOTE, row.note)
            .set(b.STEP_UP_AT, row.stepUpAt?.atOffset(ZoneOffset.UTC))
            .set(b.SIGNED, row.signed?.let { JSONB.jsonb(json.writeValueAsString(it.toMap())) })
            .onConflictDoNothing()
            .execute() == 1
    }

    /** The ballots of [voteIds], in the order they were cast. */
    fun ofVotes(voteIds: Collection<UUID>): List<BallotRow> {
        if (voteIds.isEmpty()) return emptyList()
        return tenantDsl
            .current()
            .selectFrom(VOTING_BALLOT)
            .where(VOTING_BALLOT.VOTE_ID.`in`(voteIds))
            .orderBy(VOTING_BALLOT.CAST_AT, VOTING_BALLOT.SEAT_MEMBER_ID)
            .fetch { it.row() }
    }

    /** The ballots of [voteId], in the order they were cast. */
    fun ofVote(voteId: UUID): List<BallotRow> = ofVotes(listOf(voteId))

    /** A secret vote's sealed choices with their seats (T5), for the count at close alone; by seat, not by the time cast. */
    fun sealed(voteId: UUID): List<SealedBallot> =
        tenantDsl
            .current()
            .select(VOTING_BALLOT.SEAT_MEMBER_ID, VOTING_BALLOT.SEALED_CHOICE)
            .from(VOTING_BALLOT)
            .where(VOTING_BALLOT.VOTE_ID.eq(voteId))
            .orderBy(VOTING_BALLOT.SEAT_MEMBER_ID)
            .fetch { (seat, sealed) -> SealedBallot(seat!!, sealed) }

    /**
     * Clears every sealed choice of [voteId] in one statement (T5: counted, or the vote cancelled), so the rows change together
     * and in no order a choice could set; the number cleared.
     */
    fun clearSealed(voteId: UUID): Int =
        tenantDsl
            .current()
            .update(VOTING_BALLOT)
            .set(VOTING_BALLOT.SEALED_CHOICE, null as ByteArray?)
            .where(VOTING_BALLOT.VOTE_ID.eq(voteId), VOTING_BALLOT.SEALED_CHOICE.isNotNull)
            .execute()

    private fun VotingBallotRecord.row() =
        BallotRow(
            voteId = voteId,
            seatMemberId = seatMemberId,
            userId = userId,
            forUserId = forUserId,
            choice = choice?.let { BallotChoice.valueOf(it) },
            castAt = castAt.toInstant(),
            how = BallotHow.valueOf(how),
            recordedBy = recordedBy,
            note = note,
            stepUpAt = stepUpAt?.toInstant(),
            signed = signed?.let { SignedAs.of(json.readTree(it.data())) },
        )
}
