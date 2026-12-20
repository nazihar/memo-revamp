package com.memo.voting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.VotingBallotRecord
import com.memo.jooq.tables.references.VOTING_BALLOT
import org.springframework.stereotype.Repository
import java.time.ZoneOffset
import java.util.UUID

/**
 * The ballots (design §1.1, §6), insert only: one per seat and one per person on a vote, decided by the primary key and the
 * unique key in the inserting transaction (threat T1). Inside a tenant transaction.
 */
@Repository
class BallotStore(
    private val tenantDsl: TenantDsl,
) {
    /** Inserts [row]; false when its seat or its person already has a ballot on the vote (nothing written). */
    fun insert(row: BallotRow): Boolean {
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
            .set(b.CAST_AT, row.castAt.atOffset(ZoneOffset.UTC))
            .set(b.HOW, row.how.name)
            .set(b.RECORDED_BY, row.recordedBy)
            .set(b.NOTE, row.note)
            .set(b.STEP_UP_AT, row.stepUpAt?.atOffset(ZoneOffset.UTC))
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
        )
}
