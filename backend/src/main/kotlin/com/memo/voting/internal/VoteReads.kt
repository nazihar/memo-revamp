package com.memo.voting.internal

import com.memo.common.web.Cursors
import com.memo.meeting.ItemElectorate
import com.memo.meeting.ItemVoters
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Meetings
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * Votes as each person may see them (design §3, §4): the vote with the viewer's standing, its progress while open (names for
 * the officers only, never a choice: threat I4), its result after close; a meeting's votes; and the open votes waiting for
 * the viewer. Reading is [VoteScenes.readable]'s rule (404 to the recused). Inside a tenant transaction.
 */
@Service
class VoteReads(
    private val scenes: VoteScenes,
    private val ballots: BallotStore,
    private val store: VoteStore,
    private val voters: ItemVoters,
    private val viewers: MeetingViewers,
    private val meetings: Meetings,
    private val clock: Clock,
) {
    /** [voteId] for the viewer, with [warnings] from the change that answers it. */
    fun vote(
        voteId: UUID,
        warnings: List<String> = emptyList(),
    ): VoteResponse {
        val scene = scenes.readable(voteId)
        val vote = scene.vote
        val cast = ballots.ofVote(voteId)
        val electorate = if (vote.state.active) voters.now(vote.meetingId, vote.itemId) else null
        val officer = scene.view.officer
        val chair = electorate?.takeIf { vote.state == VoteState.AWAITING_CASTING_VOTE }?.let(VoteOutcomes::presiding)
        return VoteResponse(
            id = vote.id,
            meetingId = vote.meetingId,
            itemId = vote.itemId,
            forumId = vote.forumId,
            kind = vote.kind,
            form = vote.form,
            state = vote.state,
            motionText = vote.motion.text,
            carriedOutcome = vote.motion.carriedOutcome,
            conditions = vote.motion.conditions,
            validUntil = vote.motion.validUntil,
            notCarried = vote.motion.notCarried,
            secret = vote.motion.secret,
            rule = vote.rule,
            preparedAt = vote.preparedAt,
            openedAt = vote.openedAt,
            deadlineAt = vote.deadlineAt,
            progress = electorate?.let { progress(vote, cast, it, officer) },
            result = result(vote, cast),
            tie =
                vote.tally?.takeIf { vote.state == VoteState.AWAITING_CASTING_VOTE }?.let {
                    VoteTieResponse(
                        it.votesFor,
                        it.votesAgainst,
                        it.votesAbstain,
                        it.base,
                        it.needed,
                        chair,
                        chair?.let { id -> electorate.roster.firstOrNull { seat -> seat.holderId == id }?.role },
                    )
                },
            cancelled =
                vote.cancel?.let {
                    VoteCancelResponse(
                        it.kind,
                        it.at,
                        it.reason.takeIf { officer },
                        it.declarant.takeIf { officer },
                    )
                },
            me = me(scene.view.userId, vote, cast, electorate).copy(casting = chair != null && chair == scene.view.userId),
            warnings = warnings,
            version = vote.version,
        )
    }

    /** The votes of [meetingId] on the items the viewer reads and is not recused from, oldest first. */
    fun meetingVotes(meetingId: UUID): MeetingVotesResponse {
        val view = viewers.of(meetingId)
        val votes = store.ofMeetings(listOf(meetingId)).filter { scenes.reads(view, it.itemId) }
        val counts = ballots.ofVotes(votes.filter { it.state.open }.map { it.id }).groupingBy { it.voteId }.eachCount()
        return MeetingVotesResponse(
            votes.map {
                MeetingVoteLine(
                    id = it.id,
                    itemId = it.itemId,
                    state = it.state,
                    result = it.result?.outcome,
                    voted = if (it.state.open) counts[it.id] ?: 0 else null,
                    version = it.version,
                )
            },
        )
    }

    /**
     * The open votes the viewer may cast now (design §3 "Votes waiting for you"): in meetings in progress and circulations
     * out before their deadline, on items they read, where they are eligible and neither they nor anyone for their seat has
     * voted; most pressing first (a meeting's vote by its opening, a circulation's by its deadline), then id, after [cursor].
     */
    fun mine(
        cursor: String?,
        limit: Int,
    ): MyVotesResponse {
        val me = actor()
        val after = cursor?.let(Cursors::decode)
        val now = clock.instant()
        // Review S7: the live meetings only (in the query), the votes the viewer already cast dropped before any
        // electorate is read, and the electorates read once per meeting for all its open votes.
        val live = meetings.liveMeetingsOf(me).map { it.id }
        val open = store.ofMeetings(live, listOf(VoteState.OPEN)).filter { it.deadlineAt?.isAfter(now) != false }
        val cast = ballots.ofVotes(open.map { it.id }).groupBy { it.voteId }
        val readable =
            open
                .filter { vote -> cast[vote.id].orEmpty().none { it.userId == me } }
                .groupBy { it.meetingId }
                .flatMap { (meetingId, votes) ->
                    val view = viewers.find(meetingId) ?: return@flatMap emptyList()
                    votes.filter { scenes.reads(view, it.itemId) }
                }
        val electorates =
            readable
                .groupBy { it.meetingId }
                .flatMap { (meetingId, votes) ->
                    voters.nowAll(meetingId, votes.map { it.itemId }).map { (item, electorate) -> (meetingId to item) to electorate }
                }.toMap()
        val waiting =
            readable
                .filter { vote -> waits(me, cast[vote.id].orEmpty(), electorates[vote.meetingId to vote.itemId]) }
                .sortedWith(compareBy({ pressing(it) }, { it.id }))
                .filter { after == null || pressing(it) > after.first || (pressing(it) == after.first && it.id > after.second) }
        val page = waiting.take(limit)
        return MyVotesResponse(
            page.map { MyVoteLine(it.id, it.kind, it.form, it.forumId, it.meetingId, it.itemId, checkNotNull(it.openedAt), it.deadlineAt) },
            page.lastOrNull()?.takeIf { waiting.size > limit }?.let { Cursors.encode(pressing(it), it.id) },
        )
    }

    /** Whether [me] may cast a ballot now on the vote [cast] was cast on, its item's [electorate] read. */
    private fun waits(
        me: UUID,
        cast: List<BallotRow>,
        electorate: ItemElectorate?,
    ): Boolean {
        if (cast.any { it.userId == me }) return false
        val seat = electorate?.let { Eligibility.of(me, it).seat }
        return seat != null && cast.none { it.seatMemberId == seat }
    }

    /** When [vote] presses: a circulation's deadline, a meeting's opening. */
    private fun pressing(vote: VoteRow): Instant = vote.deadlineAt ?: checkNotNull(vote.openedAt)

    private fun me(
        me: UUID,
        vote: VoteRow,
        cast: List<BallotRow>,
        electorate: ItemElectorate?,
    ): VoteMeResponse {
        val standing = electorate?.let { Eligibility.of(me, it) }
        val mine = cast.firstOrNull { it.userId == me }
        val seatVoted = standing?.seat?.let { seat -> cast.any { it.seatMemberId == seat } } ?: false
        return VoteMeResponse(
            eligible = vote.state == VoteState.OPEN && standing?.eligible == true && !seatVoted && mine == null,
            reason = standing?.reason,
            seatVoted = seatVoted || mine != null,
            ballot =
                mine?.let {
                    MyBallotResponse(it.choice.takeIf { !vote.motion.secret }, it.castAt, it.how, it.forUserId, it.recordedBy)
                },
        )
    }

    /**
     * How many have voted, of the seats that may vote now plus every seat that voted; for [officer]s, who (never how) and who
     * may not vote now and why (board B2).
     */
    private fun progress(
        vote: VoteRow,
        cast: List<BallotRow>,
        electorate: ItemElectorate,
        officer: Boolean,
    ): VoteProgressResponse {
        val votedSeats = cast.map { it.seatMemberId }.toSet()
        val waiting = electorate.filled.filter { it.memberId in Eligibility.seatsNow(electorate) && it.memberId !in votedSeats }
        val voters =
            cast.map { VoterResponse(it.userId, it.forUserId, true, it.castAt) } +
                waiting.map { seat ->
                    val holder = electorate.roster.first { it.memberId == seat.memberId }.holderId
                    VoterResponse(seat.userId, holder.takeIf { seat.byAlternate }, false, null)
                }
        val counted = cast.map { it.userId }.toSet() + waiting.map { it.userId }
        val people = electorate.roster.filter { it.voting }.map { it.holderId } + electorate.recused + electorate.notVoting
        val excluded =
            people
                .distinct()
                .filter { it !in counted && cast.none { ballot -> ballot.forUserId == it } }
                .mapNotNull { person -> Eligibility.of(person, electorate).reason?.let { ExcludedResponse(person, it) } }
        return VoteProgressResponse(
            voted = cast.size,
            of = votedSeats.size + waiting.size,
            voters = voters.takeIf { officer && vote.state != VoteState.PREPARED },
            excluded = excluded.takeIf { officer },
        )
    }

    /** The result after close, with the names per choice of an open ballot. */
    private fun result(
        vote: VoteRow,
        cast: List<BallotRow>,
    ): VoteResultResponse? {
        val result = vote.result ?: return null
        return VoteResultResponse(
            outcome = result.outcome,
            votesFor = result.votesFor,
            votesAgainst = result.votesAgainst,
            votesAbstain = result.votesAbstain,
            base = result.base,
            needed = result.needed,
            tie = result.tie,
            eligible = result.eligible.size,
            ballots =
                cast
                    .takeIf { !vote.motion.secret }
                    ?.mapNotNull { ballot -> ballot.choice?.let { ResultBallotResponse(ballot.userId, ballot.forUserId, it) } },
            closedAt = result.closedAt,
            casting = result.casting,
            decisionId = vote.decisionId,
        )
    }
}
