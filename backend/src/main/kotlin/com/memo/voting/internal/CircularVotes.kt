package com.memo.voting.internal

import com.memo.common.tenant.TenantDsl
import com.memo.common.web.RefusedException
import com.memo.common.web.refuseIf
import com.memo.forum.Outcome
import com.memo.forum.OutcomeKind
import com.memo.forum.PassBase
import com.memo.forum.PassOutcome
import com.memo.forum.PassRule
import com.memo.forum.PassThreshold
import com.memo.forum.PassThresholdKind
import com.memo.forum.SubmissionPurpose
import com.memo.meeting.AgendaItemKind
import com.memo.meeting.AgendaItemRef
import com.memo.meeting.Circulations
import com.memo.meeting.ItemElectorate
import com.memo.meeting.ItemVoters
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Meetings
import com.memo.minutes.CircularDecision
import com.memo.minutes.VoteDecisions
import com.memo.voting.VoteCancelled
import io.micrometer.core.instrument.MeterRegistry
import org.slf4j.LoggerFactory
import org.springframework.context.event.EventListener
import org.springframework.dao.DataAccessException
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * A circulation's votes (ADR-0076, design §1.2–§1.4, §8; T7), between meetings:
 *  - circulating opens every motion prepared on it, with the circulation's deadline and the pinned type version's rule for
 *    circulars (a written consent: unanimity of the eligible), after checking that every item for decision has a motion
 *    (409 `NO_MOTION`) and that the members who may vote on each would form a quorum (409 `NOT_QUORATE_ELIGIBLE`); the
 *    members who may vote are asked to (VOTE_TO_CAST, once per circulation);
 *  - a vote closes by itself, never by hand: when the last seat that may vote has voted ([afterBallot]), or at its deadline
 *    ([closeDue], the sweep). Its result is written into the item's decision as for a meeting's vote, without a quorum
 *    snapshot; a vote that decided nothing (no quorum of votes, or not carried with NO_DECISION) defers the item to the
 *    next meeting where the type has a deferral that is not a resolution;
 *  - the circulation ends when its last vote closes, or is cancelled ([onCancelled]); the `minutes-release` job then
 *    numbers and releases its decisions.
 * The meeting row is locked before the vote row, as everywhere a vote closes. Inside a tenant transaction.
 */
@Service
class CircularVotes(
    private val store: VoteStore,
    private val ballots: BallotStore,
    private val voters: ItemVoters,
    private val meetings: Meetings,
    private val viewers: MeetingViewers,
    private val scenes: VoteScenes,
    private val decisions: VoteDecisions,
    private val circulations: Circulations,
    private val secrets: SecretBallots,
    private val alarm: BallotSealAlarm,
    private val audit: VoteAudit,
    private val notifier: VoteNotifier,
    private val locks: VoteLocks,
    private val tenantDsl: TenantDsl,
    private val meters: MeterRegistry,
    private val clock: Clock,
) {
    /** A circulation went out (in its transaction, the meeting row locked): its motions open, or it is refused. */
    @EventListener
    fun onMeetingChanged(event: MeetingChanged) {
        if (event.change == MeetingChange.CIRCULATED) open(event.meetingId)
    }

    /**
     * A vote was cancelled (a voter declared an interest after voting, ADR-0076): a circulation still out whose last open
     * vote it was ends, as when its last vote closes. A withdrawn circulation's votes are cancelled after it is.
     */
    @EventListener
    fun onCancelled(event: VoteCancelled) {
        val meeting = meetings.find(event.meetingId) ?: return
        if (meeting.kind == MeetingKind.CIRCULATION && meeting.status == MeetingStatus.SCHEDULED) endIfDone(meeting.id)
    }

    /**
     * After a ballot on the circulation vote [voteId] (in the ballot's transaction, its submission, the meeting and vote rows
     * locked), or after a recusal on its item (in the declaring transaction): when every seat that may vote has voted, the
     * vote closes at once. The close never takes the ballot (or the declaration) down with it: it runs to a savepoint, and
     * when it fails (seals that do not open, or a decision the minutes refuse) its statements are rolled back, the vote
     * stays open with every ballot, and the failure is raised (the seals' security event, or an error log line and the
     * `memo.voting.circulation_close.failed` counter); the sweep tries again at the deadline. A database error is not
     * caught: the transaction cannot go on.
     */
    @Suppress("TooGenericExceptionCaught")
    fun afterBallot(voteId: UUID) {
        val vote = store.find(voteId)?.takeIf { it.state == VoteState.OPEN } ?: return
        val cast = ballots.ofVote(voteId)
        val electorate = voters.of(vote)
        if (!cast.map { it.seatMemberId }.toSet().containsAll(Eligibility.seatsInOffice(electorate))) return
        val dsl = tenantDsl.current()
        val savepoint = dsl.connectionResult { it.setSavepoint() }
        try {
            close(vote, electorate, cast)
            dsl.connection { it.releaseSavepoint(savepoint) }
        } catch (database: DataAccessException) {
            throw database
        } catch (failure: RuntimeException) {
            dsl.connection { it.rollback(savepoint) }
            if (failure is BallotSealBrokenException) {
                alarm.raise(failure)
            } else {
                log.error("Circulation vote {} could not close after its last ballot; it stays open for the sweep", voteId, failure)
                meters.counter(CLOSE_FAILED_METRIC).increment()
            }
        }
    }

    /**
     * The sweep closes [voteId] when it is a circulation's, open, and its deadline is not after [now] (in its own
     * transaction); false when there was nothing to close (another run, or the last ballot, closed it first).
     */
    fun closeDue(
        voteId: UUID,
        now: Instant,
    ): Boolean {
        val seen = store.find(voteId) ?: return false
        locks.meeting(seen.meetingId, listOf(seen.itemId))
        val vote =
            store.find(voteId, VoteLock.UPDATE)?.takeIf {
                it.kind == VoteKind.CIRCULATION && it.state == VoteState.OPEN && it.deadlineAt?.isAfter(now) == false
            }
        vote?.let { close(it, voters.of(it), ballots.ofVote(voteId)) }
        return vote != null
    }

    /** Opens [meetingId]'s prepared motions as it goes out, as the one circulating it. */
    private fun open(meetingId: UUID) {
        val meeting = checkNotNull(meetings.find(meetingId)) { "circulation $meetingId" }
        val by = actor()
        val view = checkNotNull(viewers.system(meetingId, by)) { "circulation $meetingId" }
        val (_, policy) = scenes.policy(view)
        val prepared = store.ofMeetings(listOf(meetingId), listOf(VoteState.PREPARED))
        val motionless = view.agenda.items.filter { forDecision(it) && prepared.none { vote -> vote.itemId == it.id } }
        refuseIf(prepared.isEmpty() || motionless.isNotEmpty(), "NO_MOTION") {
            "Write the motion of every item for decision before circulating: ${motionless.joinToString { it.number ?: it.title }}."
        }
        // Its date became the day it goes out: a motion's validity written against the draft's is checked again (422).
        requireNoProblems(prepared.mapNotNull { VoteRules.validity(it.motion.validUntil, date(meeting), "items/${it.itemId}/validUntil") })
        val at = now()
        val asked = mutableSetOf<UUID>()
        prepared.forEach { vote ->
            val electorate = voters.of(vote)
            if (!electorate.quorate) {
                val item =
                    view.agenda
                        .item(vote.itemId)
                        ?.number
                        .orEmpty()
                throw RefusedException(
                    "NOT_QUORATE_ELIGIBLE",
                    "Item $item: the members who may vote on it would not form a quorum (${electorate.present} of ${electorate.needed}).",
                    mapOf("itemId" to vote.itemId, "needed" to electorate.needed, "present" to electorate.present),
                )
            }
            val rule = if (vote.form == VoteForm.WRITTEN_CONSENT) CONSENT else policy.voting.circular
            requireUpdated(store.open(vote.id, vote.version, rule, by, at, secrets.keyFor(vote), meeting.endsAt), vote.id, vote.version)
            val seats = Eligibility.seatsInOffice(electorate)
            audit.opened(checkNotNull(store.find(vote.id)), seats.size, false)
            asked += electorate.roster.filter { it.memberId in seats }.map { it.holderId }
        }
        notifier.circulation(meeting, asked, VoteNotifier.Ask.TO_CAST)
    }

    /**
     * Closes the open circulation [vote] over [cast] (the meeting and vote rows locked): counted (a secret ballot's seals
     * opened here, then cleared), the result set once, the decision written for the one who circulated it, audited, the
     * committee told, and the circulation ended once no vote of it is open.
     */
    private fun close(
        vote: VoteRow,
        electorate: ItemElectorate,
        cast: List<BallotRow>,
    ) {
        val recorder = checkNotNull(vote.openedBy) { "a circulation's vote was opened by the one who circulated it" }
        val view = checkNotNull(viewers.system(vote.meetingId, recorder)) { "circulation ${vote.meetingId}" }
        val (_, policy) = scenes.policy(view)
        val counts = secrets.counts(vote, cast)
        val rule = checkNotNull(vote.rule) { "an open vote has its rule" }
        val (tally, passed) = VoteOutcomes.circular(vote.form, rule, cast, counts, electorate, policy.voting.quorumOfVotes)
        // The system closes it, whoever's ballot (or declaration, or the sweep) came last: never a voter's name.
        val result = VoteResult.of(passed.outcome, tally, null, now())
        secrets.destroy(vote, counted = true)
        val decisionId =
            decides(vote, passed.outcome, policy.outcomes)?.let { kind ->
                val circular = CircularDecision(electorate.recused, electorate.notVoting, result.closedAt, recorder)
                decisions.record(view, VoteOutcomes.decision(vote, kind, result, cast, null, false, circular))
            }
        requireUpdated(store.close(vote.id, vote.version, result, VoteState.OPEN, null, decisionId), vote.id, vote.version)
        audit.closed(vote, result, decisionId)
        notifier.result(vote)
        endIfDone(vote.meetingId)
    }

    /**
     * What a circulation's result decides: as a meeting's (the motion's outcome if carried; REJECTED for a motion saying
     * REJECT); otherwise the item is DEFERRED to the next meeting, where the type has a deferral that is not a resolution.
     */
    private fun decides(
        vote: VoteRow,
        outcome: PassOutcome,
        outcomes: List<Outcome>,
    ): OutcomeKind? =
        VoteOutcomes.decides(vote.motion, outcome)
            ?: OutcomeKind.DEFERRED.takeIf { outcomes.any { it.kind == OutcomeKind.DEFERRED && !it.resolution } }

    /** Ends the circulation [meetingId] once none of its votes is open (SCHEDULED → HELD; the release job follows). */
    private fun endIfDone(meetingId: UUID) {
        if (store.ofMeetings(listOf(meetingId), OPEN).isEmpty()) circulations.end(meetingId)
    }

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    companion object {
        /** A circulation's vote whose close failed after its last ballot (it stays open for the sweep). */
        const val CLOSE_FAILED_METRIC = "memo.voting.circulation_close.failed"
        private val log = LoggerFactory.getLogger(CircularVotes::class.java)
        private val OPEN = listOf(VoteState.OPEN, VoteState.AWAITING_CASTING_VOTE)

        /** A written consent: every eligible member consents (design §1.3); the quorum is checked beside it. */
        private val CONSENT = PassRule(threshold = PassThreshold(PassThresholdKind.UNANIMITY), base = PassBase.ELIGIBLE_IN_OFFICE)

        /** An item a circulation asks a decision on: not a standing item, and not only for discussion or information. */
        private fun forDecision(item: AgendaItemRef): Boolean =
            item.kind != AgendaItemKind.STANDING && (item.purpose == null || item.purpose == SubmissionPurpose.DECISION)
    }
}
