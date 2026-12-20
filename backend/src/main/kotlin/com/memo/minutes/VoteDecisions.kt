package com.memo.minutes

import com.memo.common.id.IdGenerator
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.forum.OutcomeKind
import com.memo.meeting.MeetingView
import com.memo.meeting.Meetings
import com.memo.meeting.QuorumSnapshot
import com.memo.minutes.internal.DecisionChecks
import com.memo.minutes.internal.DecisionContent
import com.memo.minutes.internal.DecisionEffects
import com.memo.minutes.internal.DecisionInput
import com.memo.minutes.internal.DecisionReads
import com.memo.minutes.internal.DecisionRecorder
import com.memo.minutes.internal.DecisionRules
import com.memo.minutes.internal.DecisionScene
import com.memo.minutes.internal.DecisionStore
import com.memo.minutes.internal.DeferTarget
import com.memo.minutes.internal.Dissent
import com.memo.minutes.internal.MinutesNotFoundException
import com.memo.minutes.internal.MinutesRelease
import com.memo.minutes.internal.MinutesStages
import com.memo.minutes.internal.PreviousMinutes
import com.memo.minutes.internal.VoteDecisionRules
import com.memo.minutes.internal.VoteMode
import com.memo.minutes.internal.actorOrNull
import com.memo.minutes.internal.date
import com.memo.minutes.internal.requireNoProblems
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/** The chair's casting vote on a tie (model articles art 13; ADR-0076): for the motion or against it. */
enum class CastingVote { FOR, AGAINST }

/**
 * Who a circulation's vote (Phase 5 E05 T7) was taken without, and when and for whom it was decided: there is no room, so
 * no quorum snapshot. [recused] and [notVoting] are the members in office recused from the item or staying without a vote
 * when it closed: never named, and listed as taking no part. [recordedBy] is who sent the circulation out (the sweep that
 * closes it is the system).
 */
data class CircularDecision(
    val recused: Set<UUID>,
    val notVoting: Set<UUID>,
    val decidedAt: Instant,
    val recordedBy: UUID,
)

/**
 * A closed vote's decision (Phase 5 E05, ADR-0065 amended for ADR-0076), as the voting module gives it: the outcome the
 * result decides, the motion's wording, the counts, and for an open ballot who voted against (named as dissenting) and who
 * abstained; a secret ballot names nobody. [voters] are everyone with a ballot: they took part whatever the snapshot says
 * of them now. [snapshot] is the item's quorum taken when the vote closed (or tied): the decision is taken at its time. A
 * circulation's vote (T7) has none: [circular] instead; its item may be DEFERRED to the next meeting ([deferToNext]) when
 * the vote decided nothing.
 */
data class VoteDecision(
    val voteId: UUID,
    val itemId: UUID,
    val outcome: OutcomeKind,
    val text: String?,
    val conditions: List<String>,
    val validUntil: LocalDate?,
    val votesFor: Int,
    val votesAgainst: Int,
    val votesAbstain: Int,
    val against: List<UUID>,
    val abstaining: List<UUID>,
    val voters: Set<UUID>,
    val secret: Boolean,
    val casting: CastingVote?,
    val snapshot: QuorumSnapshot?,
    /** The secretary confirms that the decision sends minutes out of the draft back to it. */
    val returnMinutesToDraft: Boolean = false,
    val circular: CircularDecision? = null,
    val deferToNext: Boolean = false,
) {
    init {
        require((snapshot == null) != (circular == null)) { "a vote's decision is taken in a room (a snapshot) or by circulation" }
    }
}

/**
 * Writes a closed vote's decision (Phase 5 E05 design §2; ADR-0065 amended): the item's first entry, ELECTRONIC with the
 * vote's id, its counts and names, "took no part" from the snapshot less the voters, and the snapshot's override (to be
 * ratified). The same validation as a decision by hand ([DecisionRecorder]) but for presence (a ballot cast while eligible
 * stands): the meeting in progress or held and the minutes not approved (409 `FROZEN`, `WRONG_STATE`, `MINUTES_IN_REVIEW`),
 * the item not decided (409 `DECIDED`), the outcome and its wording against the pinned type version (422), nobody recused
 * or not voting named (422). The vote's officer (or chair) is the actor, who the caller has checked; nothing else is
 * checked here: the voting module's close is the system actor. Audited as `minutes.decision.recorded` with `source: VOTE`.
 * A circulation's vote (T7) is decided while the circulation is out (SCHEDULED), without a snapshot: "took no part" is the
 * members recused or not voting, and the decision is recorded for the one who sent it out. Inside the caller's tenant
 * transaction, after the vote row and the meeting row are locked.
 */
@Component
class VoteDecisions(
    private val recorder: DecisionRecorder,
    private val store: DecisionStore,
    private val reads: DecisionReads,
    private val meetings: Meetings,
    private val stages: MinutesStages,
    private val effects: DecisionEffects,
    private val release: MinutesRelease,
    private val previous: PreviousMinutes,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    /** Records [decision] on its item of [view]'s meeting; the decision's id. */
    fun record(
        view: MeetingView,
        decision: VoteDecision,
    ): UUID {
        val item = view.agenda.item(decision.itemId)?.takeIf { view.lines.containsKey(it.id) } ?: throw MinutesNotFoundException("item")
        val scene = DecisionScene(view, item, recorder.outcomes(view))
        refuseIf(store.lock(item.id) != null, "DECIDED") { "This item is already decided." }
        release.lockSubmissions(listOfNotNull(scene.submissionId))
        val status = meetings.locked(scene.meetingId)?.status ?: view.meeting.status
        val circular = decision.circular
        val sendBack = DecisionRules.window(status, stages.stage(scene.meetingId), null, decision.returnMinutesToDraft, circular != null)
        val (content, problems) = DecisionChecks.content(input(decision), scene.outcomes, view.meeting.date())
        requireNoProblems(problems + content?.let { people(it, decision) }.orEmpty())
        val checked = checkNotNull(content)
        val snapshot = decision.snapshot
        val decidedAt = snapshot?.at ?: checkNotNull(circular).decidedAt
        val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
        val entry =
            DecisionRecorder
                .entry(ids.next(), 1, checked, snapshot, decidedAt, null, now, recordedBy = circular?.recordedBy ?: actorOrNull())
                .copy(
                    tookNoPart = tookNoPart(decision),
                    approvesMinutesIds = previous.approvedBy(scene.meetingId, item, checked.outcome.kind),
                    voteId = decision.voteId,
                    secretBallot = decision.secret,
                    casting = decision.casting,
                )
        recorder.write(scene, null, entry)
        if (sendBack) stages.returnToDraft(scene.meetingId, item.id)
        val recorded = checkNotNull(reads.current(item.id))
        previous.decided(recorded)
        effects.recorded(recorded, null, snapshot)
        release.afterChange(recorded, null, status)
        return recorded.decision.id
    }

    private fun input(decision: VoteDecision) =
        DecisionInput(
            outcome = decision.outcome,
            text = decision.text,
            conditions = decision.conditions,
            validUntil = decision.validUntil,
            deferTo = DeferTarget(next = true).takeIf { decision.deferToNext && decision.outcome == OutcomeKind.DEFERRED },
            voteMode = VoteMode.ELECTRONIC,
            votesFor = decision.votesFor,
            votesAgainst = decision.votesAgainst,
            votesAbstain = decision.votesAbstain,
            dissent = decision.against.map { Dissent(it) },
            abstentions = decision.abstaining,
        )

    /** Nobody recused or staying without a vote is named: against the snapshot, or a circulation's lists. */
    private fun people(
        content: DecisionContent,
        decision: VoteDecision,
    ): List<FieldProblem> =
        decision.snapshot?.let { VoteDecisionRules.people(content, it.inputs) }
            ?: VoteDecisionRules.people(content, checkNotNull(decision.circular).recused, decision.circular.notVoting)

    /** "Took no part": the snapshot's less the voters; for a circulation, the members recused or not voting less the voters. */
    private fun tookNoPart(decision: VoteDecision): List<UUID> =
        decision.snapshot?.let { VoteDecisionRules.tookNoPart(it.inputs, decision.voters) }
            ?: with(checkNotNull(decision.circular)) { (recused + notVoting - decision.voters).sortedBy { it.toString() } }
}
