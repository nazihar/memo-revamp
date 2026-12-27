package com.memo.meeting.internal.formal

import com.memo.common.id.IdGenerator
import com.memo.forum.CommitteeMemos
import com.memo.forum.SubmissionPlacements
import com.memo.forum.SubmissionStatus
import com.memo.meeting.internal.AgendaGuard
import com.memo.meeting.internal.AgendaPeople
import com.memo.meeting.internal.AgendaPlacing
import com.memo.meeting.internal.AgendaWrites
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.ItemMemoAccess
import com.memo.meeting.internal.ItemRow
import com.memo.meeting.internal.ItemStore
import com.memo.meeting.internal.Lateness
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.PaperRow
import com.memo.meeting.internal.PaperSource
import com.memo.meeting.internal.PaperStore
import com.memo.meeting.internal.RemovalReason
import com.memo.meeting.internal.actorOrNull
import com.memo.memo.MemoAtMeetings
import org.springframework.stereotype.Component
import java.util.UUID

/** Why an item stays behind when a committee takes on the meeting (ADR-0088). */
enum class StaysBehind {
    /** It is a memo that was never submitted: its author submits it first. */
    MEMO_NOT_SUBMITTED,

    /** It is a memo that was withdrawn, discarded or cancelled. */
    MEMO_WITHDRAWN,

    /** It is a memo the organiser may not show to others: its author, a co-author or an approver sends it to the committee. */
    MEMO_NOT_SHARED,

    /** The committee has the memo already, on another agenda. */
    MEMO_ALREADY_THERE,

    /** Only people who do not go along may see it. */
    NOBODY_LEFT,
}

/** What of an agenda can go along to a committee's meeting. */
@Component
class CarriedItems(
    private val people: AgendaPeople,
    private val memos: CarriedMemos,
) {
    /** Why [item] cannot go along to [host]'s meeting for [audience], as [asker] asks for it; null when it can. */
    fun staysBehind(
        item: ItemRow,
        host: Hosting,
        audience: Set<UUID>,
        asker: UUID,
    ): StaysBehind? {
        val named = item.restrictedTo
        val nobody = named != null && (named.filter { it in audience } - people.uncleared(named, host.level)).isEmpty()
        return memos.staysBehind(item, host.forum.id, asker) ?: StaysBehind.NOBODY_LEFT.takeIf { nobody }
    }
}

/**
 * The memos on an agenda a committee takes on: each becomes a submission for discussion, as every memo at a committee is
 * (ADR-0086), sent by the organiser who asked. So only someone who may share the memo can bring it, and only once it was
 * submitted; one the committee has waiting already is that submission.
 */
@Component
class CarriedMemos(
    private val memos: MemoAtMeetings,
    private val access: ItemMemoAccess,
    private val committees: CommitteeMemos,
    private val placements: SubmissionPlacements,
    private val placing: AgendaPlacing,
    private val guard: AgendaGuard,
    private val people: AgendaPeople,
    private val writes: AgendaWrites,
    private val items: ItemStore,
    private val papers: PaperStore,
    private val ids: IdGenerator,
) {
    /** Why the memo on [item] cannot go to [forumId] as [asker] asks for it; null when it can, or there is none. */
    fun staysBehind(
        item: ItemRow,
        forumId: UUID,
        asker: UUID,
    ): StaysBehind? {
        val memoId = item.memoId ?: return null
        val standing = memos.standing(memoId)
        val held = committees.waiting(memoId, forumId)?.let(placements::find)
        return when {
            // Someone the memo is closed to learns nothing else of it.
            standing == null || access.closedTo(asker, listOf(item)).isNotEmpty() -> StaysBehind.MEMO_NOT_SHARED

            standing.withdrawn -> StaysBehind.MEMO_WITHDRAWN

            !standing.submitted -> StaysBehind.MEMO_NOT_SUBMITTED

            held != null -> StaysBehind.MEMO_ALREADY_THERE.takeIf { held.meetingId != null || held.status !in PLACEABLE }

            !memos.mayShare(memoId, asker) -> StaysBehind.MEMO_NOT_SHARED

            else -> null
        }
    }

    /**
     * Gives [forumId] the memos on those of [rows] that can go along; the submission of each, by item. Before the agenda is
     * locked: a memo's row comes before the agendas that carry it, as when the memo changes.
     */
    fun send(
        rows: Collection<ItemRow>,
        forumId: UUID,
        asker: UUID,
    ): Map<UUID, UUID> =
        rows
            .filter { it.memoId != null && staysBehind(it, forumId, asker) == null }
            .sortedBy { it.memoId }
            .associate { item ->
                val memoId = checkNotNull(item.memoId)
                item.id to (committees.waiting(memoId, forumId) ?: committees.sendFor(asker, memoId, forumId))
            }

    /**
     * Takes the memos [staying] off the agenda of [meeting] while it is still the organiser's, so that the audit keeps no
     * word of them (ADR-0085): they have no other way to a committee.
     */
    fun leave(
        meeting: MeetingRow,
        staying: Collection<UUID>,
    ) = staying.forEach { id ->
        val edit = checkNotNull(guard.system(meeting)) { "agenda ${meeting.id}" }
        writes.removeItem(edit, edit.item(id), RemovalReason.REMOVED)
    }

    /**
     * Puts [submissionId], the memo of [item], on [meeting]'s agenda where [item] says, with its time, for the people it
     * names and never below its level, and with [own], its papers there: those of the memo the organiser took off stay off,
     * the others keep who may read them and their level, and what the organiser added goes along; the new item.
     */
    fun place(
        meeting: MeetingRow,
        item: ItemRow,
        submissionId: UUID,
        own: List<PaperRow>,
    ): UUID {
        val input =
            ItemInput(
                kind = ItemKind.SUBMISSION,
                sectionId = item.sectionId,
                parentId = item.parentId,
                position = item.position,
                title = item.title,
                submissionId = submissionId,
                minutes = item.minutes,
            )
        val id = placing.place(checkNotNull(guard.system(meeting)), input)
        val placed = items.live(meeting.id).first { it.id == id }
        val level = people.higher(placed.classificationId, item.classificationId)
        val uncleared = people.uncleared(placed.presenters.mapNotNull { it.userId }, level)
        items.update(
            placed.copy(
                description = item.description,
                restrictedTo = item.restrictedTo,
                titleHidden = item.titleHidden,
                classificationId = level,
                presenters = placed.presenters.filterNot { it.userId in uncleared },
            ),
        )
        if (uncleared.isNotEmpty()) items.setAttendees(id, placed.presenters.mapNotNull { it.userId }.toSet() - uncleared)
        limit(meeting.id, id, level, own.filter { it.source != PaperSource.UPLOAD })
        val first = papers.live(meeting.id).count { it.itemId == id }
        own.filter { it.source == PaperSource.UPLOAD }.sortedBy { it.position }.forEachIndexed { i, paper ->
            val row = paper.copy(id = ids.next(), meetingId = meeting.id, itemId = id, position = first + i, late = Lateness.NONE)
            papers.insert(row, 0, actorOrNull())
        }
        return id
    }

    /** The memo's papers on [itemId] as the organiser had them ([own]): one that is not among them comes off. */
    private fun limit(
        meetingId: UUID,
        itemId: UUID,
        level: UUID,
        own: List<PaperRow>,
    ) {
        val placed = papers.live(meetingId).filter { it.itemId == itemId }.sortedBy { it.position }
        val (kept, off) = placed.map { paper -> paper to own.firstOrNull { it.standsFor(paper) } }.partition { it.second != null }
        papers.remove(off.map { it.first.id }, actorOrNull())
        kept.forEachIndexed { i, (paper, was) ->
            val before = checkNotNull(was)
            val higher = people.higher(people.higher(paper.classificationId, before.classificationId), level)
            papers.update(paper.copy(position = i, classificationId = higher, restrictedTo = before.restrictedTo))
        }
    }

    /** The same file, or the memo's own document, which may be a newer version or its final record by now. */
    private fun PaperRow.standsFor(other: PaperRow): Boolean = fileId == other.fileId || (source in MAIN && other.source in MAIN)

    private companion object {
        val MAIN = setOf(PaperSource.MEMO_DOCUMENT, PaperSource.MEMO_RECORD)
        val PLACEABLE = setOf(SubmissionStatus.QUEUED, SubmissionStatus.ACCEPTED)
    }
}
