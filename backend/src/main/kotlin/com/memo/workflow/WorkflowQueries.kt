package com.memo.workflow

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.Cursors
import com.memo.workflow.calendar.BusinessCalendar
import com.memo.workflow.internal.Calendars
import com.memo.workflow.internal.DueWindow
import com.memo.workflow.internal.InstanceStore
import com.memo.workflow.internal.TaskDescriptions
import com.memo.workflow.internal.TaskQueryStore
import com.memo.workflow.internal.WorkflowRunner
import com.memo.workflow.internal.instanceOfSubject
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** What a task asks its holder to do, in the decision dialog's word (redesign E04 design §9.2, NOTES 2). */
enum class TaskAction {
    APPROVE,
    RECOMMEND,
    GIVE_OPINION,
    ANSWER,
    ;

    companion object {
        /** From the task's role and its step: a decision on a review step is a recommendation (as `MyTask.positive`). */
        fun of(
            role: TaskRole,
            review: Boolean,
        ): TaskAction =
            when (role) {
                TaskRole.DECIDE -> if (review) RECOMMEND else APPROVE
                TaskRole.OPINION -> GIVE_OPINION
                TaskRole.CLARIFY -> ANSWER
            }
    }
}

/** My tasks' orders (redesign E04 design §9.2): due first (those without a due time last), newest first, oldest first. */
enum class TaskSort { DUE, NEWEST, OLDEST }

/** My tasks' due filter: past due; due before the end of the next working day; due later; no due time. */
enum class DueFilter { OVERDUE, SOON, LATER, NONE }

/** What My tasks asks for: the subjects' filter (built by their module), the due filter and the order. */
data class TaskQuery(
    val subject: SubjectFilter? = null,
    val due: DueFilter? = null,
    val sort: TaskSort = TaskSort.DUE,
)

/**
 * A page of My tasks: [total] counts every task the query matches, on the first page only (null on later ones);
 * [dueSoonBefore] is when "due soon" ends, the end of the next working day (redesign E04 design §9.2).
 */
data class MyTaskPage(
    val items: List<TaskItem>,
    val nextCursor: String?,
    val total: Int?,
    val dueSoonBefore: Instant,
)

/** An open task as inboxes and the administrators' list show it; the subject's module adds the title. */
data class TaskItem(
    val taskId: UUID,
    val instanceId: UUID,
    val subject: SubjectRef,
    /** Null while nobody is found for the step (design E04 §4.1). */
    val assigneeId: UUID?,
    val round: Int,
    val blocked: BlockedReason?,
    val createdAt: Instant,
    /** What the holder is asked for: a decision, an opinion or an answer (design E03 §4.5). */
    val role: TaskRole = TaskRole.DECIDE,
    /** The instance's active step, by name. */
    val stepName: String? = null,
    /** Whom the holder acts for: a delegator, or the principal of a substitution (design E04 §4.5). */
    val onBehalfOf: UUID? = null,
    /** Offered to several candidates: the first decision completes the step (design E04 §4.2). */
    val shared: Boolean = false,
    /** The candidate who claimed the shared step, if anyone has. */
    val claimedBy: UUID? = null,
    /** When the decision is due, from its step's SLA (design E05 §4.2); null without one. */
    val dueAt: Instant? = null,
    /** What the holder is asked to do: approve, recommend (a review step), give an opinion or answer. */
    val action: TaskAction = TaskAction.of(role, review = false),
)

/** A page of tasks, newest first; [nextCursor] fetches the next one (null at the end). */
data class TaskPage(
    val items: List<TaskItem>,
    val nextCursor: String?,
)

/** One action of an instance's history (ADR-0035): who did what in which round, bound to the subject snapshot. */
data class ActionEntry(
    val seq: Long,
    val round: Int,
    val kind: ActionKind,
    val taskId: UUID?,
    val actorId: UUID,
    val actingForId: UUID?,
    val remark: String?,
    /** What the action applied to, as the subject described it (for memos: document version and SHA-256). */
    val snapshot: Map<String, Any?>,
    val occurredAt: Instant,
    /**
     * What the action was based on (design E03 §3, at most 4 KiB): a branch's condition inputs and result, a
     * notification's message key, a forum, a send-back target, the people handed to (ids), the versions of a migration.
     */
    val details: Map<String, Any?> = emptyMap(),
    /** The name of the definition step the action concerns (its task's step, or the step it names), if it has one. */
    val stepName: String? = null,
)

/**
 * Reads of the workflow (design E01 §5, §10): where a subject is, the signed-in user's open tasks, every open task for
 * administrators (the caller checks `workflow.tasks.reassign`), and an instance's history. Inside a tenant transaction.
 * Keyset pages on `(created_at desc, id)`, so a page costs the same however deep it is.
 */
@Service
class WorkflowQueries(
    private val runner: WorkflowRunner,
    private val instances: InstanceStore,
    private val tasks: TaskQueryStore,
    private val descriptions: TaskDescriptions,
    private val calendars: Calendars,
) {
    /** Where the subject's instance is now; null if the subject was never submitted. */
    fun viewOf(
        subjectType: String,
        subjectId: UUID,
    ): WorkflowView? = runner.viewOf(subjectType, subjectId)

    /** The subject a task is about, so the subject's module can check visibility before acting (404 for strangers). */
    fun subjectOfTask(taskId: UUID): SubjectRef? = instances.subjectOfTask(taskId)

    /** The subject an instance routes. */
    fun subjectOfInstance(instanceId: UUID): SubjectRef? = instances.subjectOfInstance(instanceId)

    /** The signed-in user's open tasks, newest first. */
    fun myTasks(
        cursor: String?,
        limit: Int,
        byDue: Boolean = false,
    ): TaskPage {
        val user = (ActorContext.current().actor as? Actor.User)?.userId ?: return TaskPage(emptyList(), null)
        return page(limit, byDue) {
            tasks.open(assignees = listOf(user), blockedOnly = false, after = cursor?.let(Cursors::decode), limit = it, byDue = byDue)
        }
    }

    /**
     * The signed-in user's open tasks under [query] at [now] (redesign E04 design §9.2): the page, its total on the first
     * page (one count with the same predicates, skipped when the first page holds them all) and when "due soon" ends.
     */
    fun myTasks(
        query: TaskQuery,
        cursor: String?,
        limit: Int,
        now: Instant,
    ): MyTaskPage {
        val soon = dueSoonBefore(now)
        val user =
            (ActorContext.current().actor as? Actor.User)?.userId
                ?: return MyTaskPage(emptyList(), null, if (cursor == null) 0 else null, soon)
        val window = query.due?.let { DueWindow(it, now, soon) }
        val page =
            page(limit, sort = query.sort) {
                tasks.open(listOf(user), false, cursor?.let(Cursors::decode), it, sort = query.sort, subject = query.subject, due = window)
            }
        val total =
            when {
                cursor != null -> null
                page.nextCursor == null -> page.items.size
                else -> tasks.countMine(user, query.subject, window)
            }
        return MyTaskPage(page.items, page.nextCursor, total, soon)
    }

    /** Who handed each of [taskIds] to its holder (NOTES 4); absent for tasks the engine made alone. */
    fun handedBy(taskIds: Collection<UUID>): Map<UUID, UUID> = tasks.handedBy(taskIds)

    /**
     * When "due soon" ends at [now] (redesign E04 design §9.2): the end of the next working day on the tenant's business
     * calendar, so "due tomorrow" on the last working day of the week is the next week's first day. A day later when the
     * calendar has no working day ahead.
     */
    fun dueSoonBefore(now: Instant): Instant {
        val calendar = calendars.calendar()
        val today = now.atZone(calendar.zone).toLocalDate()
        val next =
            generateSequence(today.plusDays(1)) { it.plusDays(1) }
                .take(BusinessCalendar.MAX_DAYS)
                .firstOrNull(calendar::isWorkingDay)
                ?: return now.plus(Duration.ofDays(1))
        return next.atTime(calendar.periods(next).maxOf { it.end }).atZone(calendar.zone).toInstant()
    }

    /** Every open task of the tenant, or only the blocked ones (or those overdue at [overdueAt]), optionally of one assignee. */
    fun openTasks(
        blockedOnly: Boolean,
        assignee: UUID?,
        cursor: String?,
        limit: Int,
        overdueAt: Instant? = null,
    ): TaskPage = page(limit) { tasks.open(assignee?.let(::listOf), blockedOnly, cursor?.let(Cursors::decode), it, overdueAt) }

    /** When the subject's current step is due (design E05 §4.4); null without an SLA or when nothing is open. */
    fun dueOf(
        subjectType: String,
        subjectId: UUID,
    ): Instant? = instances.instanceOfSubject(subjectType, subjectId)?.let(tasks::dueOf)

    /** Who holds each running subject now (design E01 §10: one query for a page of the sent box). */
    fun holders(
        subjectType: String,
        subjectIds: Collection<UUID>,
    ): Map<UUID, List<UUID>> = tasks.holders(subjectType, subjectIds)

    /** Every action of the instance, in order. */
    fun history(instanceId: UUID): List<ActionEntry> = tasks.history(instanceId)

    /** The open task [user] holds on the subject (a decision first), with what they can do with it; null if none. */
    fun myTask(
        subjectType: String,
        subjectId: UUID,
        user: UUID,
    ): MyTask? = descriptions.myTask(subjectType, subjectId, user)

    /** The open task [taskId] as its holder sees it; null if it is not open. */
    fun task(taskId: UUID): MyTask? = descriptions.task(taskId)

    internal fun page(
        limit: Int,
        byDue: Boolean = false,
        sort: TaskSort = if (byDue) TaskSort.DUE else TaskSort.NEWEST,
        fetch: (Int) -> List<TaskItem>,
    ): TaskPage {
        val size = limit.coerceIn(1, MAX_LIMIT)
        val rows = fetch(size + 1)
        val items = rows.take(size)
        val position = { task: TaskItem -> if (sort == TaskSort.DUE) task.dueAt ?: TaskQueryStore.NO_DUE else task.createdAt }
        return TaskPage(items, if (rows.size > size) items.last().let { Cursors.encode(position(it), it.taskId) } else null)
    }

    private companion object {
        const val MAX_LIMIT = 100
    }
}

/** What a task asks of its holder (design E03 §4.4): a decision, an opinion, or an answer to a question. */
enum class TaskRole { DECIDE, OPINION, CLARIFY }

/** An earlier step of the round the holder may send the item back to. */
data class StepRef(
    val stepId: UUID,
    val name: String?,
    val holderId: UUID,
)

/** An open task as its holder sees it: what kind it is and what they can do with it now (design E03 §4.4, §12). */
data class MyTask(
    val id: UUID,
    val role: TaskRole,
    val blocked: BlockedReason?,
    /** A decision waiting for the answer to a question; it cannot be decided meanwhile. */
    val waiting: Boolean,
    /** Delegated to the holder: they act for someone else and cannot hand it on again. */
    val delegated: Boolean,
    val stepName: String?,
    /** APPROVE, or RECOMMEND on a review step. */
    val positive: ActionKind,
    /** The actions the step offers (decisions only). */
    val actions: List<ActionKind>,
    val sendBackTargets: List<StepRef>,
    /** The step is offered to several candidates and may be claimed (design E04 §4.2). */
    val shared: Boolean = false,
    /** Who claimed the shared step; while someone else has, the holder cannot decide. */
    val claimedBy: UUID? = null,
)
