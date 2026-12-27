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
    private val audience: AudienceStore,
    private val notifier: MemoMeetingNotifier,
    private val audit: AuditLog,
) {
    /** After [meeting]'s people or memos changed: lets in, or asks for, whoever is new to a memo on its agenda. */
    fun follow(meeting: MeetingRow) {
        if (!meeting.open || AgendaChanges.of(meeting.status) == AgendaChanges.NONE) return
        val rows = store.ofMeetings(listOf(meeting.id)).values
        if (rows.isEmpty()) return
        val people = audience.audience(meeting.id).map { it.userId }.toSet()
        val known = store.people(rows.map { it.itemId })
        rows.forEach { row -> follow(meeting, row, people - known[row.itemId].orEmpty().map { it.userId }.toSet()) }
    }

    private fun follow(
        meeting: MeetingRow,
        row: ItemMemoRow,
        newcomers: Set<UUID>,
    ) {
        val stand = memos.audience(row.memoId, newcomers)
        val missing = newcomers - stand.readers - stand.uncleared
        if (missing.isEmpty()) return
        val me = actorOrNull()
        val held = memos.forAgenda(row.memoId)
        // Whoever adds a memo reads it, by a unit grant too: they need nobody's yes for themselves.
        val own = missing.filter { it == me && held != null }.toSet()
        val allowed = if (held?.mayShare == true) missing else own
        val asked = missing - allowed
        store.ask(row.itemId, allowed, me, allowed = true)
        store.ask(row.itemId, asked, me, allowed = false)
        if (held?.mayShare == true) record("memo.meeting.allowed", row, allowed)
        if (asked.isNotEmpty()) {
            record("memo.meeting.asked", row, asked)
            notifier.asked(meeting, row.memoId, memos.sharers(row.memoId))
        }
    }

    /** The memos on [meeting]'s agenda whose sharers would be asked if the actor invited [user] now. */
    fun toAsk(
        meeting: MeetingRow,
        user: UUID,
    ): List<UUID> =
        store
            .ofMeetings(listOf(meeting.id))
            .values
            .filter { it.withdrawnAt == null }
            .map { it.memoId }
            .distinct()
            .filter { memo ->
                val stand = memos.audience(memo, listOf(user))
                user !in stand.readers + stand.uncleared && memos.forAgenda(memo)?.mayShare != true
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
                user in stand.readers || (letIn && user !in stand.uncleared)
            }.map { it.id }
            .toSet()
    }

    /** How [meeting]'s people stand to each of [rows]. */
    fun people(
        meeting: MeetingRow,
        rows: Collection<ItemMemoRow>,
    ): Map<UUID, ItemMemoPeople> {
        val here = audience.audience(meeting.id).map { it.userId }.toSet()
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
                    reading = here - closed - setOfNotNull(meeting.organiserId),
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
