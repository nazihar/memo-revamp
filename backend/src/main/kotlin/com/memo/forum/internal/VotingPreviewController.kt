package com.memo.forum.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.web.FieldProblem
import com.memo.forum.PassResult
import com.memo.forum.PassRule
import com.memo.forum.PassRules
import com.memo.forum.QuorumOfVotes
import com.memo.forum.Tally
import com.memo.forum.VotingChecks
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/** A sample vote for the Voting tab's worked example (design E05 §9, B1): a rule, the ballots and the eligible. */
data class VotingPreviewRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val rule: PassRule,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val tally: Tally,
    /** The eligible voters: present for a meeting, in office for a circulation; at least the ballots, at most 100. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val eligible: Int,
    /** A circulation's quorum of votes; left out: a meeting's vote. */
    val quorumOfVotes: QuorumOfVotes? = null,
)

/**
 * The pass rule's worked example (ADR-0076, design E05 §9 B1): the same evaluator a vote's close uses, on a sample the
 * administrator types; nothing is read or saved. The rule is checked like a saved one.
 */
@RestController
@Tag(name = "forum")
class VotingPreviewController {
    @PostMapping("/api/v1/forums/voting-preview")
    @RequiresPermission(Permission.FORUM_TYPES_MANAGE, orAnyOf = [Permission.FORUM_TYPES_APPROVE])
    @Operation(operationId = "previewVoting", summary = "Evaluate a pass rule on a sample vote; nothing is saved")
    fun preview(
        @RequestBody body: VotingPreviewRequest,
    ): PassResult = votingPreview(body)
}

internal fun votingPreview(body: VotingPreviewRequest): PassResult {
    val t = body.tally
    val counts = listOf(t.votesFor, t.votesAgainst, t.votesAbstain)
    val quorum = body.quorumOfVotes?.let { VotingChecks.quorumOfVotesProblems(it) }.orEmpty()
    requireNoProblems(
        VotingChecks.ruleProblems(body.rule, "rule") + quorum +
            listOfNotNull(
                FieldProblem("eligible", "RANGE", "0 to $MAX_SAMPLE.").takeUnless { body.eligible in 0..MAX_SAMPLE },
                FieldProblem("tally", "RANGE", "0 or more of each, and no more ballots than eligible.").takeUnless {
                    counts.all { it in 0..MAX_SAMPLE } && counts.sum() <= body.eligible
                },
            ),
    )
    return PassRules.evaluate(body.rule, t, body.eligible, body.quorumOfVotes)
}

private const val MAX_SAMPLE = 100
