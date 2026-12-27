package com.memo.meeting.internal

import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.meeting.AgendaPublished
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingStatus
import com.memo.memo.MemoAtMeetings
import com.memo.memo.MemoPaperSource
import com.memo.memo.MemoPapers
import com.memo.memo.MemoSearchEvent
import com.memo.memo.MemoStanding
import com.memo.notification.NotificationKind
import org.springframework.context.ApplicationEventPublisher
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * A memo on agendas without a committee followed to the end (ADR-0086), in the transaction that changes it. A new version
 * submitted, or an attachment added or removed, reaches every agenda not yet over: its papers follow, and one that went out
 * gets a new revision with that item's papers only, so what the organiser is still working on stays with them. What the
 * author does while the memo is with them waits for it to be submitted; an approval is no change. A memo withdrawn,
 * discarded or cancelled is marked, and its papers close by the paper rule. The organiser is told of either.
 */
@Component
class MemoFollowing(
    private val store: ItemMemoStore,
    private val memos: MemoAtMeetings,
    private val memoPapers: MemoPapers,
    private val meetings: MeetingStore,
    private val guard: AgendaGuard,
    private val agendas: AgendaStore,
    private val agendaMemos: AgendaMemos,
    private val writes: AgendaWrites,
    private val papers: PaperStore,
    private val revisions: AgendaRevising,
    private val notifier: MemoMeetingNotifier,
    private val events: ApplicationEventPublisher,
) {
    @EventListener
    fun onMemo(event: MemoSearchEvent) {
        val meetingIds =
            store
                .ofMemo(event.memoId)
                .values
                .map { it.meetingId }
                .distinct()
        if (meetingIds.isEmpty()) return
        val standing = memos.standing(event.memoId) ?: return
        // In the order of their ids, as every change of several agendas takes them.
        meetings
            .findAll(meetingIds)
            .filter { AgendaChanges.of(it.status) != AgendaChanges.NONE }
            .sortedBy { it.id }
            .forEach { follow(it, standing) }
    }

    private fun follow(
        meeting: MeetingRow,
        standing: MemoStanding,
    ) {
        // The agenda's lock first: a change of the item by its organiser and this one follow each other.
        val edit = guard.system(meeting) ?: return
        val row = store.ofMemo(standing.memo.id).values.firstOrNull { it.meetingId == meeting.id } ?: return
        when {
            standing.withdrawn && row.withdrawnAt == null -> withdrawn(edit, row)
            standing.withdrawn || standing.withAuthor -> Unit
            else -> changed(edit, row, agendaMemos.versions(standing.files))
        }
    }

    private fun withdrawn(
        edit: AgendaEdit,
        row: ItemMemoRow,
    ) {
        store.update(row.copy(withdrawnAt = store.now(), withdrawnBy = actorOrNull()))
        writes.record("meeting.agenda.memo_withdrawn", edit.meeting.id, after = named(row))
        agendas.touch(edit.meeting.id)
        notifier.meeting(NotificationKind.MEETING_MEMO_WITHDRAWN, edit.meeting, setOfNotNull(edit.meeting.organiserId))
        events.publishEvent(MeetingChanged(TenantContext.current().value, edit.meeting.id, MeetingChange.MEMO))
    }

    private fun changed(
        edit: AgendaEdit,
        row: ItemMemoRow,
        current: Map<UUID, UUID>,
    ) {
        if (current == row.files) return
        val item = edit.rows.items.first { it.id == row.itemId }
        replacePapers(edit, item, row, current)
        val revision = revisions.withPapersOf(edit, item.id, gone = row.files.keys - current.keys)
        val next = row.copy(files = current)
        store.update(
            if (revision == null) {
                next
            } else {
                next.copy(changedAt = store.now(), changedBy = actorOrNull(), changedRevision = revision, toldAt = null)
            },
        )
        writes.record("meeting.agenda.memo_changed", edit.meeting.id, after = named(row) + ("revision" to revision))
        if (revision == null) {
            agendas.touch(edit.meeting.id)
        } else {
            notifier.meeting(NotificationKind.MEETING_MEMO_CHANGED, edit.meeting, setOfNotNull(edit.meeting.organiserId))
        }
    }

    /** The draft's papers of [item] follow the memo's files: gone ones out, new ones in, one left out before stays out. */
    private fun replacePapers(
        edit: AgendaEdit,
        item: ItemRow,
        row: ItemMemoRow,
        current: Map<UUID, UUID>,
    ) {
        val gone = row.files.keys - current.keys
        val own = edit.rows.papers.filter { it.itemId == item.id }
        papers.remove(own.filter { it.source != PaperSource.UPLOAD && it.fileId in gone }.map { it.id }, actorOrNull())
        val added = current.keys - row.files.keys
        val room = AgendaRules.MAX_PAPERS - own.count { it.fileId !in gone }
        val files =
            memoPapers
                .pack(row.memoId)
                ?.files
                .orEmpty()
                .filter { it.fileId in added }
                .take(room)
        // A new document leads the papers as the first one did; the others come last.
        val at = (own.maxOfOrNull { it.position } ?: -1) + 1
        files.forEachIndexed { i, file ->
            agendaMemos.addPaper(edit, item, file, if (file.source == MemoPaperSource.DOCUMENT) 0 else at + i)
        }
    }

    private fun named(row: ItemMemoRow): Map<String, Any?> = mapOf("itemId" to row.itemId.toString(), "memoId" to row.memoId.toString())
}

/** The revision a changed memo gives an agenda that is out (ADR-0086). Inside a tenant transaction, under the agenda's lock. */
@Component
class AgendaRevising(
    private val agendas: AgendaStore,
    private val revisions: RevisionStore,
    private val papers: PaperStore,
    private val files: Files,
    private val ids: IdGenerator,
    private val events: ApplicationEventPublisher,
) {
    /**
     * Publishes the latest revision of [edit]'s agenda again, the memo papers of item [itemId] at their current version:
     * without the files [gone] from the memo, with those added since [edit] was opened, and nobody told. Its number, or null
     * when the item is not on an agenda that is out.
     */
    fun withPapersOf(
        edit: AgendaEdit,
        itemId: UUID,
        gone: Set<UUID>,
    ): Int? {
        val meeting = edit.meeting
        val head = revisions.heads(meeting.id).lastOrNull()?.takeIf { meeting.status in OUT && revisions.inLatest(meeting.id, itemId) }
        if (head == null) return null
        val before = revisions.snapshot(head.id).body()
        val known =
            edit.rows.papers
                .map { it.id }
                .toSet()
        val added = papers.live(meeting.id).filter { it.itemId == itemId && it.id !in known }
        val kept = before.papers.filterNot { it.itemId == itemId && it.source != PaperSource.UPLOAD && it.fileId in gone }
        val versions = files.currentVersions((kept.filter { it.follows(itemId) }.map { it.fileId } + added.map { it.fileId }).toSet())
        val next =
            before.copy(
                papers =
                    kept.map { p -> versions[p.fileId]?.takeIf { p.follows(itemId) }?.let { p.at(it) } ?: p } +
                        added.mapNotNull { p -> versions[p.fileId]?.let { published(p, it) } },
            )
        val number = head.number + 1
        revisions.insert(
            RevisionHead(ids.next(), meeting.id, number, agendas.now().toInstant(), actorOrNull(), null, notified = false, null),
            RevisionRules.flagged(Snapshot(next.sections, next.items.map { it.content() }, next.papers.map { it.content() }), before),
        )
        agendas.revised(meeting.id, number)
        events.publishEvent(AgendaPublished(TenantContext.current().value, meeting.id, number))
        return number
    }

    /** A file of the memo on item [itemId] that has versions: what the organiser uploaded is theirs, a final record stays. */
    private fun RevisionPaper.follows(itemId: UUID): Boolean =
        this.itemId == itemId && (source == PaperSource.MEMO_DOCUMENT || source == PaperSource.MEMO_ATTACHMENT)

    private fun RevisionPaper.at(version: FileVersionInfo) = copy(fileVersionId = version.id, pages = version.pdfPages)

    private fun published(
        paper: PaperRow,
        version: FileVersionInfo,
    ) = RevisionPaper(
        paperId = paper.id,
        itemId = paper.itemId,
        position = paper.position,
        source = paper.source,
        fileId = paper.fileId,
        fileVersionId = version.id,
        title = paper.title,
        restrictedTo = paper.restrictedTo?.sorted(),
        classificationId = paper.classificationId,
        late = if (paper.late == Lateness.TABLED) PublishedLate.TABLED else PublishedLate.NONE,
        pages = version.pdfPages,
    )

    private companion object {
        val OUT = setOf(MeetingStatus.SCHEDULED, MeetingStatus.IN_PROGRESS)
    }
}
