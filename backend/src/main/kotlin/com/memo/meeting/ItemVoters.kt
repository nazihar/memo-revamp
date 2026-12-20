package com.memo.meeting

import com.memo.forum.ForumRole
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.quorum.LiveQuorum
import org.springframework.stereotype.Component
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
)

/**
 * The electorate of an item now (Phase 5 E05 T3) for the voting module, from the register, the roster and the recusals
 * exactly as `GET …/quorum?itemId=` evaluates them ([LiveQuorum]). Inside a tenant transaction; no access decision is made
 * here. Null when there is no such meeting.
 */
@Component
class ItemVoters(
    private val meetings: MeetingStore,
    private val live: LiveQuorum,
) {
    fun now(
        meetingId: UUID,
        itemId: UUID,
    ): ItemElectorate? {
        val meeting = meetings.find(meetingId) ?: return null
        val quorum = live.evaluate(meeting, null, itemId)
        return ItemElectorate(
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
}

/** No item has a vote: the rule before E05. Not a bean; the meeting module falls back on it when no module provides one. */
object NoItemVotes : ItemVotes {
    override fun activeOn(itemIds: Collection<UUID>): Set<UUID> = emptySet()

    override fun openIn(meetingId: UUID): Set<UUID> = emptySet()
}
