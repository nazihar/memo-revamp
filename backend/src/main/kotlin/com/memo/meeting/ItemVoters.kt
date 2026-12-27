package com.memo.meeting

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.forum.ForumSeat
import com.memo.forum.Quorum
import com.memo.forum.QuorumPresence
import com.memo.forum.QuorumRule
import com.memo.forum.QuorumSeat
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.committee
import com.memo.meeting.internal.ofCommittee
import com.memo.meeting.internal.quorum.LiveQuorum
import com.memo.meeting.internal.quorum.PresenceBuilder
import com.memo.meeting.internal.quorum.QuorumAt
import org.springframework.stereotype.Component
import java.time.Clock
import java.util.UUID

/** A roster seat in office on the meeting's date, as E05's votes read it: its holder, its alternate, whether it votes. */
data class VoterSeat(
    val memberId: UUID,
    val holderId: UUID,
    val role: ForumRole,
    val voting: Boolean,
    /** The seat's alternate on the roster (ADR-0064); null when it has none. */
    val alternateId: UUID?,
)

/**
 * A seat filled now for the item (ADR-0064's presence, design E05 §1.7): by its holder or by the alternate standing in,
 * the holder recused from the item or staying without a vote on it (an alternate never fills a seat whose holder is
 * either).
 */
data class FilledSeat(
    val memberId: UUID,
    /** The person counted for the seat: the holder or the alternate. */
    val userId: UUID,
    val byAlternate: Boolean,
    val remote: Boolean,
    val recused: Boolean,
    val notVoting: Boolean,
)

/**
 * Who may vote on an item now (Phase 5 E05, design §1.2), as the live quorum sees the meeting: the roster on the meeting's
 * date, the seats filled for the item (people stepped out of it fill none), the people recused from it and those staying
 * without a vote (none of them recused), and whether the item is quorate. The voting module decides eligibility from it.
 * For a circulation (T7) the roster is the one in office today, every seat is filled by its holder (no alternates), and
 * [quorate] says whether the seats that may vote would form a quorum, all of them present ([quorumRule] over
 * [quorumSeats], as a written consent is checked).
 */
data class ItemElectorate(
    val meetingId: UUID,
    val itemId: UUID,
    val roster: List<VoterSeat>,
    val filled: List<FilledSeat>,
    /** Present now but out of the room for the item. */
    val steppedOut: Set<UUID>,
    val recused: Set<UUID>,
    val notVoting: Set<UUID>,
    val quorate: Boolean,
    val needed: Int,
    val present: Int,
    /** The pinned type version's quorum rule, and the roster as it counts seats (a written consent's check, T7). */
    val quorumRule: QuorumRule = QuorumRule(),
    val quorumSeats: List<QuorumSeat> = emptyList(),
)

/**
 * The electorate of an item now (Phase 5 E05 T3) for the voting module, from the register, the roster and the recusals
 * exactly as `GET …/quorum?itemId=` evaluates them ([LiveQuorum]); for a circulation (T7), the seats in office today, each
 * held by its holder, less those recused from the item or staying without a vote ([circulation]). Inside a tenant
 * transaction; no access decision is made here. Null when there is no such meeting.
 */
@Component
class ItemVoters(
    private val meetings: MeetingStore,
    private val live: LiveQuorum,
    private val directory: ForumDirectory,
    private val recusals: Recusals,
    private val clock: Clock,
) {
    fun now(
        meetingId: UUID,
        itemId: UUID,
    ): ItemElectorate? {
        val meeting = meetings.ofCommittee(meetingId) ?: return null
        return when (meeting.kind) {
            MeetingKind.CIRCULATION -> circulation(meeting, itemId)

            // A review room has no electorate (Phase 5 E09): nobody votes in it.
            MeetingKind.REVIEW -> null

            else -> inRoom(meeting, itemId)
        }
    }

    /**
     * The electorates of [itemIds] of [meetingId] now, as [now] answers each, read in a fixed number of statements
     * whatever the number of items (review S7): the meeting, its rule, roster and register once, and the recusals and
     * those staying without a vote for all its items in one read each. Empty when there is no such meeting.
     */
    fun nowAll(
        meetingId: UUID,
        itemIds: Collection<UUID>,
    ): Map<UUID, ItemElectorate> {
        val meeting = meetings.ofCommittee(meetingId)?.takeIf { itemIds.isNotEmpty() } ?: return emptyMap()
        val recused = recusals.ofMeeting(meeting.id)
        val notVoting = recusals.notVotingOfMeeting(meeting.id)
        val items = itemIds.distinct()
        return if (meeting.kind == MeetingKind.CIRCULATION) {
            val on = minOf(clock.instant(), meeting.endsAt).atZone(meeting.zone).toLocalDate()
            val roster = directory.membersOn(meeting.committee.forumId, on)
            val rule = live.rule(meeting)
            items.associateWith { circulation(meeting, it, roster, rule, recused[it].orEmpty(), notVoting[it].orEmpty()) }
        } else {
            val quorum = live.evaluateItems(meeting, items, recused, notVoting)
            items.associateWith { electorate(meeting, it, checkNotNull(quorum[it])) }
        }
    }

    /** A meeting's item: its live quorum's roster and seats (ADR-0064). */
    private fun inRoom(
        meeting: MeetingRow,
        itemId: UUID,
    ): ItemElectorate = electorate(meeting, itemId, live.evaluate(meeting, null, itemId))

    private fun electorate(
        meeting: MeetingRow,
        itemId: UUID,
        quorum: QuorumAt,
    ): ItemElectorate =
        ItemElectorate(
            meetingId = meeting.id,
            itemId = itemId,
            roster = quorum.roster.map { VoterSeat(it.memberId, it.userId, it.role, it.voting, it.alternateUserId) },
            filled = quorum.seats.map { FilledSeat(it.memberId, it.userId, it.byAlternate, it.remote, it.recused, it.notVoting) },
            steppedOut = quorum.steppedOut,
            recused = quorum.recused,
            notVoting = quorum.notVoting,
            quorate = quorum.result.quorate,
            needed = quorum.result.needed,
            present = quorum.result.present,
            quorumRule = quorum.rule,
            quorumSeats = PresenceBuilder.seats(quorum.roster),
        )

    /**
     * A circulation's item (design §1.2): the voting seats in office today (up to its deadline's day), held by their holders
     * only, no alternate standing in; the people recused from the item or staying without a vote, as in a meeting. Quorate
     * when the seats that may vote, all present, would form a quorum under the pinned type version's rule.
     */
    private fun circulation(
        meeting: MeetingRow,
        itemId: UUID,
    ): ItemElectorate {
        val on = minOf(clock.instant(), meeting.endsAt).atZone(meeting.zone).toLocalDate()
        return circulation(
            meeting,
            itemId,
            directory.membersOn(meeting.committee.forumId, on),
            live.rule(meeting),
            recusals.recusedFrom(itemId),
            recusals.notVoting(itemId),
        )
    }

    private fun circulation(
        meeting: MeetingRow,
        itemId: UUID,
        roster: List<ForumSeat>,
        rule: QuorumRule,
        recused: Set<UUID>,
        notVoting: Set<UUID>,
    ): ItemElectorate {
        val seats = PresenceBuilder.seats(roster)
        val eligible = roster.filter { it.voting && it.userId !in recused && it.userId !in notVoting }.map { it.memberId }.toSet()
        val result = Quorum.evaluate(rule, seats, eligible.associateWith { QuorumPresence() })
        return ItemElectorate(
            meetingId = meeting.id,
            itemId = itemId,
            roster = roster.map { VoterSeat(it.memberId, it.userId, it.role, it.voting, null) },
            filled = roster.map { FilledSeat(it.memberId, it.userId, false, true, it.userId in recused, it.userId in notVoting) },
            steppedOut = emptySet(),
            recused = recused,
            notVoting = notVoting,
            quorate = result.quorate,
            needed = result.needed,
            present = result.present,
            quorumRule = rule,
            quorumSeats = seats,
        )
    }
}

/**
 * The E05 hooks in the meeting module (design E05 §2): an item with a vote being prepared, open or waiting for the chair's
 * casting vote is not removed from the agenda, and a meeting with a vote open or waiting is not ended (409 `VOTE_OPEN`, the
 * lead's decision on T3). The voting module implements it; without it no item has a vote.
 */
interface ItemVotes {
    /** Those of [itemIds] with an active vote. */
    fun activeOn(itemIds: Collection<UUID>): Set<UUID>

    /** The items of [meetingId] with a vote open or waiting for the chair's casting vote. */
    fun openIn(meetingId: UUID): Set<UUID>

    /**
     * The items of the circulation [meetingId] whose open secret ballot fewer than three may vote on (threat I5): its
     * circulate answer warns `FEW_VOTERS` on each, as opening such a vote in a meeting does.
     */
    fun fewVoters(meetingId: UUID): Set<UUID> = emptySet()
}

/** No item has a vote: the rule before E05. Not a bean; the meeting module falls back on it when no module provides one. */
object NoItemVotes : ItemVotes {
    override fun activeOn(itemIds: Collection<UUID>): Set<UUID> = emptySet()

    override fun openIn(meetingId: UUID): Set<UUID> = emptySet()
}
