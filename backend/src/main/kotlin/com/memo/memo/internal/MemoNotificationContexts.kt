package com.memo.memo.internal

import com.memo.common.context.ActorNames
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.MEMO_NOTE
import com.memo.notification.NotificationContext
import com.memo.notification.NotificationContextSource
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import com.memo.workflow.WorkflowQueries
import org.springframework.beans.factory.ObjectProvider
import org.springframework.stereotype.Component
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * The second line of memo notices (ADR-0074): the memo's subject when the reader may read it now (ADR-0050's rule, the
 * memo page's), the step and due time of the task the reader holds on it, and for a mention the note's current text
 * and author. One query per kind of fact for a page; nothing for a memo the reader no longer reads.
 */
@Component
class MemoNotificationContexts(
    private val tenantDsl: TenantDsl,
    private val readable: MemoReadable,
    private val workflow: WorkflowQueries,
    private val names: ObjectProvider<ActorNames>,
) : NotificationContextSource {
    override val kinds: Set<NotificationKind> = KINDS

    override fun contexts(
        reader: UUID,
        items: List<NotificationRef>,
    ): Map<UUID, NotificationContext> {
        val memoOf = items.mapNotNull { item -> item.linkedId(LINK)?.let { item to it } }
        if (memoOf.isEmpty()) return emptyMap()
        val subjects = subjects(reader, memoOf.map { it.second }.toSet())
        val readableItems = memoOf.filter { it.second in subjects }
        val tasks = if (readableItems.any { it.first.kind in TASK_KINDS }) tasks(subjects.keys) else emptyMap()
        val notes = notes(readableItems.filter { it.first.kind == NotificationKind.MEMO_MENTIONED })
        return readableItems.associate { (item, memo) ->
            val task = tasks[memo]?.takeIf { item.kind in TASK_KINDS }
            val note = notes[item.id]
            item.id to
                NotificationContext(
                    subject = subjects[memo],
                    step = task?.first,
                    dueAt = task?.second,
                    excerpt = note?.first,
                    excerptBy = note?.second,
                )
        }
    }

    /** The subjects of the memos of [ids] the reader may read now. */
    private fun subjects(
        reader: UUID,
        ids: Set<UUID>,
    ): Map<UUID, String> =
        tenantDsl
            .current()
            .select(MEMO.ID, MEMO.SUBJECT)
            .from(MEMO)
            .where(MEMO.ID.`in`(ids), readable.condition(reader))
            .fetch()
            .associate { it.value1()!! to it.value2().orEmpty() }

    /** The step and due time of the open task the reader holds on each of [memos] (their newest tasks, one read). */
    private fun tasks(memos: Set<UUID>): Map<UUID, Pair<String?, java.time.Instant?>> =
        workflow
            .myTasks(null, TASK_PAGE)
            .items
            .filter { it.subject.type == MemoWorkflowSubject.TYPE && it.subject.id in memos }
            .groupBy { it.subject.id }
            .mapValues { (_, open) -> open.first().let { it.stepName to it.dueAt } }

    /**
     * The mentioning note of each mention (its `noteId`), as it reads now: the newest correction of it when it was
     * corrected, else the note; its text cut to the excerpt's length and its author's name. Old mentions have no id.
     */
    private fun notes(mentions: List<Pair<NotificationRef, UUID>>): Map<UUID, Pair<String, String?>> {
        val noteOf = mentions.mapNotNull { (item, memo) -> item.paramId(NOTE_ID)?.let { item.id to (it to memo) } }.toMap()
        if (noteOf.isEmpty()) return emptyMap()
        val ids = noteOf.values.map { it.first }.toSet()
        val n = MEMO_NOTE
        val rows =
            tenantDsl
                .current()
                .select(n.ID, n.CORRECTS_ID, n.MEMO_ID, n.AUTHOR_ID, n.BODY_TEXT, n.CREATED_AT)
                .from(n)
                .where(n.ID.`in`(ids).or(n.CORRECTS_ID.`in`(ids)))
                .orderBy(n.CREATED_AT.desc(), n.ID.desc())
                .fetch()
        val current =
            ids.associateWith { id ->
                rows.firstOrNull { it.value2() == id } ?: rows.firstOrNull { it.value1() == id }
            }
        val authors = names.ifAvailable?.names(current.values.mapNotNull { it?.value4() }.toSet()).orEmpty()
        return noteOf
            .mapNotNull { (itemId, noteAndMemo) ->
                val (noteId, memo) = noteAndMemo
                current[noteId]?.takeIf { it.value3() == memo }?.let { row ->
                    itemId to (NotificationContext.excerptOf(row.value5().orEmpty()) to row.value4()?.let { authors[it] })
                }
            }.toMap()
    }

    companion object {
        const val LINK = "/memos/"

        /** The reader's open tasks read for a page: the workflow's largest page. */
        const val TASK_PAGE = 100

        /** The parameter of a mention that names its note (ADR-0074). */
        const val NOTE_ID = "noteId"

        /** The notices of a task the reader was given: they show its step and when it is due. */
        val TASK_KINDS =
            setOf(
                NotificationKind.TASK_ASSIGNED,
                NotificationKind.TASK_REASSIGNED,
                NotificationKind.TASK_REMINDER,
                NotificationKind.TASK_OVERDUE,
                NotificationKind.TASK_BLOCKED,
            )

        val KINDS =
            TASK_KINDS +
                setOf(
                    NotificationKind.MEMO_RETURNED,
                    NotificationKind.MEMO_REJECTED,
                    NotificationKind.MEMO_APPROVED,
                    NotificationKind.MEMO_WITHDRAWN,
                    NotificationKind.MEMO_UPDATE,
                    NotificationKind.MEMO_COPIED,
                    NotificationKind.MEMO_MENTIONED,
                    NotificationKind.MEMO_WATCHED,
                )
    }
}
