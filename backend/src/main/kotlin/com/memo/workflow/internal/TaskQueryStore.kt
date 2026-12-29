package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_ACTION
import com.memo.jooq.tables.references.WORKFLOW_INSTANCE
import com.memo.jooq.tables.references.WORKFLOW_STEP
import com.memo.jooq.tables.references.WORKFLOW_TASK
import com.memo.workflow.ActionEntry
import com.memo.workflow.ActionKind
import com.memo.workflow.BlockedReason
import com.memo.workflow.DueFilter
import com.memo.workflow.InstanceStatus
import com.memo.workflow.OpenTaskCount
import com.memo.workflow.OpenTaskTotals
import com.memo.workflow.SubjectFilter
import com.memo.workflow.SubjectRef
import com.memo.workflow.SubjectRun
import com.memo.workflow.TaskAction
import com.memo.workflow.TaskItem
import com.memo.workflow.TaskRole
import com.memo.workflow.TaskSort
import com.memo.workflow.engine.StepKind
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/** My tasks' due filter at [now], "soon" ending at [soonBefore] (redesign E04 design §9.2). */
data class DueWindow(
    val filter: DueFilter,
    val now: Instant,
    val soonBefore: Instant,
)

/**
 * What the holder is asked to do (any of [actions]; all when empty) and who handed the task on ([from]): My tasks' Asks
 * you to and From (2026-12-14).
 */
data class Asked(
    val actions: Set<TaskAction> = emptySet(),
    val from: UUID? = null,
)

/** Read queries of tasks and actions (design E01 §10): one query per page, served by the inbox and open-task indexes. */
@Component
class TaskQueryStore(
    private val tenantDsl: TenantDsl,
    private val definitions: CompiledDefinitions,
    private val json: JsonMapper,
) {
    /**
     * Open tasks of [assignees] (all when null) after the keyset position [after], in [sort]'s order: newest first, oldest
     * first, or by due time (overdue first, then soonest, then those without a due time; the position's time is then the
     * due time or [NO_DUE]); [byDue] is the due order. [subject] and [due] narrow them (My tasks' filters, redesign E04
     * design §9.2); [among] keeps those of any of several filters (none for an empty list), [except] leaves out those of any.
     */
    fun open(
        assignees: Collection<UUID>?,
        blockedOnly: Boolean,
        after: Pair<Instant, UUID>?,
        limit: Int,
        overdueAt: Instant? = null,
        byDue: Boolean = false,
        sort: TaskSort = if (byDue) TaskSort.DUE else TaskSort.NEWEST,
        subject: SubjectFilter? = null,
        due: DueWindow? = null,
        unblockedOnly: Boolean = false,
        asked: Asked = Asked(),
        among: List<SubjectFilter>? = null,
        except: List<SubjectFilter> = emptyList(),
    ): List<TaskItem> {
        val t = WORKFLOW_TASK
        val conditions =
            listOfNotNull(
                t.STATE.eq(OPEN),
                assignees?.let { t.ASSIGNEE_ID.`in`(it) },
                t.BLOCKED_REASON.isNotNull.takeIf { blockedOnly },
                t.BLOCKED_REASON.isNull.takeIf { unblockedOnly },
                overdueAt?.let { t.DUE_AT.lt(it.atOffset(ZoneOffset.UTC)) },
                after?.let { after(it, sort) },
            ) + narrowed(subject, due, asked, among) + except.map { DSL.not(about(it)) }
        // The page from the task table alone, then its instances and steps by id: under row security the planner cannot
        // estimate a tenant's share, and joined in one statement it once scanned the tenant's instances per row (6,000 rows
        // for each of 51 on a CI runner). Lists of ids are planned on their primary keys whatever the estimates.
        val page =
            tenantDsl
                .current()
                .select(t.ID, t.INSTANCE_ID, t.STEP_ID, t.ASSIGNEE_ID, t.BLOCKED_REASON, t.CREATED_AT, t.KIND, t.ON_BEHALF_OF, t.DUE_AT)
                .from(t)
                .where(conditions)
                .orderBy(order(sort))
                .limit(limit)
                .fetch()
        if (page.isEmpty()) return emptyList()
        val instances = tenantDsl.current().instancesOf(page.map { checkNotNull(it.value2()) }.toSet())
        val steps = tenantDsl.current().stepsOf(page.map { checkNotNull(it.value3()) }.toSet())
        return page.map { r ->
            val instance = checkNotNull(instances[r.value2()])
            val step = checkNotNull(steps[r.value3()])
            val role = TaskRole.valueOf(checkNotNull(r.value7()))
            TaskItem(
                taskId = checkNotNull(r.value1()),
                instanceId = checkNotNull(r.value2()),
                subject = instance.subject,
                assigneeId = r.value4(),
                round = instance.round,
                blocked = r.value5()?.let(BlockedReason::valueOf),
                createdAt = checkNotNull(r.value6()).toInstant(),
                role = role,
                stepName = instance.stepName,
                onBehalfOf = r.value8(),
                // A step resolved to several candidates; parallel steps need each of them and are not "shared".
                shared = step.needed && step.type != StepKind.PARALLEL.name,
                claimedBy = step.claimedBy,
                dueAt = r.value9()?.toInstant(),
                action = TaskAction.of(role, review = step.type == StepKind.REVIEW.name),
            )
        }
    }

    /** How many open tasks [assignee] holds under [subject] and [due]: the predicates of [open], without a position. */
    fun countMine(
        assignee: UUID,
        subject: SubjectFilter?,
        due: DueWindow?,
        asked: Asked = Asked(),
    ): Int {
        val t = WORKFLOW_TASK
        val conditions = listOf(t.STATE.eq(OPEN), t.ASSIGNEE_ID.eq(assignee)) + narrowed(subject, due, asked)
        return tenantDsl
            .current()
            .selectCount()
            .from(t)
            .where(conditions)
            .fetchOne(0, Int::class.java) ?: 0
    }

    /** When the instance's current step is due: the earliest due time of its open decisions, if any has one. */
    fun dueOf(instanceId: UUID): Instant? =
        tenantDsl
            .current()
            .select(DSL.min(WORKFLOW_TASK.DUE_AT))
            .from(WORKFLOW_TASK)
            .where(WORKFLOW_TASK.INSTANCE_ID.eq(instanceId), WORKFLOW_TASK.STATE.eq(OPEN), WORKFLOW_TASK.KIND.eq(DECIDE))
            .fetchOne(0, OffsetDateTime::class.java)
            ?.toInstant()

    /**
     * Each of [subjectIds]' newest run: its instance, status and [dueOf], in one query (the instance by the subject index,
     * the due time by the task index); subjects never started are absent.
     */
    fun runs(
        subjectType: String,
        subjectIds: Collection<UUID>,
    ): Map<UUID, SubjectRun> {
        if (subjectIds.isEmpty()) return emptyMap()
        val i = WORKFLOW_INSTANCE
        val t = WORKFLOW_TASK
        val due =
            DSL
                .field(
                    DSL
                        .select(DSL.min(t.DUE_AT))
                        .from(t)
                        .where(t.TENANT_ID.eq(i.TENANT_ID), t.INSTANCE_ID.eq(i.ID), t.STATE.eq(OPEN), t.KIND.eq(DECIDE)),
                ).`as`("due")
        return tenantDsl
            .current()
            .selectDistinct(i.SUBJECT_ID, i.ID, i.STATUS, due)
            .on(i.SUBJECT_ID)
            .from(i)
            .where(i.SUBJECT_TYPE.eq(subjectType), i.SUBJECT_ID.`in`(subjectIds))
            .orderBy(i.SUBJECT_ID, i.RUN.desc())
            .fetch { r ->
                checkNotNull(r.value1()) to
                    SubjectRun(checkNotNull(r.value2()), InstanceStatus.valueOf(checkNotNull(r.value3())), r.value4()?.toInstant())
            }.toMap()
    }

    fun holders(
        subjectType: String,
        subjectIds: Collection<UUID>,
    ): Map<UUID, List<UUID>> {
        if (subjectIds.isEmpty()) return emptyMap()
        return tenantDsl
            .current()
            .select(WORKFLOW_INSTANCE.SUBJECT_ID, WORKFLOW_INSTANCE.CURRENT_ASSIGNEES)
            .from(WORKFLOW_INSTANCE)
            .where(WORKFLOW_INSTANCE.SUBJECT_TYPE.eq(subjectType), WORKFLOW_INSTANCE.SUBJECT_ID.`in`(subjectIds))
            // The newest run last, so an item that ran again shows its current holders.
            .orderBy(WORKFLOW_INSTANCE.RUN)
            .fetch()
            .associate { it.value1()!! to it.value2().orEmpty().filterNotNull() }
    }

    /** The forum key each of [subjectIds] waits on (ADR-0058): its instance's active step is a waiting FORUM step. */
    fun waitingForums(
        subjectType: String,
        subjectIds: Collection<UUID>,
    ): Map<UUID, String> {
        if (subjectIds.isEmpty()) return emptyMap()
        val forum = DSL.field("{0} ->> {1}", String::class.java, WORKFLOW_STEP.RESOLUTION, DSL.inline("forum"))
        return tenantDsl
            .current()
            .select(WORKFLOW_INSTANCE.SUBJECT_ID, forum)
            .from(WORKFLOW_INSTANCE)
            .join(WORKFLOW_STEP)
            .on(WORKFLOW_STEP.ID.eq(WORKFLOW_INSTANCE.CURRENT_STEP_ID))
            .where(
                WORKFLOW_INSTANCE.SUBJECT_TYPE.eq(subjectType),
                WORKFLOW_INSTANCE.SUBJECT_ID.`in`(subjectIds),
                WORKFLOW_STEP.TYPE.eq(StepKind.FORUM.name),
                WORKFLOW_STEP.STATE.eq("ACTIVE"),
            ).fetch()
            .mapNotNull { r -> r.value2()?.let { r.value1()!! to it } }
            .toMap()
    }

    /**
     * Every action of the instance in order, with its details and the name of the step it concerns: its task's step, or
     * the step its details name (a branch, a notification, a send-back target), named as the pinned version names it.
     */
    fun history(instanceId: UUID): List<ActionEntry> {
        val dsl = tenantDsl.current()
        val pinned =
            dsl
                .select(WORKFLOW_INSTANCE.DEFINITION_VERSION_ID)
                .from(WORKFLOW_INSTANCE)
                .where(WORKFLOW_INSTANCE.ID.eq(instanceId))
                .fetchOne(WORKFLOW_INSTANCE.DEFINITION_VERSION_ID) ?: return emptyList()
        val steps = definitions.get(pinned).stepsById
        return dsl
            .select(WORKFLOW_ACTION.asterisk(), WORKFLOW_STEP.NODE_ID)
            .from(WORKFLOW_ACTION)
            .leftJoin(WORKFLOW_TASK)
            .on(WORKFLOW_TASK.ID.eq(WORKFLOW_ACTION.TASK_ID))
            .leftJoin(WORKFLOW_STEP)
            .on(WORKFLOW_STEP.ID.eq(WORKFLOW_TASK.STEP_ID))
            .where(WORKFLOW_ACTION.INSTANCE_ID.eq(instanceId))
            .orderBy(WORKFLOW_ACTION.SEQ)
            .fetch { row ->
                val r = row.into(WORKFLOW_ACTION)
                val details = r.details?.let { json.readValue(it.data(), Map::class.java) }.orEmpty()
                val node = row.get(WORKFLOW_STEP.NODE_ID) ?: (details["toStep"] ?: details["step"]) as? String
                @Suppress("UNCHECKED_CAST")
                ActionEntry(
                    seq = r.seq,
                    round = r.round,
                    kind = ActionKind.valueOf(r.kind),
                    taskId = r.taskId,
                    actorId = r.actorId,
                    actingForId = r.actingForId,
                    remark = r.remark,
                    snapshot = json.readValue(r.subjectSnapshot!!.data(), Map::class.java) as Map<String, Any?>,
                    occurredAt = r.occurredAt.toInstant(),
                    details = details as Map<String, Any?>,
                    stepName = node?.let { steps[it]?.name ?: it },
                )
            }
    }

    /** Who holds the open task [taskId]; null when it is not open or has no holder. */
    fun holderOf(taskId: UUID): UUID? =
        tenantDsl
            .current()
            .select(WORKFLOW_TASK.ASSIGNEE_ID)
            .from(WORKFLOW_TASK)
            .where(WORKFLOW_TASK.ID.eq(taskId), WORKFLOW_TASK.STATE.eq(OPEN))
            .fetchOne(WORKFLOW_TASK.ASSIGNEE_ID)

    /**
     * How many open tasks [assignees] hold (with [overdueAt], only those due before it, as [open] filters) and how many of
     * them are due before [now]: one count over the inbox index (redesign E04 design §9.1).
     */
    fun countOpen(
        assignees: Collection<UUID>,
        overdueAt: Instant?,
        now: Instant,
        subject: SubjectFilter? = null,
        except: List<SubjectFilter> = emptyList(),
    ): OpenTaskCount {
        if (assignees.isEmpty()) return OpenTaskCount(0, 0)
        val t = WORKFLOW_TASK
        val row =
            tenantDsl
                .current()
                .select(DSL.count(), DSL.count().filterWhere(t.DUE_AT.lt(now.atOffset(ZoneOffset.UTC))))
                .from(t)
                .where(
                    listOfNotNull(
                        t.STATE.eq(OPEN),
                        t.ASSIGNEE_ID.`in`(assignees),
                        overdueAt?.let { t.DUE_AT.lt(it.atOffset(ZoneOffset.UTC)) },
                    ) + narrowed(subject, null) + except.map { DSL.not(about(it)) },
                ).fetchSingle()
        return OpenTaskCount(row.value1(), row.value2())
    }

    /**
     * The administrators' open-task totals (redesign E07 X1), of [assignee] or of everyone: every open task, the blocked
     * ones (and the oldest of them) and those due before [now], in one count with filters over the open-task index;
     * [among] and [due] narrow them.
     */
    fun totals(
        assignee: UUID?,
        now: Instant,
        among: List<SubjectFilter>? = null,
        due: DueWindow? = null,
        except: List<SubjectFilter> = emptyList(),
    ): OpenTaskTotals {
        val t = WORKFLOW_TASK
        val row =
            tenantDsl
                .current()
                .select(
                    DSL.count(),
                    DSL.count().filterWhere(t.BLOCKED_REASON.isNotNull),
                    DSL.count().filterWhere(t.DUE_AT.lt(now.atOffset(ZoneOffset.UTC))),
                    DSL.min(t.CREATED_AT).filterWhere(t.BLOCKED_REASON.isNotNull),
                ).from(t)
                .where(
                    listOfNotNull(t.STATE.eq(OPEN), assignee?.let { t.ASSIGNEE_ID.eq(it) }) +
                        narrowed(null, due, among = among) + except.map { DSL.not(about(it)) },
                ).fetchSingle()
        return OpenTaskTotals(row.value1(), row.value2(), row.value3(), row.value4()?.toInstant())
    }

    /** The keyset position [after] in [sort]'s order of [open]. */
    private fun after(
        after: Pair<Instant, UUID>,
        sort: TaskSort,
    ): Condition {
        val (at, id) = after
        val t = WORKFLOW_TASK
        return when (sort) {
            TaskSort.DUE -> DSL.row(due(), t.ID).gt(at.atOffset(ZoneOffset.UTC), id)
            TaskSort.NEWEST -> DSL.row(t.CREATED_AT, t.ID).lt(at.atOffset(ZoneOffset.UTC), id)
            TaskSort.OLDEST -> DSL.row(t.CREATED_AT, t.ID).gt(at.atOffset(ZoneOffset.UTC), id)
        }
    }

    companion object {
        private const val OPEN = "OPEN"
        private const val DECIDE = "DECIDE"

        /** The due time of a task without one, in the due order (and in its cursors). */
        val NO_DUE: Instant = Instant.parse("9999-12-31T00:00:00Z")
    }
}

/** The constant is inlined, never bound, so the planner matches the expression of `workflow_task_mine_due_idx` (V19). */
private val NO_DUE_VALUE = DSL.inline(TaskQueryStore.NO_DUE.atOffset(ZoneOffset.UTC))

/** The due time, with tasks that have none after every due time. */
private fun due() = DSL.coalesce(WORKFLOW_TASK.DUE_AT, NO_DUE_VALUE)

/** [TaskQueryStore.open]'s order for [sort]. */
private fun order(sort: TaskSort) =
    when (sort) {
        TaskSort.DUE -> listOf(due().asc(), WORKFLOW_TASK.ID.asc())
        TaskSort.NEWEST -> listOf(WORKFLOW_TASK.CREATED_AT.desc(), WORKFLOW_TASK.ID.desc())
        TaskSort.OLDEST -> listOf(WORKFLOW_TASK.CREATED_AT.asc(), WORKFLOW_TASK.ID.asc())
    }

/** The subject filter, the due window and what is asked, as conditions on the task, its step and its instance. */
private fun narrowed(
    subject: SubjectFilter?,
    due: DueWindow?,
    asked: Asked = Asked(),
    among: List<SubjectFilter>? = null,
): List<Condition> =
    listOfNotNull(
        asked.actions.takeIf { it.isNotEmpty() }?.let(::actionsAre),
        asked.from?.let(::handedOnBy),
        subject?.let(::about),
        among?.let { filters -> DSL.or(filters.map(::about)) },
        due?.let(::within),
    )

private fun about(filter: SubjectFilter): Condition =
    WORKFLOW_TASK.INSTANCE_ID.`in`(
        DSL
            .select(WORKFLOW_INSTANCE.ID)
            .from(WORKFLOW_INSTANCE)
            .where(WORKFLOW_INSTANCE.SUBJECT_TYPE.eq(filter.subjectType), filter.condition(WORKFLOW_INSTANCE.SUBJECT_ID)),
    )

/**
 * Tasks asking for one of [actions]: the role, and for a decision whether its step is a review (a recommendation) or not
 * (an approval), as [TaskAction.of] names it.
 */
private fun actionsAre(actions: Set<TaskAction>): Condition {
    val t = WORKFLOW_TASK
    val review = t.STEP_ID.`in`(DSL.select(WORKFLOW_STEP.ID).from(WORKFLOW_STEP).where(WORKFLOW_STEP.TYPE.eq(StepKind.REVIEW.name)))
    return DSL.or(
        actions.map {
            when (it) {
                TaskAction.APPROVE -> t.KIND.eq(TaskRole.DECIDE.name).andNot(review)
                TaskAction.RECOMMEND -> t.KIND.eq(TaskRole.DECIDE.name).and(review)
                TaskAction.GIVE_OPINION -> t.KIND.eq(TaskRole.OPINION.name)
                TaskAction.ANSWER -> t.KIND.eq(TaskRole.CLARIFY.name)
            }
        },
    )
}

/** The tasks in [window], on the due expression, so the due index serves the range as well as the order. */
private fun within(window: DueWindow): Condition {
    val now = window.now.atOffset(ZoneOffset.UTC)
    val soon = window.soonBefore.atOffset(ZoneOffset.UTC)
    return when (window.filter) {
        DueFilter.OVERDUE -> due().lt(now)
        DueFilter.SOON -> due().ge(now).and(due().lt(soon))
        DueFilter.LATER -> due().ge(soon).and(due().lt(NO_DUE_VALUE))
        DueFilter.NONE -> due().eq(NO_DUE_VALUE)
    }
}

/** The instances [ids] as a page of tasks shows them, by primary key. */
private fun DSLContext.instancesOf(ids: Set<UUID>): Map<UUID, PageInstance> {
    val i = WORKFLOW_INSTANCE
    return this
        .select(i.ID, i.SUBJECT_TYPE, i.SUBJECT_ID, i.CURRENT_ROUND, i.CURRENT_STEP_NAME)
        .from(i)
        .where(i.ID.`in`(ids))
        .fetch()
        .associate {
            checkNotNull(it.value1()) to
                PageInstance(SubjectRef(checkNotNull(it.value2()), checkNotNull(it.value3())), checkNotNull(it.value4()), it.value5())
        }
}

/** The steps [ids] as a page of tasks shows them, by primary key. */
private fun DSLContext.stepsOf(ids: Set<UUID>): Map<UUID, PageStep> {
    val s = WORKFLOW_STEP
    return this
        .select(s.ID, s.NEEDED, s.CLAIMED_BY, s.TYPE)
        .from(s)
        .where(s.ID.`in`(ids))
        .fetch()
        .associate { checkNotNull(it.value1()) to PageStep(it.value2() != null, it.value3(), checkNotNull(it.value4())) }
}

/** An instance as a page of tasks needs it. */
private data class PageInstance(
    val subject: SubjectRef,
    val round: Int,
    val stepName: String?,
)

/** A step as a page of tasks needs it: whether it went to several candidates, who claimed it, its kind. */
private data class PageStep(
    val needed: Boolean,
    val claimedBy: UUID?,
    val type: String,
)
