package com.memo.voting.internal

import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.StepUpCheck
import com.memo.common.web.FieldProblem
import com.memo.forum.PassOutcome
import com.memo.identity.SecurityLimit
import com.memo.identity.SecuritySettings
import com.memo.meeting.ItemVoters
import com.memo.meeting.QuorumSnapshots
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * The chair's casting vote (model articles art 13; ADR-0076, design §1.3, §3): on a vote that tied where the committee type
 * gives the chair a casting vote (AWAITING_CASTING_VOTE), the chair, or the vice-chair presiding in their place, eligible
 * for the item now ([VoteOutcomes.presiding]; 403 `NOT_CHAIR` for anyone else who reads the vote, 404 for the recused),
 * decides it FOR (carried: a tie is only ever one vote short of the votes needed, [com.memo.forum.PassResult.tie]) or
 * AGAINST (not carried) with a fresh second factor (threat S3). The result is then set once and written into the
 * decision with the snapshot taken on the tie ([VoteResults]). The item's submission and the meeting row are locked
 * before the vote row, as at close ([VoteLocks]). Inside a tenant transaction.
 */
@Service
class CastingVotes(
    private val scenes: VoteScenes,
    private val store: VoteStore,
    private val ballots: BallotStore,
    private val voters: ItemVoters,
    private val locks: VoteLocks,
    private val snapshots: QuorumSnapshots,
    private val results: VoteResults,
    private val audit: VoteAudit,
    private val stepUp: StepUpCheck,
    private val security: SecuritySettings,
    private val clock: Clock,
) {
    /** The actor's casting vote [choice] on [voteId] at [version] (If-Match): 409 `WRONG_STATE` unless it is waiting for one. */
    fun cast(
        voteId: UUID,
        version: Long,
        choice: BallotChoice,
    ): VoteRow {
        val seen = scenes.readable(voteId)
        locks.meeting(seen.vote.meetingId, listOf(seen.vote.itemId), seen.view.agenda)
        val vote = store.find(voteId, VoteLock.UPDATE) ?: throw VoteNotFoundException()
        VoteRules.next(vote.state, VoteAction.CASTING)
        requireVersion(vote, version)
        val me = actor()
        if (VoteOutcomes.presiding(voters.of(vote)) != me) {
            throw ForbiddenException(null, "NOT_CHAIR", "Only the chair presiding, voting on this item, gives the casting vote.")
        }
        requireNoProblems(
            listOfNotNull(
                FieldProblem(
                    "choice",
                    "FORMAT",
                    "A casting vote is for the motion or against it.",
                ).takeIf { choice == BallotChoice.ABSTAIN },
            ),
        )
        stepUp.require(Duration.ofMinutes(security.int(SecurityLimit.APPROVAL_STEP_UP_MINUTES).toLong()))
        val tally = checkNotNull(vote.tally) { "a vote waiting for the casting vote has its tally" }
        val outcome = if (choice == BallotChoice.FOR) PassOutcome.CARRIED else PassOutcome.NOT_CARRIED
        val result = VoteResult.of(outcome, tally, me, clock.instant().truncatedTo(ChronoUnit.MICROS), choice)
        audit.casting(vote, choice)
        val snapshot = vote.snapshotId?.let(snapshots::find)
        return results.close(seen.copy(vote = vote), result, ballots.ofVote(voteId), checkNotNull(snapshot) { "the tie's snapshot" })
    }
}
