package com.memo.voting.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.common.web.refuseIf
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.VotingPolicy
import com.memo.meeting.ItemElectorate
import com.memo.meeting.ItemVoters
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingRef
import com.memo.meeting.MeetingStatus
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Meetings
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What "Remind now" did: how many people it reminded, and when. */
data class Nudged(
    val reminded: Int,
    val at: Instant,
)

/**
 * A circulation's reminders (design §8, T7), to the members who may vote and have not, never to a recused one:
 *  - before the deadline ([due], by the sweep): the pinned type version's `reminderHours` before it (0: none), once per
 *    vote and person (`voting_reminder`'s DEADLINE key), and one VOTE_REMINDER per person and circulation;
 *  - "Remind now" ([nudge]): a secretary of the committee or `forums.manage`, at most once an hour per circulation.
 * Each is audited as `circulation.reminded` with the number reminded, never who. Inside a tenant transaction.
 */
@Component
class CircularReminders(
    private val circulation: CirculationStore,
    private val store: VoteStore,
    private val ballots: BallotStore,
    private val voters: ItemVoters,
    private val meetings: Meetings,
    private val viewers: MeetingViewers,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val notifier: VoteNotifier,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    /**
     * Sends the deadline reminders due at [now]; how many circulations had any sent. Set-based (review S7): the votes closing
     * within the longest window and not reminded yet in one query, their meetings in one, each committee type's
     * `reminderHours` once, the window applied before any per-vote read; then, for the circulations inside it, the
     * electorates per circulation and the ballots in one read each, and one multi-row insert per vote.
     */
    fun due(now: Instant): Int {
        val closing = circulation.closing(now, now.plus(MAX_AHEAD), BATCH)
        val byType = HashMap<Pair<UUID, Int>, Int>()
        val inWindow =
            meetings.findAll(closing.map { it.meetingId }.toSet()).filter { meeting ->
                val h = byType.getOrPut(meeting.forumId to meeting.typeVersion) { hours(meeting) }
                h > 0 && !meeting.endsAt.minus(Duration.ofHours(h.toLong())).isAfter(now)
            }
        if (inWindow.isEmpty()) return 0
        val votes = closing.groupBy { it.meetingId }
        val cast = ballots.ofVotes(inWindow.flatMap { m -> votes[m.id].orEmpty().map { it.id } }).groupBy { it.voteId }
        return inWindow.count { meeting ->
            val own = votes[meeting.id].orEmpty()
            val electorates = voters.nowAll(meeting.id, own.map { it.itemId })
            val reminded =
                own
                    .flatMap { vote ->
                        val electorate = electorates[vote.itemId] ?: return@flatMap emptySet()
                        circulation.remind(vote.id, waiting(electorate, cast[vote.id].orEmpty()), ReminderKind.DEADLINE, now)
                    }.toSet()
            tell(meeting, reminded, ReminderKind.DEADLINE)
        }
    }

    /**
     * "Remind now" on the circulation [meetingId]: 404 unseen, 403 for anyone who does not run it, 409 `NOT_CIRCULATION`,
     * 409 `WRONG_STATE` unless it is out, 409 `REMINDED_RECENTLY` within an hour of the last one. The votes on items the
     * secretary is recused from are left out: nobody is reminded of them by this one, nor counted in the answer.
     */
    fun nudge(meetingId: UUID): Nudged {
        val view = viewers.of(meetingId)
        if (!view.manages) throw ForbiddenException(Permission.FORUMS_MANAGE)
        val meeting = checkNotNull(meetings.locked(meetingId)) { "meeting $meetingId" }
        refuseIf(meeting.kind != MeetingKind.CIRCULATION, "NOT_CIRCULATION") { "Only a circulation's voters are reminded." }
        refuseIf(meeting.status != MeetingStatus.SCHEDULED, "WRONG_STATE") { "The circulation is not out for votes." }
        // A secretary recused from an item learns nothing of its vote (threat I7): not even how many it would remind.
        val open = store.ofMeetings(listOf(meetingId), listOf(VoteState.OPEN)).filter { it.itemId !in view.recused }
        val at = now()
        val last = circulation.lastNudge(open.map { it.id })
        refuseIf(last != null && last.plus(NUDGE_EVERY).isAfter(at), "REMINDED_RECENTLY") {
            "The voters were reminded less than an hour ago."
        }
        val reminded = open.flatMap { circulation.remind(it.id, waiting(it), ReminderKind.NUDGE, at) }.toSet()
        tell(meeting, reminded, ReminderKind.NUDGE)
        return Nudged(reminded.size, at)
    }

    /** The members who may vote on [vote] and have not: its seats in office not yet voted, by their holders. */
    private fun waiting(vote: VoteRow): Set<UUID> = waiting(voters.of(vote), ballots.ofVote(vote.id))

    /** The members of [electorate] who have not voted: its seats in office without a ballot in [cast], by their holders. */
    private fun waiting(
        electorate: ItemElectorate,
        cast: List<BallotRow>,
    ): Set<UUID> {
        val voted = cast.map { it.seatMemberId }.toSet()
        val seats = Eligibility.seatsInOffice(electorate) - voted
        return electorate.roster
            .filter { it.memberId in seats }
            .map { it.holderId }
            .toSet()
    }

    private fun tell(
        meeting: MeetingRef,
        people: Set<UUID>,
        kind: ReminderKind,
    ): Boolean {
        if (people.isEmpty()) return false
        notifier.circulation(meeting, people, VoteNotifier.Ask.REMINDER)
        audit.record(
            "circulation.reminded",
            CIRCULATION_OBJECT,
            meeting.id.toString(),
            after = mapOf("reminded" to people.size, "kind" to kind.name),
        )
        return true
    }

    /** The pinned type version's `reminderHours`; the default when the committee or version is gone. */
    private fun hours(meeting: MeetingRef): Int =
        directory
            .forum(meeting.forumId)
            ?.let { policies.version(it.typeId, meeting.typeVersion) }
            ?.voting
            ?.reminderHours ?: VotingPolicy.DEFAULT_REMINDER_HOURS

    private fun now(): Instant = clock.instant().truncatedTo(ChronoUnit.MICROS)

    companion object {
        /** The longest `reminderHours` (a week): votes closing later are not looked at. */
        val MAX_AHEAD: Duration = Duration.ofHours(VotingPolicy.MAX_REMINDER_HOURS.toLong())

        /** "Remind now" at most once an hour per circulation. */
        val NUDGE_EVERY: Duration = Duration.ofHours(1)

        const val BATCH = 500
        const val CIRCULATION_OBJECT = "meeting"
    }
}
