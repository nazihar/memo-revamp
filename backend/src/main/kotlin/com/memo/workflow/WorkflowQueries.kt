package com.memo.workflow

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.Cursors
import com.memo.workflow.internal.DueWindow
import com.memo.workflow.internal.InstanceStore
import com.memo.workflow.internal.PlannedSteps
import com.memo.workflow.internal.PrivateSubjects
import com.memo.workflow.internal.StepProgressStore
import com.memo.workflow.internal.TaskDescriptions
import com.memo.workflow.internal.TaskQueryStore
import com.memo.workflow.internal.WorkflowRunner
import com.memo.workflow.internal.instanceOfSubject
import org.springframework.stereotype.Service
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

/** What a search of the open tasks keeps: items of any of [subjects] (all when null), due within [due]. */
data class TaskNarrowing(
    val subjects: List<SubjectFilter>? = null,
    val due: DueWindow? = null,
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
 * Keyset pages on `(created_at desc, id)`, so a page costs the same however deep it is. It is where other modules read
 * the workflow, so it has more functions than detekt's default (E05 added the route's progress).
 */
@Suppress("TooManyFunctions")
@Service
class WorkflowQueries(
    private val runner: WorkflowRunner,
    private val instances: InstanceStore,
    private val tasks: TaskQueryStore,
    private val descriptions: TaskDescriptions,
    private val steps: StepProgressStore,
    private val plans: PlannedSteps,
    private val kept: PrivateSubjects,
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
     * Every open task of the tenant, or only the blocked ones (or those overdue at [overdueAt]), optionally of one assignee;
     * newest first, or with [blockedFirst] the blocked ones (newest first) before the rest (redesign E07 X2). That order
     * reads in two phases, each on the open-task index, and its cursor names the phase ([BlockedFirstCursor]). Private
     * items' tasks are not among them ([PrivateSubjects]).
     */
    fun openTasks(
        blockedOnly: Boolean,
        assignee: UUID?,
        cursor: String?,
        limit: Int,
        overdueAt: Instant? = null,
        blockedFirst: Boolean = false,
        narrowing: TaskNarrowing = TaskNarrowing(),
    ): TaskPage {
        val assignees = assignee?.let(::listOf)
        if (!blockedFirst || blockedOnly) {
            return page(limit) {
                tasks.open(
                    assignees,
                    blockedOnly,
                    cursor?.let(Cursors::decode),
                    it,
                    overdueAt,
                    due = narrowing.due,
                    among = narrowing.subjects,
                    except = kept.filters,
                )
            }
        }
        val size = limit.coerceIn(1, MAX_LIMIT)
        val (inBlocked, after) = cursor?.let(BlockedFirstCursor::decode) ?: (true to null)
        val rows = mutableListOf<TaskItem>()
        if (inBlocked) {
            rows +=
                tasks.open(
                    assignees,
                    blockedOnly = true,
                    after = after,
                    limit = size + 1,
                    overdueAt = overdueAt,
                    due = narrowing.due,
                    among = narrowing.subjects,
                    except = kept.filters,
                )
        }
        if (rows.size <= size) {
            rows +=
                tasks.open(
                    assignees,
                    blockedOnly = false,
                    after = after.takeUnless { inBlocked },
                    limit = size + 1 - rows.size,
                    overdueAt = overdueAt,
                    unblockedOnly = true,
                    due = narrowing.due,
                    among = narrowing.subjects,
                    except = kept.filters,
                )
        }
        val items = rows.take(size)
        val next =
            if (rows.size > size) items.last().let { BlockedFirstCursor.encode(it.blocked != null, it.createdAt, it.taskId) } else null
        return TaskPage(items, next)
    }

    /**
     * How many tasks the administrators' list holds for [assignee] (all when null): open, blocked, and due before [now]
     * (redesign E07 X1), under [narrowing]. One count over the open tasks.
     */
    fun openTaskTotals(
        assignee: UUID?,
        now: Instant,
        narrowing: TaskNarrowing = TaskNarrowing(),
    ): OpenTaskTotals = tasks.totals(assignee, now, narrowing.subjects, narrowing.due, kept.filters)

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

    /**
     * Where each step of the instance's current round stands (design E05 §6, §13), in the order its definition takes
     * them: those reached as recorded, those still to come as the definition would take them now. Empty without the
     * instance.
     */
    fun progress(instanceId: UUID): List<StepProgress> = steps.of(instanceId)

    /**
     * The steps the subject would take if [initiator] started it on [definitionKey] now, with [route] (empty for a
     * definition without a route step), each PLANNED: a dry run on its attributes today that writes nothing. Empty when it
     * cannot be planned (no published version, a refusal, the command limit); a run that stops at a step nobody could hold
     * gives the steps up to and with that one. It runs the engine: call it for
     * subjects whose definition names steps of its own, not on every read.
     */
    fun planned(
        subjectType: String,
        subjectId: UUID,
        initiator: UUID,
        definitionKey: String,
        route: List<RouteEntry>,
    ): List<StepProgress> = plans.of(subjectType, subjectId, initiator, definitionKey, route)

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
    /** Whom a [delegated] task is decided for. */
    val onBehalfOf: UUID? = null,
)

/** Where a step of a round stands (design E05 §6). PLANNED is a route not yet submitted, which the subject's module shows. */
enum class StepProgressState { DONE, CURRENT, UPCOMING, RETURNED, REJECTED, STOPPED, NOT_REACHED, PLANNED }

/** What a finished step decided. */
enum class StepOutcome { APPROVED, RECOMMENDED, RETURNED, REJECTED }

/**
 * The committee of an `escalate-to-forum` step, of a route's entry or one an approver asked: its key, its id and name as the
 * forum module gives them, and whether the item waits.
 */
data class StepForum(
    val key: String,
    val id: UUID?,
    val name: String,
    val waits: Boolean,
)

/**
 * One step of a round's progress (design E05 §13). A route entry carries its [routeIndex] and [routeEntry], a DoA group its
 * [doaGroup]; [name] is the definition step's. [who] holds the step, or would get it now (empty for a vacant position);
 * [actedBy], acting for [actingFor], decided [outcome] at [actedAt] (for STOPPED: who stopped the round, and when). [since]
 * is when the step was reached, [dueAt] when an open step is due.
 */
data class StepProgress(
    val round: Int,
    val nodeId: String,
    val name: String?,
    val routeIndex: Int?,
    val routeEntry: RouteEntry?,
    val doaGroup: Int?,
    val who: List<UUID>,
    val mode: GroupMode?,
    val state: StepProgressState,
    val outcome: StepOutcome? = null,
    val actedBy: UUID? = null,
    val actingFor: UUID? = null,
    val actedAt: Instant? = null,
    val since: Instant? = null,
    val dueAt: Instant? = null,
    val forum: StepForum? = null,
    /** Whether the step approves (a person's, a group's or an authority's), rather than recommends or waits for a committee. */
    val approves: Boolean = false,
    /** How many approvals the step takes: one, a group's members when all decide, or an authority group's count. */
    val seats: Int = 1,
    /** The approvals the step has now, oldest first; none once it is to run again. */
    val approvals: List<StepApproval> = emptyList(),
    /** The approver who asked the [forum] to decide before they do (ADR-0086). */
    val askedBy: UUID? = null,
)

/**
 * One approval of a step: who gave it and for whom, as the action [seq] of the instance; [carried] when it is the person's
 * approval of an earlier round that this round did not ask for again.
 */
data class StepApproval(
    val actorId: UUID,
    val actingFor: UUID?,
    val seq: Long,
    val at: Instant,
    val carried: Boolean = false,
)

/**
 * The administrators' open-task totals (redesign E07 X1): every open task, the blocked ones, those overdue, and when the
 * oldest blocked one was given (feature update 38).
 */
data class OpenTaskTotals(
    val total: Int,
    val blocked: Int,
    val overdue: Int,
    val oldestBlockedAt: Instant? = null,
)

/**
 * The cursor of the blocked-first order (redesign E07 X2): the phase (`b` blocked, `u` the rest) and the keyset position
 * of [Cursors] within it, as `b.<position>`. Malformed, it is a 400 as any cursor.
 */
internal object BlockedFirstCursor {
    fun encode(
        blocked: Boolean,
        at: Instant,
        id: UUID,
    ): String = (if (blocked) "b." else "u.") + Cursors.encode(at, id)

    fun decode(cursor: String): Pair<Boolean, Pair<Instant, UUID>> {
        val phase = cursor.substringBefore('.', "")
        require(phase == "b" || phase == "u") { "invalid cursor" }
        return (phase == "b") to Cursors.decode(cursor.substringAfter('.'))
    }
}
