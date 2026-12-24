package com.memo.voting.internal

import com.memo.autograph.SignedAs
import com.memo.forum.OutcomeKind
import com.memo.forum.PassOutcome
import com.memo.forum.PassRule
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Where a vote is taken (ADR-0076): in a meeting, or between meetings by circulation (T6, T7). */
enum class VoteKind { MEETING, CIRCULATION }

/** What is voted on: a motion in a meeting; a circulation's circular resolution, approval or written consent (T7). */
enum class VoteForm {
    MOTION,
    CIRCULAR_RESOLUTION,
    APPROVAL,
    WRITTEN_CONSENT,
    ;

    /** A decision taken in writing: its answers are signed and printed (ADR-0084). */
    val written: Boolean get() = this == CIRCULAR_RESOLUTION || this == WRITTEN_CONSENT
}

/** Where a vote stands (design §1.4). */
enum class VoteState {
    PREPARED,
    OPEN,
    AWAITING_CASTING_VOTE,
    CLOSED,
    CANCELLED,
    ;

    /** Prepared, open or waiting for the chair: at most one such vote per item. */
    val active: Boolean get() = this == PREPARED || this == OPEN || this == AWAITING_CASTING_VOTE

    /** Open, or waiting for the chair's casting vote: the item's decision is the vote's. */
    val open: Boolean get() = this == OPEN || this == AWAITING_CASTING_VOTE
}

/** What a motion that is not carried records: a rejection (only where the committee type has REJECTED), or nothing. */
enum class NotCarried { REJECT, NO_DECISION }

enum class BallotChoice { FOR, AGAINST, ABSTAIN }

/** How a ballot reached the app: by the person in the app, or recorded for them by the secretary (open ballots only). */
enum class BallotHow {
    IN_APP,
    SHOW_OF_HANDS,
    PHONE,
    EMAIL,
    PAPER,
    ;

    /** Whether a secretary may say a ballot recorded for someone was given this way. */
    val recorded: Boolean get() = this != IN_APP
}

/**
 * Why a vote was cancelled: by an officer with a reason; someone who had voted declared (ADR-0076); the meeting was
 * cancelled; the meeting ended with the vote still prepared (the lead's decision on T4).
 */
enum class CancelKind { BY_OFFICER, VOTER_DECLARED, MEETING_CANCELLED, MEETING_ENDED }

/** Why a person may not vote on an item now (design §1.4, `NOT_ELIGIBLE`). */
enum class Ineligible {
    /** Recused from the item (a declaration, or the alternate of someone recused). */
    RECUSED,

    /** Stays for the item but does not vote on it (T2). */
    NOT_VOTING,

    /** Holds a seat (or stands in for one) but is not in the meeting. */
    NOT_PRESENT,

    /** In the meeting, but out of the room for this item. */
    STEPPED_OUT,

    /** Holds only seats that do not vote (an observer, the secretary). */
    NON_VOTING_SEAT,

    /** Holds no seat and stands in for none (a guest, an attendee, a reader). */
    NO_SEAT,

    /** An alternate whose seat is filled by its holder, or not open to them. */
    SEAT_TAKEN,
}

/** The motion (design §1.1): it changes only while the vote is prepared. */
data class Motion(
    val text: String?,
    val carriedOutcome: OutcomeKind,
    val conditions: List<String>,
    val validUntil: LocalDate?,
    val notCarried: NotCarried,
    val secret: Boolean,
)

/** The ballots counted under the vote's rule (design §1.1), set once: when it closes, or ties and waits for the chair (T4). */
data class VoteTally(
    val votesFor: Int,
    val votesAgainst: Int,
    val votesAbstain: Int,
    val base: Int,
    val needed: Int,
    val tie: Boolean,
    /** The seats eligible at close plus every seat that voted. */
    val eligible: List<UUID>,
)

/** A closed vote's result, set once (design §1.1). */
data class VoteResult(
    val outcome: PassOutcome,
    val votesFor: Int,
    val votesAgainst: Int,
    val votesAbstain: Int,
    val base: Int,
    val needed: Int,
    val tie: Boolean,
    /** The seats eligible at close plus every seat that voted. */
    val eligible: List<UUID>,
    val closedBy: UUID?,
    val closedAt: Instant,
    /** The chair's casting vote that decided a tie (T4): FOR or AGAINST. */
    val casting: BallotChoice? = null,
) {
    val tally: VoteTally get() = VoteTally(votesFor, votesAgainst, votesAbstain, base, needed, tie, eligible)

    companion object {
        fun of(
            outcome: PassOutcome,
            tally: VoteTally,
            closedBy: UUID?,
            closedAt: Instant,
            casting: BallotChoice? = null,
        ) = VoteResult(
            outcome,
            tally.votesFor,
            tally.votesAgainst,
            tally.votesAbstain,
            tally.base,
            tally.needed,
            tally.tie,
            tally.eligible,
            closedBy,
            closedAt,
            casting,
        )
    }
}

/** How a vote was cancelled. */
data class VoteCancel(
    val kind: CancelKind,
    /** BY_OFFICER only: why (business content, never audited). */
    val reason: String?,
    /** VOTER_DECLARED only: the declarant who had voted. */
    val declarant: UUID?,
    val by: UUID?,
    val at: Instant,
)

/** A vote as stored. */
data class VoteRow(
    val id: UUID,
    val kind: VoteKind,
    val form: VoteForm,
    val forumId: UUID,
    val meetingId: UUID,
    val itemId: UUID,
    val state: VoteState,
    val motion: Motion,
    /** Copied from the pinned type version when it opened; null before. */
    val rule: PassRule?,
    val deadlineAt: Instant?,
    val result: VoteResult?,
    val preparedBy: UUID,
    val preparedAt: Instant,
    val openedBy: UUID?,
    val openedAt: Instant?,
    val cancel: VoteCancel?,
    val version: Long,
    /** The counts on a tie waiting for the chair's casting vote, or at close (T4). */
    val tally: VoteTally? = null,
    /** The item's quorum snapshot taken at close or on the tie (T4). */
    val snapshotId: UUID? = null,
    /** The decision the result wrote (T4); null when nothing was decided (not carried with NO_DECISION). */
    val decisionId: UUID? = null,
    /** A secret ballot's key, wrapped by the KEK (T5): from open until its ballots are counted, or it is cancelled. */
    val key: WrappedKey? = null,
)

/** A ballot as stored: one per seat, final once cast. */
data class BallotRow(
    val voteId: UUID,
    val seatMemberId: UUID,
    /** Who cast it (an alternate for an absent member), or the member a secretary recorded it for. */
    val userId: UUID,
    /** For an alternate: the absent member whose seat it counts for. */
    val forUserId: UUID?,
    /** Null for a secret ballot (T5): its choice is sealed, and only counted at close. */
    val choice: BallotChoice?,
    val castAt: Instant,
    val how: BallotHow,
    val recordedBy: UUID?,
    val note: String?,
    val stepUpAt: Instant?,
    /** What it prints on a written decision's page of answers (ADR-0084); never on a secret ballot or one recorded for someone. */
    val signed: SignedAs? = null,
)

/**
 * How the secretary closes a vote (design §3): [overrideReason] records the decision on an item not quorate where the type
 * allows it (to be ratified); [returnMinutesToDraft] confirms that it sends minutes out of the draft back to it.
 */
data class CloseInput(
    val overrideReason: String? = null,
    val returnMinutesToDraft: Boolean = false,
)
