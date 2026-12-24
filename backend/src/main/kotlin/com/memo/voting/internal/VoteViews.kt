package com.memo.voting.internal

import com.memo.forum.ForumRole
import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.forum.PassRule
import io.swagger.v3.oas.annotations.media.Schema
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** A motion as the secretary prepares or changes it (design §3). */
data class VoteRequest(
    /** The motion as it will be minuted, up to 4,000 characters; required for an outcome marked as a resolution. */
    val motionText: String? = null,
    /** What the decision is when the motion is carried: APPROVED, APPROVED_WITH_CONDITIONS or NOTED, of the committee's outcomes. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val carriedOutcome: OutcomeKind,
    /** 0 to 20 lines of 1 to 1,000 characters; at least one for APPROVED_WITH_CONDITIONS, none otherwise. */
    val conditions: List<String> = emptyList(),
    val validUntil: LocalDate? = null,
    /** What is recorded when it is not carried: REJECT (only where the committee has REJECTED) or NO_DECISION. */
    val notCarried: NotCarried = NotCarried.NO_DECISION,
    /**
     * A secret ballot, where the committee type allows it (off by default): each choice is sealed until close and only the
     * counts are ever shown; never with ballots recorded on a member's behalf.
     */
    val secret: Boolean = false,
) {
    fun input() = MotionInput(motionText, carriedOutcome, conditions, validUntil, notCarried, secret)
}

/**
 * How the secretary closes the vote (design §3): an override reason (1 to 500 characters) records the decision on an item
 * not quorate where the committee type allows it (to be ratified); `returnMinutesToDraft` confirms sending minutes out of
 * the draft back to it.
 */
data class VoteCloseRequest(
    val overrideReason: String? = null,
    val returnMinutesToDraft: Boolean = false,
) {
    fun input() = CloseInput(overrideReason, returnMinutesToDraft)
}

/** The chair's casting vote on a tie: FOR (carried) or AGAINST (not carried). */
data class CastingRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val choice: BallotChoice,
)

/** Why the vote is cancelled: 1 to 500 characters. */
data class VoteCancelRequest(
    val reason: String? = null,
)

/**
 * A ballot: final once cast. [pad] is padding the client fills so that every ballot body has one length whatever the
 * choice (a secret ballot's request size on the wire or in a proxy's log then tells nothing); the server never stores,
 * hashes or logs it. At most [MAX_PAD] characters; on a secret ballot the choice and the pad are [SECRET_BODY] characters
 * together (`FOR` with 13, `AGAINST` and `ABSTAIN` with 9), or 422 `pad` `SHAPE`.
 */
data class BallotRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val choice: BallotChoice,
    @field:Schema(
        maxLength = MAX_PAD,
        description =
            "Padding, never stored, so that every ballot body has the same length. On a secret ballot the choice's name and " +
                "the pad are 16 characters together (FOR with 13, AGAINST or ABSTAIN with 9), else 422 `pad` `SHAPE`; " +
                "otherwise ignored.",
    )
    val pad: String? = null,
    /** On an open circular resolution or written consent: the saved signature shown before voting. Never sent on a secret ballot. */
    val signatureId: UUID? = null,
) {
    /** Neither the choice nor the pad, should a request ever be logged. */
    override fun toString(): String = "BallotRequest"

    companion object {
        const val MAX_PAD = 16

        /** A secret ballot's choice and pad together, in characters: one body length whatever the choice. */
        const val SECRET_BODY = 16
    }
}

/** A ballot the secretary records for a member, and how the member gave it; a note of up to 500 characters. */
data class OnBehalfRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val choice: BallotChoice,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val how: BallotHow,
    val note: String? = null,
) {
    fun input() = OnBehalfInput(userId, choice, how, note)
}

/** The answer to a ballot: cast, and for an open ballot the choice (design §3); a secret ballot's answer never has it. */
data class BallotResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val cast: Boolean,
    val choice: BallotChoice?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val castAt: Instant,
)

/** A person and whether they have voted yet (officers only, never a choice). */
data class VoterResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    /** An alternate's absent member. */
    val forUserId: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val voted: Boolean,
    val castAt: Instant?,
)

/** Someone on the roster who may not vote on the item now, and why (officers only; the eligibility preview of board B2). */
data class ExcludedResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val reason: Ineligible,
)

/** "n of m have voted"; no running counts of choices for anyone until close (threat I4). */
data class VoteProgressResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val voted: Int,
    /** The seats that may vote now plus every seat that voted. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val of: Int,
    /** Officers only: who has voted and who is waiting. */
    val voters: List<VoterResponse>?,
    /** Officers only: who may not vote now, and why. */
    val excluded: List<ExcludedResponse>?,
)

/** An open ballot's ballot after close: who voted how (shown to the readers of the decision). */
data class ResultBallotResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    val forUserId: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val choice: BallotChoice,
)

data class VoteResultResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val outcome: PassOutcome,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesFor: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesAgainst: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesAbstain: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val base: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val needed: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val tie: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val eligible: Int,
    /** Open ballots only: the names per choice. */
    val ballots: List<ResultBallotResponse>?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val closedAt: Instant,
    /** The chair's casting vote that decided a tie (FOR or AGAINST). */
    val casting: BallotChoice? = null,
    /** The decision the result wrote; null when it decided nothing (not carried, no decision). */
    val decisionId: UUID? = null,
)

/**
 * A tie waiting for the chair's casting vote (T4, board B2 "3–3. The chair has a casting vote"): the counts are shown once no
 * more ballots can be cast, and who gives the casting vote now.
 */
data class VoteTieResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesFor: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesAgainst: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votesAbstain: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val base: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val needed: Int,
    /** The chair, or the vice-chair presiding, who may give it now; null when nobody may (the vote can be cancelled). */
    val chairId: UUID?,
    /** [chairId]'s seat: CHAIR, or VICE_CHAIR presiding in the chair's place ("the vice-chair gives a casting vote"). */
    val chairRole: ForumRole? = null,
)

data class VoteCancelResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: CancelKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
    /** Officers only. */
    val reason: String?,
    /** Officers only: the declarant who had voted. */
    val declarant: UUID?,
)

/** The viewer's own standing: whether they may vote now and why not, and their ballot. */
data class VoteMeResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val eligible: Boolean,
    val reason: Ineligible?,
    /** A ballot was cast for the seat they fill now (by them, or their alternate before they arrived). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val seatVoted: Boolean,
    val ballot: MyBallotResponse?,
    /** The vote tied and waits for the viewer's casting vote: they are the chair presiding, eligible for the item (T4). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val casting: Boolean = false,
)

data class MyBallotResponse(
    /** Open ballots only. */
    val choice: BallotChoice?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val castAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val how: BallotHow,
    val forUserId: UUID?,
    /** Set when the secretary recorded it for them. */
    val recordedBy: UUID?,
)

/** A vote as the viewer may see it (design §3): never another person's choice before close (threat I4). */
data class VoteResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val forumId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: VoteKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val form: VoteForm,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: VoteState,
    val motionText: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val carriedOutcome: OutcomeKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val conditions: List<String>,
    val validUntil: LocalDate?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val notCarried: NotCarried,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val secret: Boolean,
    /** The pass rule, copied when it opened. */
    val rule: PassRule?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val preparedAt: Instant,
    val openedAt: Instant?,
    /** A circulation's vote: when it closes by itself (T7); null in a meeting. */
    val deadlineAt: Instant? = null,
    /** Before close: how many have voted (officers: who). */
    val progress: VoteProgressResponse?,
    val result: VoteResultResponse?,
    /** AWAITING_CASTING_VOTE only: the tie and who gives the casting vote. */
    val tie: VoteTieResponse? = null,
    val cancelled: VoteCancelResponse?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val me: VoteMeResponse,
    /**
     * What the officer opening it should know: NOT_QUORATE (opened under the type's override); FEW_VOTERS (a secret ballot
     * fewer than three may vote on: the counts may tell each choice).
     */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val warnings: List<String>,
    /** Send it back as `If-Match` to change the vote. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
)

/** One line per vote of a meeting the viewer may read. */
data class MeetingVoteLine(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: VoteState,
    val result: PassOutcome?,
    /** While open: how many have voted. */
    val voted: Int?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
)

data class MeetingVotesResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val votes: List<MeetingVoteLine>,
)

/** An open vote the viewer may cast now ("Votes waiting for you"). */
data class MyVoteLine(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val voteId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: VoteKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val form: VoteForm,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val forumId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val openedAt: Instant,
    val deadlineAt: Instant?,
)

data class MyVotesResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<MyVoteLine>,
    val nextCursor: String?,
)

/** What "Remind now" did on a circulation (T7): how many members it reminded, and when. */
data class RemindVotersResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val reminded: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val at: Instant,
)
