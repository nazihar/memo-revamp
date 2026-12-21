package com.memo.voting.internal

import com.memo.meeting.ItemVoters
import com.memo.meeting.ItemVotes
import com.memo.minutes.OpenVotes
import org.springframework.stereotype.Component
import java.util.UUID

/** The minutes module's [OpenVotes] port (design §2): a decision is not recorded by hand while the item's vote is open. */
@Component
class StoredOpenVotes(
    private val store: VoteStore,
) : OpenVotes {
    override fun openOn(itemIds: Collection<UUID>): Set<UUID> =
        store.onItems(itemIds, listOf(VoteState.OPEN, VoteState.AWAITING_CASTING_VOTE)).map { it.itemId }.toSet()
}

/**
 * The meeting module's [ItemVotes] port (design §2): an item with an active vote is not removed from the agenda, and a
 * meeting with an open vote is not ended (T4).
 */
@Component
class StoredItemVotes(
    private val store: VoteStore,
    private val voters: ItemVoters,
) : ItemVotes {
    override fun activeOn(itemIds: Collection<UUID>): Set<UUID> =
        store.onItems(itemIds, VoteState.entries.filter { it.active }).map { it.itemId }.toSet()

    override fun openIn(meetingId: UUID): Set<UUID> =
        store.ofMeetings(listOf(meetingId), listOf(VoteState.OPEN, VoteState.AWAITING_CASTING_VOTE)).map { it.itemId }.toSet()

    override fun fewVoters(meetingId: UUID): Set<UUID> =
        store
            .ofMeetings(listOf(meetingId), listOf(VoteState.OPEN))
            .filter {
                it.kind == VoteKind.CIRCULATION &&
                    Eligibility.fewForSecret(
                        it.motion,
                        Eligibility.seatsInOffice(voters.of(it)).size,
                    )
            }.map { it.itemId }
            .toSet()
}
