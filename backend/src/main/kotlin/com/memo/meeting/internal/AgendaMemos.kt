package com.memo.meeting.internal

import com.memo.common.id.IdGenerator
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.files.FileVersionInfo
import com.memo.files.Files
import com.memo.forum.AgendaLimits
import com.memo.forum.CommitteeMemos
import com.memo.forum.SubmissionPurpose
import com.memo.meeting.MeetingStatus
import com.memo.memo.MemoAtMeetings
import com.memo.memo.MemoPaperFile
import com.memo.memo.MemoPapers
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * A memo on an agenda (ADR-0086). Without a committee it is a plain item that carries the memo: any reader of the memo who
 * runs the meeting puts it there, with its papers, and [ItemMemoAccess] decides who of the meeting may read it. On a
 * committee's agenda it is a submission for discussion, sent and placed in one step.
 */
@Service
class AgendaMemos(
    private val guard: AgendaGuard,
    private val meetingGuard: MeetingGuard,
    private val writes: AgendaWrites,
    private val store: ItemMemoStore,
    private val items: ItemStore,
    private val papers: PaperStore,
    private val memos: MemoAtMeetings,
    private val memoPapers: MemoPapers,
    private val committee: CommitteeMemos,
    private val people: AgendaPeople,
    private val access: ItemMemoAccess,
    private val files: Files,
    private val ids: IdGenerator,
) {
    /**
     * [input] as [meetingId]'s agenda takes it: for a committee, its memo becomes the memo's submission there, sent now if
     * the committee does not have it. Before the agenda is locked: a submission's row is locked first (design E03 §1.8).
     */
    fun taken(
        meetingId: UUID,
        input: ItemInput,
    ): ItemInput {
        val memoId = input.memoId ?: return input
        val meeting = meetingGuard.requireManaged(meetingId)
        requireNoProblems(
            listOfNotNull(FieldProblem("memoId", "FORMAT", "Only a plain item takes a memo.").takeIf { input.kind != ItemKind.ITEM }),
        )
        // The memo's row first, as its own changes take it: neither misses the other.
        if (meeting.open) memos.lock(memoId)
        return meeting.forumId
            ?.let { committee.waiting(memoId, it) ?: sent(memoId, it) }
            ?.let { input.copy(kind = ItemKind.SUBMISSION, submissionId = it, memoId = null) }
            ?: input
    }

    private fun sent(
        memoId: UUID,
        forumId: UUID,
    ): UUID {
        val held = memos.forAgenda(memoId) ?: throw MeetingNotFoundException("memo")
        refuseIf(!held.mayShare, "MEMO_NOT_SHARED") {
            "Only the memo's author, a co-author or an approver sends it to a committee: ask one of them."
        }
        return committee.send(memoId, forumId)
    }

    /** Puts the memo of [input] on the agenda open in [edit], with its papers; the caller ends the change. */
    fun place(
        edit: AgendaEdit,
        input: ItemInput,
    ): UUID {
        val memoId = checkNotNull(input.memoId)
        val pack = memos.forAgenda(memoId)?.let { memoPapers.files(memoId) } ?: throw MeetingNotFoundException("memo")
        val standing = checkNotNull(memos.standing(memoId))
        refuseIf(standing.withdrawn, "MEMO_WITHDRAWN") { "This memo was withdrawn: it cannot go on an agenda." }
        refuseIf(edit.rows.items.any { it.memoId == memoId }, "ALREADY_THERE") { "This memo is already on the agenda." }
        val parent = input.parentId?.let(edit::item)
        val section = writes.target(edit, input.sectionId, parent)
        val level = people.higher(edit.meeting.classificationId, pack.classificationId)
        val sent = input.title?.trim()?.ifEmpty { null }
        val (title, problem) =
            AgendaRules.title("title", sent ?: pack.subject.take(AgendaLimits.MAX_ITEM_TITLE), AgendaLimits.MAX_ITEM_TITLE)
        requireNoProblems(
            listOfNotNull(
                problem,
                minutesProblem(input.minutes, parent != null),
                AgendaRules.capProblem(edit.rows.sections.size, edit.rows.items.size + 1),
            ),
        )
        val presenter =
            standing.authorId?.takeIf {
                it in people.audienceOf(edit.meeting.id) && it in people.active(listOf(it)) && people.uncleared(listOf(it), level).isEmpty()
            }
        val row =
            ItemRow(
                id = ids.next(),
                meetingId = edit.meeting.id,
                sectionId = section,
                parentId = parent?.id,
                position = 0,
                kind = ItemKind.ITEM,
                standingKind = null,
                submissionId = null,
                memoId = memoId,
                title = title,
                description = null,
                // Its approvals decide it: a meeting discusses it unless the organiser says otherwise.
                purpose = input.purpose ?: SubmissionPurpose.DISCUSSION,
                resolutionSought = null,
                minutes = input.minutes,
                presenters = listOfNotNull(presenter?.let { Presenter(userId = it) }),
                restrictedTo = null,
                titleHidden = false,
                classificationId = level,
                late = tabled(edit),
                addedAfterRevision = edit.agenda.currentRevision,
                memoAddedBy = actorOrNull(),
            )
        AgendaRules.requireOneLevel(row, parent, hasChildren = false)
        writes.insert(edit, row, input.position)
        presenter?.let { items.setAttendees(row.id, setOf(it)) }
        pack.files.forEachIndexed { i, file -> addPaper(edit, row, file, i) }
        store.insert(ItemMemoRow(row.id, edit.meeting.id, memoId, versions(standing.files), pack.subject))
        access.placed(edit.meeting, row.id)
        writes.record(
            "meeting.agenda.item_added",
            edit.meeting.id,
            after = AgendaWrites.audited(row) + mapOf("memoId" to memoId.toString(), "papers" to pack.files.size),
        )
        return row.id
    }

    /** "Keep as a plain item": the withdrawn memo and its papers leave [itemId], its title and what was uploaded stay. */
    fun keep(
        meetingId: UUID,
        itemId: UUID,
        version: Long,
    ) {
        val edit = guard.edit(meetingId, version, tabled = true)
        val item = edit.item(itemId)
        val memoId = item.memoId?.takeIf { item.submissionId == null }
        val memo = memoId?.let(memos::standing) ?: throw MeetingNotFoundException("item")
        refuseIf(!memo.withdrawn, "MEMO_NOT_WITHDRAWN") { "The memo is still there: remove the item instead." }
        val row = store.ofMeetings(listOf(meetingId)).getValue(itemId)
        refuseIf(
            item.title == row.subject.take(AgendaLimits.MAX_ITEM_TITLE) && access.closedToSome(edit.meeting, row),
            "TITLE_IS_THE_MEMOS",
        ) {
            "Someone here may not read this memo, and the item still has its subject as the title. Change the title first."
        }
        papers.remove(
            edit.rows.papers
                .filter { it.itemId == itemId && it.source != PaperSource.UPLOAD }
                .map { it.id },
            actorOrNull(),
        )
        items.leaveMemo(itemId)
        writes.record(
            "meeting.agenda.memo_left",
            meetingId,
            before = mapOf("itemId" to itemId.toString(), "memoId" to memoId.toString()),
        )
        guard.done(meetingId)
    }

    /** Adds [file] of its memo to [item] at [position]. */
    fun addPaper(
        edit: AgendaEdit,
        item: ItemRow,
        file: MemoPaperFile,
        position: Int,
    ) = papers.insert(
        PaperRow(
            id = ids.next(),
            meetingId = item.meetingId,
            itemId = item.id,
            position = position,
            source = file.source.paper(),
            fileId = file.fileId,
            title = file.title.take(AgendaLimits.MAX_ITEM_TITLE),
            restrictedTo = null,
            classificationId = people.higher(item.classificationId, file.classificationId),
            late = tabled(edit),
        ),
        edit.agenda.currentRevision,
        actorOrNull(),
    )

    /**
     * File [fileId] of the memo on [item], if it may be a paper of it: while the memo is with its author, only a file the
     * agenda knew before, as what they add counts once it is submitted (ADR-0086).
     */
    fun file(
        item: ItemRow,
        fileId: UUID,
    ): MemoPaperFile? {
        val memoId = item.memoId ?: return null
        val unsubmitted =
            item.submissionId == null && memos.standing(memoId)?.withAuthor == true &&
                store.ofItems(listOf(item.id))[item.id]?.files?.containsKey(fileId) != true
        val pack = if (item.submissionId == null) memoPapers.files(memoId) else memoPapers.pack(memoId)
        return pack?.files?.firstOrNull { it.fileId == fileId && !unsubmitted }
    }

    /** The version each paper of [rows] shows whose memo is with its author: the last one submitted, not a newer upload. */
    fun pinned(rows: AgendaRows): Map<UUID, FileVersionInfo> {
        val memoIds = rows.items.filter { it.submissionId == null }.mapNotNull { it.memoId }
        val held = memoIds.filter { memos.standing(it)?.withAuthor == true }.toSet()
        if (held.isEmpty()) return emptyMap()
        val known =
            store
                .ofMeetings(listOf(rows.agenda.meetingId))
                .values
                .filter { it.memoId in held }
                .flatMap { it.files.entries }
        return known.mapNotNull { (file, version) -> files.version(version)?.let { file to it } }.toMap()
    }

    /** The current version of each of [fileIds]. */
    fun versions(fileIds: Set<UUID>): Map<UUID, UUID> = files.currentVersions(fileIds).mapValues { it.value.id }

    private fun tabled(edit: AgendaEdit): Lateness =
        if (edit.meeting.status == MeetingStatus.IN_PROGRESS) Lateness.TABLED else Lateness.NONE
}
