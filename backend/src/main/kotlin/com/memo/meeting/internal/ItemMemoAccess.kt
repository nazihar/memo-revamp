package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.memo.MemoAtMeetings
import com.memo.memo.MemoReaders
import org.springframework.stereotype.Component
import java.util.UUID

/** How the people of a meeting stand to the memo on one of its items today. */
data class ItemMemoPeople(
    /** Asked for and not answered; those who can read the memo by now are left out. */
    val waiting: Set<UUID>,
    val refused: Set<UUID>,
    /** Below the memo's level: nobody can let them in. */
    val uncleared: Set<UUID>,
    /** They read its papers; without the organiser. */
    val reading: Set<UUID>,
)

/**
 * Who of a meeting may read the memo on an item (ADR-0086). Someone who already reads the memo needs nothing. For the others
 * its author, a co-author or an approver decides: at once when the person adding the memo, or inviting them, is one of
 * those; otherwise they are asked, and the first answer counts. An answer covers the people it named, so someone invited
 * later is asked for on their own. Inside a tenant transaction.
 */
@Component
class ItemMemoAccess(
    private val store: ItemMemoStore,
    private val memos: MemoAtMeetings,
    private val people: AgendaPeople,
    private val notifier: MemoMeetingNotifier,
    private val audit: AuditLog,
) {
    /** The memo was just put on item [itemId] of [meeting]: what was answered before about it stands, the rest is new. */
    fun placed(
        meeting: MeetingRow,
        itemId: UUID,
    ) {
        store.inherit(itemId)
        val here = people.audienceOf(meeting.id)
        follow(meeting, checkNotNull(store.ofItems(listOf(itemId))[itemId]), here, chosen = here)
    }

    /**
     * After [meeting]'s people or agenda changed: asks for whoever is new to a memo on it. Those just [invited] by someone
     * who may share the memo are let in at once; nobody else is by a change that was not about them.
     */
    fun follow(
        meeting: MeetingRow,
        invited: Set<UUID> = emptySet(),
    ) {
        if (!meeting.open || AgendaChanges.of(meeting.status) == AgendaChanges.NONE) return
        val rows = store.ofMeetings(listOf(meeting.id)).values
        if (rows.isEmpty()) return
        val here = people.audienceOf(meeting.id)
        rows.forEach { row -> follow(meeting, row, here, invited) }
    }

    private fun follow(
        meeting: MeetingRow,
        row: ItemMemoRow,
        here: Set<UUID>,
        chosen: Set<UUID>,
    ) {
        val known = store.people(listOf(row.itemId))[row.itemId].orEmpty().associateBy { it.userId }
        // Someone asked for before and still waiting is let in when a person who may share the memo adds it again.
        val open = here.filter { known[it] == null || (it in chosen && known[it]?.state == MemoConsent.ASKED) }.toSet()
        if (open.isEmpty()) return
        val stand = memos.audience(row.memoId, open)
        val me = actorOrNull()
        val held = memos.forAgenda(row.memoId)
        // Whoever reads it by a unit grant needs nobody's yes for as long as they hold it.
        val missing = open - stand.readers - stand.uncleared - setOfNotNull(me.takeIf { held != null })
        val allowed = if (held?.mayShare == true) missing.intersect(chosen) else emptySet()
        val asked = missing - allowed - known.keys
        store.ask(row.itemId, allowed - known.keys, me, allowed = true)
        store.ask(row.itemId, asked, me, allowed = false)
        if (allowed.isNotEmpty()) {
            store.answer(row.itemId, allowed.intersect(known.keys), checkNotNull(me), MemoConsent.ALLOWED)
            record("memo.meeting.allowed", row, allowed)
        }
        if (asked.isNotEmpty()) {
            record("memo.meeting.asked", row, asked)
            notifier.asked(meeting, row.memoId, memos.sharers(row.memoId))
        }
    }

    /** Whether someone at [meeting] may not read the memo on [row]. */
    fun closedToSome(
        meeting: MeetingRow,
        row: ItemMemoRow,
    ): Boolean {
        val here = people.audienceOf(meeting.id)
        val stand = memos.audience(row.memoId, here)
        val letIn =
            store
                .people(listOf(row.itemId))[row.itemId]
                .orEmpty()
                .filter { it.state == MemoConsent.ALLOWED }
                .map { it.userId }
        return (here - stand.readers - (letIn - stand.uncleared).toSet()).isNotEmpty()
    }

    /** The memos on [meeting]'s agenda whose sharers would be asked if the actor invited [user] now. */
    fun toAsk(
        meeting: MeetingRow,
        user: UUID,
    ): List<ItemMemoRow> =
        store
            .ofMeetings(listOf(meeting.id))
            .values
            .filter { it.withdrawnAt == null }
            .distinctBy { it.memoId }
            .filter { row ->
                val stand = memos.audience(row.memoId, listOf(user))
                user !in stand.readers + stand.uncleared && memos.forAgenda(row.memoId)?.mayShare != true
            }

    /** Those of [items] with a memo that [user] neither reads nor was let in to. */
    fun closedTo(
        user: UUID,
        items: List<ItemRow>,
    ): Set<UUID> {
        val carried = items.filter { it.memoId != null && it.submissionId == null }
        val known = store.people(carried.map { it.id })
        return carried
            .filterNot { item ->
                val stand = memos.audience(checkNotNull(item.memoId), listOf(user))
                val letIn = known[item.id].orEmpty().any { it.userId == user && it.state == MemoConsent.ALLOWED }
                user in stand.readers || (letIn && user !in stand.uncleared) || holds(user, item.memoId)
            }.map { it.id }
            .toSet()
    }

    /** Whether [user] reads the memo on [row], or was let in to it. */
    fun openTo(
        user: UUID,
        row: ItemMemoRow,
    ): Boolean {
        val stand = memos.audience(row.memoId, listOf(user))
        val letIn = store.people(listOf(row.itemId))[row.itemId].orEmpty().any { it.userId == user && it.state == MemoConsent.ALLOWED }
        return user in stand.readers || (letIn && user !in stand.uncleared) || holds(user, row.memoId)
    }

    /** The actor reads the memo by a unit grant too, which is known for them alone. */
    private fun holds(
        user: UUID,
        memoId: UUID,
    ): Boolean = user == actorOrNull() && memos.forAgenda(memoId) != null

    /** How [meeting]'s people stand to each of [rows]. */
    fun people(
        meeting: MeetingRow,
        rows: Collection<ItemMemoRow>,
    ): Map<UUID, ItemMemoPeople> {
        val here = people.audienceOf(meeting.id)
        val told = people.reached(meeting)
        val known = store.people(rows.map { it.itemId })
        return rows.associate { row ->
            val stand = memos.audience(row.memoId, here)
            val others = known[row.itemId].orEmpty().filter { it.userId in here && it.userId !in stand.readers + stand.uncleared }
            val closed = others.of(MemoConsent.ASKED) + others.of(MemoConsent.REFUSED) + stand.uncleared
            row.itemId to
                ItemMemoPeople(
                    waiting = others.of(MemoConsent.ASKED),
                    refused = others.of(MemoConsent.REFUSED),
                    uncleared = stand.uncleared,
                    reading = told - closed - setOfNotNull(meeting.organiserId),
                )
        }
    }

    /** On the memo, whose record keeps who let whom read its papers; nothing of the meeting but its id. */
    fun record(
        action: String,
        row: ItemMemoRow,
        users: Set<UUID>,
    ) = audit.record(
        action,
        MemoReaders.SUBJECT_TYPE,
        row.memoId.toString(),
        after =
            mapOf(
                "meetingId" to row.meetingId.toString(),
                "itemId" to row.itemId.toString(),
                "users" to users.map(UUID::toString).sorted(),
            ),
    )

    private fun List<ItemMemoPerson>.of(state: MemoConsent): Set<UUID> = filter { it.state == state }.map { it.userId }.toSet()
}
