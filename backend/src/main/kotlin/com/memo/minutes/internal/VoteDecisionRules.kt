package com.memo.minutes.internal

import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.meeting.QuorumSnapshotInputs
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * The rules of a decision written by an electronic vote (Phase 5 E05; ADR-0065 amended for ADR-0076), pure:
 *  - the people it names, against the quorum snapshot taken when the vote closed;
 *  - who took no part: as for any decision, less everyone who cast a ballot;
 *  - the lock: a correction keeps the vote's result (409 `VOTE_RESULT`), and nobody records ELECTRONIC by hand (422).
 */
object VoteDecisionRules {
    /**
     * The people a vote names (dissent and abstentions) against the snapshot: never anyone recused from the item or staying
     * without a vote on it (422 `RECUSED_NAMED`, `NOT_VOTING_NAMED`). Presence is not checked: a ballot cast while its voter
     * was eligible stands if they leave before the close (design E05 §1.2).
     */
    fun people(
        content: DecisionContent,
        inputs: QuorumSnapshotInputs,
    ): List<FieldProblem> {
        val named =
            content.dissent.mapIndexed { i, d -> "dissent/$i/userId" to d.userId } +
                content.abstentions.mapIndexed { i, u -> "abstentions/$i" to u }
        return named.mapNotNull { (field, userId) ->
            val seat = inputs.presence.firstOrNull { it.userId == userId }
            when {
                userId in inputs.recused || seat?.recused == true -> {
                    FieldProblem(field, "RECUSED_NAMED", "They declared an interest in this item and took no part.")
                }

                seat?.notVoting == true -> {
                    FieldProblem(field, "NOT_VOTING_NAMED", "Present for the discussion, they did not vote.")
                }

                else -> {
                    null
                }
            }
        }
    }

    /**
     * The people a circulation's vote names (T7), against the members [recused] from its item or staying without a vote on
     * it ([notVoting]) when it closed: 422 `RECUSED_NAMED`, `NOT_VOTING_NAMED`.
     */
    fun people(
        content: DecisionContent,
        recused: Set<UUID>,
        notVoting: Set<UUID>,
    ): List<FieldProblem> {
        val named =
            content.dissent.mapIndexed { i, d -> "dissent/$i/userId" to d.userId } +
                content.abstentions.mapIndexed { i, u -> "abstentions/$i" to u }
        return named.mapNotNull { (field, userId) ->
            when (userId) {
                in recused -> FieldProblem(field, "RECUSED_NAMED", "They declared an interest in this item and took no part.")
                in notVoting -> FieldProblem(field, "NOT_VOTING_NAMED", "They declared an interest in this item and did not vote.")
                else -> null
            }
        }
    }

    /** "Took no part" for a vote's decision: the snapshot's (recused and stepped out), less everyone who cast a ballot. */
    fun tookNoPart(
        inputs: QuorumSnapshotInputs,
        voters: Set<UUID>,
    ): List<UUID> = DecisionRules.tookNoPart(inputs).filter { it !in voters }

    /**
     * Whether [input], recorded by hand on a decision whose entry is [current], is a correction of a vote's result: true when
     * [current] was written by a vote and [input] keeps its result (the same outcome, ELECTRONIC with the same counts, the
     * same people named, neither a new time nor a new quorum check nor a ratification); 409 `VOTE_RESULT` when it does not.
     * Recording ELECTRONIC on any other decision is 422 `VOTE_MODE`.
     */
    fun locked(
        current: EntryRow?,
        input: DecisionInput,
    ): Boolean {
        if (current?.voteId == null) {
            requireNoProblems(
                listOfNotNull(
                    FieldProblem("voteMode", "VOTE_MODE", "Only a vote taken in memo records an electronic vote.")
                        .takeIf { input.voteMode == VoteMode.ELECTRONIC },
                ),
            )
            return false
        }
        val dissent = input.dissent.orEmpty().map { it.userId }
        val abstentions = input.abstentions.orEmpty()
        val sameVote =
            input.voteMode == VoteMode.ELECTRONIC &&
                listOf(input.votesFor, input.votesAgainst, input.votesAbstain) ==
                listOf(current.votesFor, current.votesAgainst, current.votesAbstain)
        val samePeople =
            dissent.sortedBy { it.toString() } == current.dissent.map { it.userId }.sortedBy { it.toString() } &&
                abstentions.sortedBy { it.toString() } == current.abstentions.sortedBy { it.toString() }
        val sameTime = input.decidedAt == null || input.decidedAt.truncatedTo(ChronoUnit.MICROS) == current.decidedAt
        val noRecheck = !input.recheckQuorum && input.overrideReason == null && input.ratifiesDecisionId == current.ratifiesDecisionId
        refuseIf(input.outcome != current.outcomeKind || !sameVote || !samePeople || !sameTime || !noRecheck, "VOTE_RESULT") {
            "This decision is the result of an electronic vote: only its wording, conditions, validity and the reasons for " +
                "dissent may be corrected."
        }
        return true
    }

    /** [entry], a correction of [current] written by a vote, carries the vote and who took no part unchanged. */
    fun carry(
        entry: EntryRow,
        current: EntryRow?,
    ): EntryRow =
        if (current?.voteId == null) {
            entry
        } else {
            entry.copy(
                voteId = current.voteId,
                secretBallot = current.secretBallot,
                casting = current.casting,
                tookNoPart = current.tookNoPart,
            )
        }
}
