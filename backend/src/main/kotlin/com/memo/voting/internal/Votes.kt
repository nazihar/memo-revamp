package com.memo.voting.internal

import com.memo.common.id.IdGenerator
import com.memo.common.web.RefusedException
import com.memo.common.web.refuseIf
import com.memo.forum.QuorumOverride
import com.memo.forum.SecretBallot
import com.memo.meeting.ItemVoters
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingRef
import com.memo.meeting.MeetingStatus
import com.memo.meeting.MeetingView
import com.memo.minutes.Decisions
import org.springframework.dao.DuplicateKeyException
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * A vote as its officer changed it, with what the screen warns about: `NOT_QUORATE` when opened under the override,
 * `FEW_VOTERS` for a secret ballot fewer than three may vote on (T5).
 */
data class VoteChange(
    val vote: VoteRow,
    val warnings: List<String> = emptyList(),
)

/**
 * The secretary's side of a vote in the meeting (ADR-0076, design §1.4, §3): prepare a motion on an item, change it while
 * prepared, open it while the meeting is in progress, and cancel it with a reason. A secretary of the committee or
 * `forums.manage`, not recused from the item ([VoteScenes]). Changes take the vote's version (If-Match) and lock its row,
 * after the meeting's ([VoteLocks]' order): so a decision recorded by hand (which reads the item's votes under the meeting
 * row) and a vote opened on the item never both go ahead, and the meeting's state read is the one it ends or is cancelled
 * from. Closing is [VoteClosing]'s. Inside a tenant transaction.
 */
@Service
class Votes(
    private val scenes: VoteScenes,
    private val store: VoteStore,
    private val voters: ItemVoters,
    private val decisions: Decisions,
    private val locks: VoteLocks,
    private val secrets: SecretBallots,
    private val audit: VoteAudit,
    private val notifier: VoteNotifier,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    /**
     * Prepares a vote on [itemId] (design §3): the meeting scheduled or in progress (a circulation: still a draft, T7; its
     * vote takes the circulation's form), the item not decided (409 `DECIDED`) and
     * without another active vote (409 `VOTE_OPEN`), the motion checked against the pinned type version (422).
     */
    fun prepare(
        meetingId: UUID,
        itemId: UUID,
        input: MotionInput,
    ): VoteRow {
        val (seen, _) = scenes.managedItem(meetingId, itemId)
        val meeting = locks.meeting(meetingId, emptyList()) ?: throw VoteNotFoundException("meeting")
        val view = seen.copy(meeting = meeting)
        // Phase 5 E09: a review room yields no vote (ADR-0083): its invitees sign off.
        refuseIf(meeting.kind == MeetingKind.REVIEW, "REVIEW_ROOM") { "A review room has no votes: its invitees sign off." }
        val circulation = meeting.kind == MeetingKind.CIRCULATION
        // A circulation's motions are prepared before it goes out (T7): circulating opens them.
        refuseIf(meeting.status !in if (circulation) DRAFTING else PREPARING, "WRONG_STATE") {
            "Votes are prepared for a meeting that is scheduled or in progress, and for a circulation before it goes out."
        }
        refuseIf(decisions.ofItem(itemId) != null, "DECIDED") { "This item is already decided." }
        refuseIf(store.onItems(listOf(itemId), ACTIVE).isNotEmpty(), "VOTE_OPEN") { "This item already has a vote." }
        val motion = motion(view, input)
        val row =
            VoteRow(
                id = ids.next(),
                kind = if (circulation) VoteKind.CIRCULATION else VoteKind.MEETING,
                form = view.meeting.form?.let { VoteForm.valueOf(it.name) } ?: VoteForm.MOTION,
                forumId = view.meeting.forumId,
                meetingId = meetingId,
                itemId = itemId,
                state = VoteState.PREPARED,
                motion = motion,
                rule = null,
                deadlineAt = null,
                result = null,
                preparedBy = actor(),
                preparedAt = now(),
                openedBy = null,
                openedAt = null,
                cancel = null,
                version = 0,
            )
        try {
            store.insert(row)
        } catch (_: DuplicateKeyException) {
            throw RefusedException("VOTE_OPEN", "This item already has a vote.")
        }
        audit.prepared(row)
        return row
    }

    /** Changes the motion of a prepared vote (409 `VOTE_NOT_PREPARED` after). */
    fun edit(
        voteId: UUID,
        version: Long,
        input: MotionInput,
    ): VoteRow {
        val scene = scenes.managed(voteId, VoteLock.UPDATE)
        VoteRules.next(scene.vote.state, VoteAction.EDIT)
        requireVersion(scene.vote, version)
        val motion = motion(scene.view, input)
        requireUpdated(store.motion(voteId, version, motion), voteId, version)
        audit.motionChanged(scene.vote, motion)
        return checkNotNull(store.find(voteId))
    }

    /**
     * Opens a prepared vote (design §1.4): the meeting in progress (409 `WRONG_STATE`), the item not decided (409 `DECIDED`),
     * the motion's validity not before the meeting's date (422 `validUntil` `RANGE`: the meeting may have moved since it was
     * written) and the item quorate now (409 `NOT_QUORATE`, unless the type allows the override: then it opens with the
     * warning). The pinned type version's meeting rule is copied into the vote.
     */
    fun open(
        voteId: UUID,
        version: Long,
    ): VoteChange {
        val (meeting, scene) = locked(voteId)
        val vote = scene.vote
        VoteRules.next(vote.state, VoteAction.OPEN)
        refuseIf(vote.kind == VoteKind.CIRCULATION, CIRCULATION) { "A circulation's votes open when it is circulated." }
        requireVersion(vote, version)
        refuseIf(meeting.status != MeetingStatus.IN_PROGRESS, "WRONG_STATE") { "A vote opens while the meeting is in progress." }
        refuseIf(decisions.ofItem(vote.itemId) != null, "DECIDED") { "This item is already decided." }
        requireNoProblems(listOfNotNull(VoteRules.validity(vote.motion.validUntil, date(meeting))))
        val electorate = voters.of(vote)
        val override = !electorate.quorate
        if (override && scene.policy.meetings.quorumOverride != QuorumOverride.WITH_REASON) {
            throw RefusedException(
                "NOT_QUORATE",
                "The item is not quorate: ${electorate.present} of ${electorate.needed} needed.",
                mapOf("needed" to electorate.needed, "present" to electorate.present),
            )
        }
        val rule = scene.policy.voting.meeting
        requireUpdated(store.open(voteId, version, rule, actor(), now(), secrets.keyFor(vote)), voteId, version)
        val opened = checkNotNull(store.find(voteId))
        val eligible = Eligibility.seatsNow(electorate).size
        audit.opened(opened, eligible, override)
        notifier.waitingChanged(electorate)
        // Threat I5: with fewer than three voters, the counts of a secret ballot may tell each choice.
        val few = Eligibility.fewForSecret(vote.motion, eligible)
        return VoteChange(opened, listOfNotNull("NOT_QUORATE".takeIf { override }, "FEW_VOTERS".takeIf { few }))
    }

    /** Cancels a prepared, open or waiting vote with a reason (422 without one); its ballots stay, counted for nothing. */
    fun cancel(
        voteId: UUID,
        version: Long,
        reason: String?,
    ): VoteRow {
        val (_, scene) = locked(voteId)
        VoteRules.next(scene.vote.state, VoteAction.CANCEL)
        // A circulation's open votes are cancelled by withdrawing it (T7); a prepared one may be dropped before it goes out.
        refuseIf(scene.vote.kind == VoteKind.CIRCULATION && scene.vote.state != VoteState.PREPARED, CIRCULATION) {
            "A circulation's votes are cancelled by withdrawing it."
        }
        requireVersion(scene.vote, version)
        val (text, problem) = VoteRules.text("reason", reason, required = true)
        requireNoProblems(listOfNotNull(problem))
        val cancel = VoteCancel(CancelKind.BY_OFFICER, text, null, actor(), now())
        // A secret ballot's sealed choices go with its key, never opened.
        secrets.destroy(scene.vote, counted = false)
        val wasOpen = scene.vote.state == VoteState.OPEN && scene.vote.kind != VoteKind.CIRCULATION
        val electorate = if (wasOpen) voters.of(scene.vote) else null
        requireUpdated(store.cancel(voteId, version, scene.vote.state, cancel), voteId, version)
        audit.cancelled(scene.vote, cancel)
        electorate?.let(notifier::waitingChanged)
        return checkNotNull(store.find(voteId))
    }

    /** [voteId] for its officer, locked after its meeting row ([VoteLocks]); the meeting as locked. */
    private fun locked(voteId: UUID): Pair<MeetingRef, VoteScene> {
        val seen = scenes.managed(voteId)
        val meeting = locks.meeting(seen.vote.meetingId, emptyList()) ?: throw VoteNotFoundException("meeting")
        return meeting to seen.copy(vote = store.find(voteId, VoteLock.UPDATE) ?: throw VoteNotFoundException())
    }

    /** The motion checked against [view]'s pinned type version: its outcomes, and secret ballots only where it allows them. */
    private fun motion(
        view: MeetingView,
        input: MotionInput,
    ): Motion {
        val (_, policy) = scenes.policy(view)
        val secretAllowed = policy.voting.secretBallot == SecretBallot.ALLOWED
        val (motion, problems) = VoteRules.motion(input, policy.outcomes, date(view.meeting), secretAllowed)
        requireNoProblems(problems)
        return checkNotNull(motion)
    }

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    private companion object {
        val PREPARING = setOf(MeetingStatus.SCHEDULED, MeetingStatus.IN_PROGRESS)
        val DRAFTING = setOf(MeetingStatus.DRAFT)
        val ACTIVE = VoteState.entries.filter { it.active }
        const val CIRCULATION = "CIRCULATION"
    }
}

/** The meeting's date on its own clock: what a motion's validity is checked against, and the decision's date. */
internal fun date(meeting: MeetingRef): LocalDate = meeting.startsAt.atZone(meeting.timeZone).toLocalDate()
