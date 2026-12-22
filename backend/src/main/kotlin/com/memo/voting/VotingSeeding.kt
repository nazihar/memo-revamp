package com.memo.voting

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.OutcomeKind
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.Ballots
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.VoteClosing
import com.memo.voting.internal.VoteStore
import com.memo.voting.internal.Votes
import org.springframework.stereotype.Service
import java.util.UUID

/** A ballot a seeder casts. */
enum class SeedChoice { FOR, AGAINST, ABSTAIN }

/**
 * Votes for seeders (the demo tenant, Phase 5 E05 T10), through the same services as the API, as the user bound to the
 * current unit of work: prepare a motion, open it, cast a ballot (the caller supplies the fresh second factor a ballot
 * asks for: [com.memo.identity.SessionSeeding]) and close it. Each call is a tenant transaction (joining the caller's, if
 * any) at the vote's current version. Never called from requests.
 */
@Service
class VotingSeeding(
    private val votes: Votes,
    private val ballots: Ballots,
    private val closing: VoteClosing,
    private val store: VoteStore,
    private val transactions: TenantTransactions,
) {
    /** The vote on [itemId] of [meetingId] in any state, if there is one (the latest prepared). */
    fun voteOn(
        meetingId: UUID,
        itemId: UUID,
    ): UUID? = tx { store.ofMeetings(listOf(meetingId)).lastOrNull { it.itemId == itemId }?.id }

    /** Prepares a motion on [itemId] that, carried, approves it; [secret]: a secret ballot. The vote's id. */
    fun prepare(
        meetingId: UUID,
        itemId: UUID,
        motionText: String,
        secret: Boolean = false,
    ): UUID = tx { votes.prepare(meetingId, itemId, MotionInput(motionText, OutcomeKind.APPROVED, secret = secret)).id }

    /** Opens the prepared vote [voteId] (the meeting in progress). */
    fun open(voteId: UUID) {
        tx { votes.open(voteId, version(voteId)) }
    }

    /** The bound user's ballot of [choice] on [voteId]. */
    fun cast(
        voteId: UUID,
        choice: SeedChoice,
    ) {
        tx { ballots.cast(voteId, BallotChoice.valueOf(choice.name)) }
    }

    /** Closes the open vote [voteId] as the bound officer: the result, and the decision it writes. */
    fun close(voteId: UUID) {
        tx { closing.close(voteId, version(voteId)) }
    }

    /** The vote's state's name (PREPARED, OPEN, CLOSED, …). */
    fun state(voteId: UUID): String = tx { checkNotNull(store.find(voteId)) { "vote $voteId" }.state.name }

    private fun version(voteId: UUID): Long = checkNotNull(store.find(voteId)) { "vote $voteId" }.version

    private fun <T> tx(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)
}
