package com.memo.meeting

import com.memo.meeting.internal.DeclarationStore
import com.memo.meeting.internal.ItemStore
import com.memo.meeting.internal.RecusalStore
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/**
 * What the declarant intends (design E04 §1.1): leave the room for the item (the default), ask the chair, or ask the chair
 * to let them stay for the discussion without voting (STAY_NO_VOTE, ADR-0062's Phase 5 amendment).
 */
enum class DeclarationIntent { LEAVE, ASK_CHAIR, STAY_NO_VOTE }

/** Where a declaration came from (design E04 §1.1). REGISTER is reserved for a standing register (Phase 4 Q6). */
enum class DeclarationSource { SELF, ON_BEHALF, MEMO, EARLIER_MEETING, REGISTER }

/**
 * How a declaration or a ruling reached the app: IN_APP by the person themselves, SYSTEM when carried over (T3), and for
 * one recorded by someone else how it was given.
 */
enum class DeclarationHow {
    IN_APP,
    SYSTEM,
    AT_MEETING,
    IN_PERSON,
    EMAIL,
    PHONE,
    ;

    /** Whether a secretary may say it was given this way when recording it for someone. */
    val recorded: Boolean get() = this != IN_APP && this != SYSTEM
}

/**
 * Where a declaration stands (design E04 §1.2). RECUSED and AWAITING_RULING are effective: the person is recused.
 * NOT_VOTING (ADR-0062's Phase 5 amendment) keeps the papers and the discussion but not the vote, and counts for the item's
 * quorum as a recused member does.
 */
enum class DeclarationState {
    RECUSED,
    AWAITING_RULING,
    TAKING_PART,
    NOT_VOTING,
    WITHDRAWN,
    ;

    /** Recused for the rule (ADR-0062): a pending ruling withholds the papers too (fail-closed). */
    val effective: Boolean get() = this == RECUSED || this == AWAITING_RULING
}

/** The chair's ruling: the declarant must leave the room for the item, may take part, or may stay without voting. */
enum class RulingOutcome { LEAVE, TAKE_PART, STAY_NO_VOTE }

/** The chair's latest ruling on a declaration, as other modules read it. */
data class DeclarationRuling(
    val outcome: RulingOutcome,
    /** The chair or vice-chair who ruled. */
    val by: UUID?,
    /** The secretary who recorded it on the chair's behalf; null when the chair ruled in the app. */
    val onBehalfBy: UUID?,
    val how: DeclarationHow,
    val note: String?,
    val at: Instant,
)

/**
 * A declaration of interest as other modules read it (E06's minutes, design E04 §2). The [nature] is business content in
 * the declarant's words: the caller decides who may read it (the declarant and the officers, ADR-0062).
 */
data class DeclarationRef(
    val id: UUID,
    val meetingId: UUID,
    val itemId: UUID,
    val userId: UUID,
    val nature: String,
    val intent: DeclarationIntent,
    val state: DeclarationState,
    val source: DeclarationSource,
    val how: DeclarationHow,
    val declaredAt: Instant,
    /** Made while the meeting was in progress (or recorded afterwards as made in the room). */
    val atMeeting: Boolean,
    val ruling: DeclarationRuling?,
)

/**
 * Who is recused from what (ADR-0062, design E04 §1.6, §2), for E05's quorum, E06's decisions and minutes and E07's
 * actions: a person is recused from an item when they hold an effective declaration (RECUSED or AWAITING_RULING) on it or
 * on its parent, or stands in as the alternate of someone who does (ADR-0064, design E05 §1.5: the alternate is recused
 * wherever the member is). Read now, not at publication. Inside a tenant transaction; no access decision is made here.
 * Changes are told by [DeclarationChanged]; an alternate asked or released changes the answers too. Phase 5 E05 adds who
 * stays but does not vote ([notVoting]).
 */
@Component
class Recusals(
    private val store: DeclarationStore,
    private val recusals: RecusalStore,
    private val items: ItemStore,
) {
    /** Whether [userId] is recused from [itemId] (an item of the agenda, `agenda_item.id`). */
    fun isRecused(
        userId: UUID,
        itemId: UUID,
    ): Boolean = userId in recusedFrom(itemId)

    /** The people recused from [itemId]: effective declarations on it or on its parent. */
    fun recusedFrom(itemId: UUID): Set<UUID> = recusals.recusedOn(listOfNotNull(itemId, items.find(itemId)?.parentId))

    /**
     * The people who stay for the discussion of [itemId] but may not vote on it (ADR-0062 and ADR-0064 amended): a
     * NOT_VOTING declaration on it or on its parent, and the alternate standing in for such a declarant; never anyone
     * recused from it, as recusal is the stronger. They keep the papers; for the item's quorum they count as a recused
     * member does.
     */
    fun notVoting(itemId: UUID): Set<UUID> {
        val scope = listOfNotNull(itemId, items.find(itemId)?.parentId)
        return recusals.notVotingOn(scope) - recusals.recusedOn(scope)
    }

    /** The people not voting on each item of [meetingId] (as [notVoting], a sub-item inheriting its parent's), when any. */
    fun notVotingOfMeeting(meetingId: UUID): Map<UUID, Set<UUID>> {
        val declared =
            recusals
                .notVoting(meetingId)
                .groupBy({ it.first }, { it.second })
                .mapValues { it.value.toSet() }
        if (declared.isEmpty()) return emptyMap()
        val parents = items.live(meetingId).associate { it.id to it.parentId }
        val recused = ofMeeting(meetingId)
        return (parents.keys + declared.keys)
            .associateWith { item ->
                declared[item].orEmpty() + parents[item]?.let { declared[it] }.orEmpty() - recused[item].orEmpty()
            }.filterValues { it.isNotEmpty() }
    }

    /**
     * The people recused from each item of [meetingId] (the draft's items, a sub-item inheriting its parent's, and any item
     * a declaration is on), for the items with at least one.
     */
    fun ofMeeting(meetingId: UUID): Map<UUID, Set<UUID>> {
        val declared =
            recusals
                .effective(meetingId)
                .groupBy({ it.first }, { it.second })
                .mapValues { it.value.toSet() }
        if (declared.isEmpty()) return emptyMap()
        val parents = items.live(meetingId).associate { it.id to it.parentId }
        return (parents.keys + declared.keys)
            .associateWith { item -> declared[item].orEmpty() + parents[item]?.let { declared[it] }.orEmpty() }
            .filterValues { it.isNotEmpty() }
    }

    /**
     * Every item, at any meeting, that [userId] may not see in full because of a declaration (E08's register, ADR-0069):
     * their effective declarations (a pending ruling included, fail closed), those of the member they stand in for as an
     * alternate, and the sub-items of both. Read in the caller's transaction, so a declaration committed a moment ago counts.
     */
    fun itemsOf(userId: UUID): Set<UUID> = recusals.itemsOf(userId)

    /** Every declaration of [meetingId], withdrawn ones included, the oldest first (E06's minutes). */
    fun declarationsFor(meetingId: UUID): List<DeclarationRef> =
        store.ofMeeting(meetingId).map { row ->
            DeclarationRef(
                id = row.id,
                meetingId = row.meetingId,
                itemId = row.itemId,
                userId = row.userId,
                nature = row.nature,
                intent = row.intent,
                state = row.state,
                source = row.source,
                how = row.how,
                declaredAt = row.declaredAt,
                atMeeting = row.atMeeting,
                ruling = row.ruling?.let { DeclarationRuling(it.outcome, it.by, it.onBehalfBy, it.how, it.note, it.at) },
            )
        }
}
