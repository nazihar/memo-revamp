package com.memo.voting.internal

import com.memo.meeting.QuorumSnapshot
import com.memo.meeting.QuorumSnapshots
import com.memo.minutes.VoteDecisions
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * A vote's result into the decision (ADR-0065 amended for ADR-0076; design §2), in the closing transaction, the meeting and
 * the vote rows locked: when the result decides something ([VoteOutcomes.decides]) the item's quorum snapshot is taken
 * (or the one taken on the tie is used) with the officer's override reason when the item is not quorate and the type allows
 * it, and the minutes module writes the decision, locked; then the vote is closed with the snapshot and the decision, once,
 * audited, and the committee is told. A result that decides nothing (not carried with NO_DECISION) writes no decision, so
 * another motion may be prepared on the item.
 */
@Service
class VoteResults(
    private val store: VoteStore,
    private val snapshots: QuorumSnapshots,
    private val decisions: VoteDecisions,
    private val audit: VoteAudit,
    private val notifier: VoteNotifier,
) {
    /**
     * Closes [scene]'s vote (open, or waiting for the chair's casting vote) with [result] over [cast]. [snapshot] is the one
     * taken on a tie; otherwise one is taken now, with [overrideReason] (409 `NOT_QUORATE` without it when the item is not
     * quorate; 409 `OVERRIDE_NOT_ALLOWED` where the type does not allow it). [returnMinutesToDraft] confirms that the
     * decision sends minutes out of the draft back to it (409 `MINUTES_IN_REVIEW` otherwise).
     */
    fun close(
        scene: VoteScene,
        result: VoteResult,
        cast: List<BallotRow>,
        snapshot: QuorumSnapshot? = null,
        overrideReason: String? = null,
        returnMinutesToDraft: Boolean = false,
    ): VoteRow {
        val vote = scene.vote
        val kind = VoteOutcomes.decides(vote.motion, result.outcome)
        var decisionId: UUID? = null
        val taken =
            if (kind == null) {
                snapshot
            } else {
                val quorum = snapshot ?: snapshots.take(vote.meetingId, vote.itemId, null, overrideReason)
                val decision = VoteOutcomes.decision(vote, kind, result, cast, quorum, returnMinutesToDraft)
                decisionId = decisions.record(scene.view, decision)
                quorum
            }
        requireUpdated(store.close(vote.id, vote.version, result, vote.state, taken?.id, decisionId), vote.id, vote.version)
        audit.closed(vote, result, decisionId)
        notifier.result(vote)
        return checkNotNull(store.find(vote.id))
    }
}
