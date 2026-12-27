package com.memo.workflow.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.WORKFLOW_ACTION
import com.memo.jooq.tables.references.WORKFLOW_INSTANCE
import com.memo.jooq.tables.references.WORKFLOW_ROUND
import com.memo.jooq.tables.references.WORKFLOW_STEP
import com.memo.jooq.tables.references.WORKFLOW_TASK
import com.memo.workflow.ActionKind
import com.memo.workflow.EscalationTarget
import com.memo.workflow.EscalationTargets
import com.memo.workflow.GroupMode
import com.memo.workflow.InstanceStatus
import com.memo.workflow.RouteEntry
import com.memo.workflow.StepApproval
import com.memo.workflow.StepForum
import com.memo.workflow.StepOutcome
import com.memo.workflow.StepProgress
import com.memo.workflow.StepProgressState
import com.memo.workflow.WorkflowSubject
import com.memo.workflow.definition.Assignee
import com.memo.workflow.definition.AssigneeKind
import com.memo.workflow.definition.ConditionOutcome
import com.memo.workflow.definition.Conditions
import com.memo.workflow.definition.Definition
import com.memo.workflow.definition.ParallelMode
import com.memo.workflow.definition.ResubmitPolicy
import com.memo.workflow.definition.StepDef
import com.memo.workflow.definition.StepType
import com.memo.workflow.engine.DoaGroup
import com.memo.workflow.engine.ForumAsks
import com.memo.workflow.engine.RoundOutcome
import com.memo.workflow.engine.StepKind
import com.memo.workflow.engine.StepState
import com.memo.workflow.engine.TaskKind
import com.memo.workflow.engine.TaskState
import org.jooq.JSONB
import org.springframework.stereotype.Component
import tools.jackson.core.type.TypeReference
import tools.jackson.databind.json.JsonMapper
import java.time.Instant
import java.util.UUID

/**
 * The progress of an instance's current round (design E05 §6, §13; research Q1): its definition walked from the start,
 * each step that needs a person (or a committee) taken as the round recorded it, and the rest as the definition would
 * take it now: the branches already passed as they went, the others on the item's attributes today, the DoA's groups
 * as its pinned version matches, and the people as they resolve today. Three reads (the instance with its round, the
 * round's steps with their tasks, and the round's deciding actions); the attributes, the DoA and the committees only when
 * the walk needs them. Inside a tenant transaction.
 */
@Component
class StepProgressStore(
    private val tenantDsl: TenantDsl,
    private val definitions: CompiledDefinitions,
    private val json: JsonMapper,
    private val subjects: List<WorkflowSubject>,
    private val doa: DoaMatcher,
    private val resolvers: OrgResolvers,
    private val targets: List<EscalationTargets>,
    private val earlier: EarlierApprovals,
) {
    fun of(instanceId: UUID): List<StepProgress> {
        val head = head(instanceId) ?: return emptyList()
        val subject = subjects.firstOrNull { it.type == head.subjectType }
        val resolver = resolvers.resolver()
        val sources =
            ProgressSources(
                attributes = { subject?.attributeValues(head.subjectId).orEmpty() },
                doaGroups = { subject?.let { doa.match(head.doaVersionId, it, head.subjectId, head.initiator).groups }.orEmpty() },
                resolve = { assignee -> resolver.resolve(assignee, head.initiator).people },
                forums = { targets.flatMap { it.list() }.associateBy { it.key } },
            )
        val steps = steps(head.roundId)
        val actions = withEarlier(instanceId, head, actions(instanceId, head.round))
        val slots = ProgressPath(head, steps, actions, sources).slots()
        val lines = ProgressLines(head, actions, sources)
        return slots
            .zip(ProgressStates(head, steps, actions).of(slots))
            // A committee an approver asked is a line of the run it was asked in: it is not asked again by itself.
            .filterNot { (slot, raw) -> slot.ask != null && raw.state in NOT_YET }
            .map { (slot, raw) -> lines.of(slot, raw) }
    }

    private fun head(instanceId: UUID): ProgressHead? {
        val i = WORKFLOW_INSTANCE
        val r = WORKFLOW_ROUND
        return tenantDsl
            .current()
            .select(
                i.STATUS,
                i.INITIATOR_ID,
                i.SUBJECT_TYPE,
                i.SUBJECT_ID,
                i.DEFINITION_VERSION_ID,
                i.DOA_VERSION_ID,
                r.ID,
                r.NUMBER,
                r.OUTCOME,
                r.ROUTE,
                r.ROUTE_ENTRIES,
            ).from(i)
            .join(r)
            .on(r.INSTANCE_ID.eq(i.ID).and(r.NUMBER.eq(i.CURRENT_ROUND)))
            .where(i.ID.eq(instanceId))
            .fetchOne { row ->
                ProgressHead(
                    status = InstanceStatus.valueOf(row[i.STATUS]!!),
                    initiator = row[i.INITIATOR_ID]!!,
                    subjectType = row[i.SUBJECT_TYPE]!!,
                    subjectId = row[i.SUBJECT_ID]!!,
                    definition = definitions.get(row[i.DEFINITION_VERSION_ID]!!),
                    doaVersionId = row[i.DOA_VERSION_ID],
                    roundId = row[r.ID]!!,
                    round = row[r.NUMBER]!!,
                    outcome = RoundOutcome.valueOf(row[r.OUTCOME]!!),
                    route = json.route(row[r.ROUTE_ENTRIES], row[r.ROUTE]),
                )
            }
    }

    /** The round's steps in the order they were made, each with its tasks (oldest first). */
    private fun steps(roundId: UUID): List<StepRow> {
        val s = WORKFLOW_STEP
        val t = WORKFLOW_TASK
        val rows =
            tenantDsl
                .current()
                .select(
                    s.ID,
                    s.ORDINAL,
                    s.NODE_ID,
                    s.ROUTE_INDEX,
                    s.DOA_GROUP,
                    s.TYPE,
                    s.STATE,
                    s.NEEDED,
                    s.RESOLUTION,
                    t.ID,
                    t.ASSIGNEE_ID,
                    t.STATE,
                    t.KIND,
                    t.ON_BEHALF_OF,
                    t.CREATED_AT,
                    t.DUE_AT,
                ).from(s)
                .leftJoin(t)
                .on(t.STEP_ID.eq(s.ID))
                .where(s.ROUND_ID.eq(roundId))
                .orderBy(s.ORDINAL, t.CREATED_AT, t.ID)
                .fetch()
        return rows.groupBy { it[s.ID]!! }.values.map { group ->
            val step = group.first()
            val resolution = step[s.RESOLUTION]?.let { json.readValue(it.data(), DETAILS) }.orEmpty()
            StepRow(
                id = step[s.ID]!!,
                ordinal = step[s.ORDINAL]!!,
                nodeId = step[s.NODE_ID]!!,
                routeIndex = step[s.ROUTE_INDEX],
                doaGroup = step[s.DOA_GROUP],
                kind = StepKind.valueOf(step[s.TYPE]!!),
                state = StepState.valueOf(step[s.STATE]!!),
                needed = step[s.NEEDED],
                ask = ForumAsk.of(resolution),
                tasks =
                    group.mapNotNull { row ->
                        row[t.ID]?.let {
                            TaskRow(
                                assignee = row[t.ASSIGNEE_ID],
                                id = it,
                                state = TaskState.valueOf(row[t.STATE]!!),
                                kind = TaskKind.valueOf(row[t.KIND]!!),
                                onBehalfOf = row[t.ON_BEHALF_OF],
                                createdAt = row[t.CREATED_AT]!!.toInstant(),
                                dueAt = row[t.DUE_AT]?.toInstant(),
                            )
                        }
                    },
            )
        }
    }

    /** The round's actions that decide, carry, branch, escalate or stop, in order. */
    private fun actions(
        instanceId: UUID,
        round: Int,
    ): List<ActionRow> {
        val a = WORKFLOW_ACTION
        return tenantDsl
            .current()
            .select(a.SEQ, a.KIND, a.TASK_ID, a.ACTOR_ID, a.ACTING_FOR_ID, a.OCCURRED_AT, a.DETAILS)
            .from(a)
            .where(a.INSTANCE_ID.eq(instanceId), a.ROUND.eq(round), a.KIND.`in`(READ_KINDS.map { it.name }))
            .orderBy(a.SEQ)
            .fetch { r ->
                ActionRow(
                    seq = r.value1()!!,
                    kind = ActionKind.valueOf(r.value2()!!),
                    taskId = r.value3(),
                    actor = r.value4()!!,
                    actingFor = r.value5(),
                    at = r.value6()!!.toInstant(),
                    details = r.value7()?.let { json.readValue(it.data(), DETAILS) }.orEmpty(),
                )
            }
    }

    /**
     * [actions] with the approval behind each CARRY, and, in a `resume` round, a CARRY for each approval of the steps before
     * the one it started at, which stand without an action of their own: of each step's last run.
     */
    private fun withEarlier(
        instanceId: UUID,
        head: ProgressHead,
        actions: List<ActionRow>,
    ): List<ActionRow> {
        val resumes = head.definition.resubmitPolicy == ResubmitPolicy.RESUME
        val carried = resumes || actions.any { it.kind == ActionKind.CARRY }
        val given = if (head.round > 1 && carried) earlier.of(instanceId, head.round) else emptyList()
        val standing = if (resumes) lastRuns(given).map(::resumed) else emptyList()
        return standing + actions.map { if (it.kind == ActionKind.CARRY) it.carrying(given) else it }
    }

    private fun lastRuns(given: List<GivenApproval>): List<GivenApproval> =
        given
            .groupBy { Triple(it.nodeId, it.doaGroup, it.entry) }
            .values
            .flatMap { runs -> runs.filter { it.stepId == runs.last().stepId } }

    private fun resumed(given: GivenApproval) =
        ActionRow(given.seq, ActionKind.CARRY, null, given.holder, null, given.at, mapOf("step" to given.nodeId), given, resumed = true)

    private companion object {
        val DETAILS = object : TypeReference<Map<String, Any?>>() {}
        val READ_KINDS = DECISION_KINDS + STOP_KINDS + FORUM_KINDS + listOf(ActionKind.CARRY, ActionKind.ROUTE)
    }
}

private val DECISION_KINDS =
    listOf(ActionKind.APPROVE, ActionKind.RECOMMEND, ActionKind.RETURN, ActionKind.REJECT, ActionKind.SEND_BACK)
private val NOT_YET = setOf(StepProgressState.UPCOMING, StepProgressState.NOT_REACHED)
private val STOP_KINDS = listOf(ActionKind.WITHDRAW, ActionKind.CANCEL, ActionKind.RECALL)
private val FORUM_KINDS = listOf(ActionKind.ESCALATE_TO_FORUM, ActionKind.FORUM_DECIDED, ActionKind.FORUM_DECLINED)

/** The instance and its current round, as the progress reads them. */
private class ProgressHead(
    val status: InstanceStatus,
    val initiator: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val definition: Definition,
    val doaVersionId: UUID?,
    val roundId: UUID,
    val round: Int,
    val outcome: RoundOutcome,
    val route: List<RouteEntry>,
)

private class TaskRow(
    val id: UUID,
    val assignee: UUID?,
    val state: TaskState,
    val kind: TaskKind,
    val onBehalfOf: UUID?,
    val createdAt: Instant,
    val dueAt: Instant?,
)

/** An approver's own question to a committee (ADR-0086): the committee, who asked, and the step that waits for the answer. */
private class ForumAsk(
    val forum: String,
    val askedBy: UUID,
    val holds: UUID,
) {
    companion object {
        fun of(resolution: Map<String, Any?>): ForumAsk? {
            val holds = resolution[ForumAsks.HOLDS]?.toString() ?: return null
            return ForumAsk(
                forum = resolution[ForumAsks.FORUM].toString(),
                askedBy = UUID.fromString(resolution[ForumAsks.ASKED_BY].toString()),
                holds = UUID.fromString(holds),
            )
        }
    }
}

private class StepRow(
    val id: UUID,
    val ordinal: Int,
    val nodeId: String,
    val routeIndex: Int?,
    val doaGroup: Int?,
    val kind: StepKind,
    val state: StepState,
    val needed: Int?,
    val ask: ForumAsk?,
    val tasks: List<TaskRow>,
) {
    val key: SlotKey get() = SlotKey(nodeId, routeIndex, doaGroup, id.takeIf { ask != null })

    /** Held back while a committee an approver asked decides: the approvals it has stand. */
    val held: Boolean get() = state == StepState.PENDING && tasks.isNotEmpty()

    /** The decision tasks: consultations (opinions, questions) are not the step's. */
    val decisions: List<TaskRow> get() = tasks.filter { it.kind == TaskKind.DECIDE }
}

private class ActionRow(
    val seq: Long,
    val kind: ActionKind,
    val taskId: UUID?,
    val actor: UUID,
    val actingFor: UUID?,
    val at: Instant,
    val details: Map<String, Any?>,
    /** The approval a CARRY stands for. */
    val given: GivenApproval? = null,
    /** A CARRY made here for a step before the one a `resume` round started at. */
    val resumed: Boolean = false,
) {
    /** The definition step an automatic action names (`{"step": "<id>"}`). */
    val step: String? get() = details["step"] as? String

    /** Whether this action of a committee is [step]'s: a route's name the step itself, the others their definition step. */
    fun ofForum(
        slot: Slot,
        step: StepRow?,
    ): Boolean = details["stepId"]?.let { it == step?.id?.toString() } ?: (this.step == slot.node.id)

    /** This CARRY with the approval it stands for: its person's last one of the step. */
    fun carrying(approvals: List<GivenApproval>): ActionRow {
        val own =
            approvals.lastOrNull {
                it.nodeId == step && it.holder == actor &&
                    it.entry.let { entry -> entry == null || entry.userId == actor }
            }
        return ActionRow(seq, kind, taskId, actor, actingFor, at, details, own)
    }

    /** Whether this is the CARRY of [slot] in [route]: a route entry carries its own person's, or stands as the same entry. */
    fun carries(
        slot: Slot,
        route: List<RouteEntry>,
    ): Boolean {
        val entry = slot.routeIndex?.let(route::getOrNull)
        return when {
            kind != ActionKind.CARRY || step != slot.node.id -> false
            slot.routeIndex == null -> given == null || given.doaGroup == slot.doaGroup
            resumed -> given?.entry == entry
            else -> actor == entry?.userId
        }
    }
}

/** What the walk reads only when it needs it, each at most once. */
private class ProgressSources(
    attributes: () -> Map<String, Any?>,
    doaGroups: () -> List<DoaGroup>,
    val resolve: (Assignee) -> List<UUID>,
    forums: () -> Map<String, EscalationTarget>,
) {
    val attributes: Map<String, Any?> by lazy(attributes)
    val doaGroups: List<DoaGroup> by lazy(doaGroups)
    val forums: Map<String, EscalationTarget> by lazy(forums)
}

/**
 * A definition step as one line of the progress: a route entry ([routeIndex]), a DoA group ([doaGroup]) and a committee an
 * approver asked ([asked], its step) are lines of their own.
 */
private data class SlotKey(
    val nodeId: String,
    val routeIndex: Int?,
    val doaGroup: Int?,
    val asked: UUID?,
)

private class Slot(
    val node: StepDef,
    val routeIndex: Int? = null,
    val doaGroup: Int? = null,
    /** The committee that decides this line, by its key; null for a line of people. */
    val forum: String? = null,
    /** The step of a committee an approver asked. */
    val ask: StepRow? = null,
) {
    val key: SlotKey get() = SlotKey(node.id, routeIndex, doaGroup, ask?.id)
}

/** The lines of the round in the order the definition takes them, from its start to its end. */
private class ProgressPath(
    private val head: ProgressHead,
    private val steps: List<StepRow>,
    private val actions: List<ActionRow>,
    private val sources: ProgressSources,
) {
    private val definition = head.definition
    private val reached = steps.map { it.key }.toSet()

    fun slots(): List<Slot> {
        val slots = mutableListOf<Slot>()
        // A definition is a graph without cycles (the validator refuses them); the guard keeps a bad one from looping.
        val seen = mutableSetOf<String>()
        var at: String? = definition.start
        while (at != null && at != Definition.END && seen.add(at)) {
            val node = definition.stepsById[at] ?: break
            slots += of(node).flatMap { asked(it) + it }
            at = if (node.type == StepType.BRANCH) branch(node) else node.next
        }
        return slots
    }

    /** The committees asked by the approvers of [slot], in order: each decides before they do (ADR-0086). */
    private fun asked(slot: Slot): List<Slot> {
        val runs = steps.filter { it.key == slot.key }.map { it.id }.toSet()
        return steps.mapNotNull { step ->
            step.ask?.takeIf { it.holds in runs }?.let { Slot(slot.node, forum = it.forum, ask = step) }
        }
    }

    private fun of(node: StepDef): List<Slot> =
        when (node.type) {
            StepType.ROUTE -> head.route.mapIndexed { index, entry -> Slot(node, routeIndex = index, forum = entry.forumKey) }
            StepType.ESCALATE_TO_FORUM -> listOf(Slot(node, forum = node.forum))
            StepType.REVIEW, StepType.APPROVE, StepType.PARALLEL -> listOf(Slot(node))
            StepType.DOA -> (0 until groups(node)).map { Slot(node, doaGroup = it) }
            else -> emptyList()
        }

    /** The groups the DoA asks for, those already reached included; one line when it matched no rule (it waits for an administrator). */
    private fun groups(node: StepDef): Int {
        val reachedGroups =
            reached
                .filter { it.nodeId == node.id }
                .mapNotNull { it.doaGroup }
                .maxOrNull()
                ?.plus(1) ?: 0
        return maxOf(1, reachedGroups, sources.doaGroups.size)
    }

    /** The way a branch went in this round, or would go now on the item's attributes. */
    private fun branch(node: StepDef): String? {
        val taken = actions.lastOrNull { it.kind == ActionKind.ROUTE && it.step == node.id }?.details?.get("taken")
        return when (taken) {
            is Number -> node.branches.getOrNull(taken.toInt())?.next ?: node.otherwise
            OTHERWISE -> node.otherwise
            else -> node.branches.firstOrNull { holds(it.condition) }?.next ?: node.otherwise
        }
    }

    private fun holds(condition: String): Boolean =
        Conditions.compile(condition, definition.attributes).first?.let {
            (it.evaluate(sources.attributes) as? ConditionOutcome.Value)?.result
        } == true

    private companion object {
        const val OTHERWISE = "otherwise"
    }
}

/** A line's state before its place in the round is taken into account, with the action that decided it. */
private class Raw(
    val state: StepProgressState,
    val step: StepRow?,
    val outcome: StepOutcome? = null,
    val action: ActionRow? = null,
)

/** Each line's state from its latest step and the round's actions, then its place: after the current step, after a stop. */
private class ProgressStates(
    private val head: ProgressHead,
    steps: List<StepRow>,
    private val actions: List<ActionRow>,
) {
    /** The latest activation of each line: a step that ran again (send back, staff change, recusal) shows its last run. */
    private val latest: Map<SlotKey, StepRow> = steps.groupBy { it.key }.mapValues { (_, runs) -> runs.maxBy { it.ordinal } }
    private val decidedBy: Map<UUID, ActionRow> =
        actions.filter { it.kind in DECISION_KINDS && it.taskId != null }.associateBy { checkNotNull(it.taskId) }

    fun of(slots: List<Slot>): List<Raw> = placed(resumedPast(slots, slots.map(::raw)))

    private fun raw(slot: Slot): Raw {
        val step = latest[slot.key]
        return when (step?.state) {
            null -> unstarted(slot)
            StepState.ACTIVE -> Raw(StepProgressState.CURRENT, step)
            StepState.DONE -> if (step.kind == StepKind.FORUM) forumDecided(slot, step) else decided(slot, step)
            StepState.SKIPPED -> skipped(slot, step)
            StepState.PENDING -> Raw(StepProgressState.UPCOMING, step)
        }
    }

    /** Not reached as a step: an approval carried over from the last round, a committee told without waiting, or still to come. */
    private fun unstarted(slot: Slot): Raw {
        val carried = carry(slot)
        val told =
            actions.lastOrNull { it.kind == ActionKind.ESCALATE_TO_FORUM && it.step == slot.node.id }?.takeIf {
                slot.node.type == StepType.ESCALATE_TO_FORUM && !slot.node.wait
            }
        return when {
            carried != null -> Raw(StepProgressState.DONE, null, positive(slot.node), carried)
            told != null -> Raw(StepProgressState.DONE, null, action = told)
            else -> Raw(StepProgressState.UPCOMING, null)
        }
    }

    private fun decided(
        slot: Slot,
        step: StepRow,
    ): Raw {
        val action = step.tasks.mapNotNull { decidedBy[it.id] }.maxByOrNull { it.seq }
        return when (action?.kind) {
            ActionKind.APPROVE -> Raw(StepProgressState.DONE, step, StepOutcome.APPROVED, action)

            ActionKind.RECOMMEND -> Raw(StepProgressState.DONE, step, StepOutcome.RECOMMENDED, action)

            ActionKind.RETURN -> Raw(StepProgressState.RETURNED, step, StepOutcome.RETURNED, action)

            ActionKind.REJECT -> Raw(StepProgressState.REJECTED, step, StepOutcome.REJECTED, action)

            // Sent back to an earlier step: it runs again once the round gets back to it.
            ActionKind.SEND_BACK -> Raw(StepProgressState.UPCOMING, step)

            else -> Raw(StepProgressState.DONE, step, positive(slot.node), action)
        }
    }

    /** A committee step ends with the forum's decision (ADR-0058): approved or noted go on; rejected, returned or declined stop. */
    private fun forumDecided(
        slot: Slot,
        step: StepRow,
    ): Raw {
        val action = actions.lastOrNull { it.kind in FORUM_ENDS && it.ofForum(slot, step) }
        val outcome = action?.details?.get("outcome")
        val back = action?.kind == ActionKind.FORUM_DECLINED || outcome == RETURNED
        return when {
            back -> Raw(StepProgressState.RETURNED, step, StepOutcome.RETURNED, action)
            outcome == REJECTED -> Raw(StepProgressState.REJECTED, step, StepOutcome.REJECTED, action)
            else -> Raw(StepProgressState.DONE, step, StepOutcome.APPROVED, action)
        }
    }

    /** Skipped: the step that waited when the round was withdrawn, cancelled or recalled; an approval carried over; or not reached. */
    private fun skipped(
        slot: Slot,
        step: StepRow,
    ): Raw {
        val held = step.kind == StepKind.FORUM || step.decisions.any { it.state == TaskState.CANCELLED }
        val stop = actions.lastOrNull { it.kind in STOP_KINDS }
        val carried = carry(slot)
        return when {
            head.outcome in STOPPED_ROUNDS && held -> Raw(StepProgressState.STOPPED, step, action = stop)
            carried != null -> Raw(StepProgressState.DONE, step, positive(slot.node), carried)
            else -> Raw(StepProgressState.UPCOMING, step)
        }
    }

    /** The CARRY of this line's approval from the last round (`skip-unchanged`): a route entry carries its own person's. */
    private fun carry(slot: Slot): ActionRow? = actions.lastOrNull { it.carries(slot, head.route) }

    /** The committees before the step a `resume` round started at have decided in an earlier round, and are not asked again. */
    private fun resumedPast(
        slots: List<Slot>,
        raws: List<Raw>,
    ): List<Raw> {
        if (head.round == 1 || head.definition.resubmitPolicy != ResubmitPolicy.RESUME) return raws
        val start = raws.indexOfFirst { it.step != null }
        return raws.mapIndexed { index, raw ->
            val decided = index < start && slots[index].forum != null && raw.state == StepProgressState.UPCOMING
            if (decided) Raw(StepProgressState.DONE, null, StepOutcome.APPROVED) else raw
        }
    }

    /**
     * While the round runs, every line after the current step is still to come (a send back runs them again); once it has
     * ended, every line after the step that stopped it, and any it never reached, was not reached.
     */
    private fun placed(raws: List<Raw>): List<Raw> {
        val live = head.status == InstanceStatus.RUNNING
        val pivot =
            if (live) {
                raws.indexOfFirst { it.state == StepProgressState.CURRENT }
            } else {
                raws.indexOfFirst { it.state in STOPPING }
            }
        val later = if (live) StepProgressState.UPCOMING else StepProgressState.NOT_REACHED
        return raws.mapIndexed { index, raw ->
            val beyond = pivot in 0 until index
            val waiting = raw.state == StepProgressState.UPCOMING || (!live && raw.state == StepProgressState.CURRENT)
            if (beyond || waiting) Raw(later, raw.step) else raw
        }
    }

    private fun positive(node: StepDef): StepOutcome = if (node.type == StepType.REVIEW) StepOutcome.RECOMMENDED else StepOutcome.APPROVED

    private companion object {
        val STOPPED_ROUNDS = setOf(RoundOutcome.WITHDRAWN, RoundOutcome.CANCELLED, RoundOutcome.RECALLED)
        val STOPPING = setOf(StepProgressState.RETURNED, StepProgressState.REJECTED, StepProgressState.STOPPED)
        val FORUM_ENDS = setOf(ActionKind.FORUM_DECIDED, ActionKind.FORUM_DECLINED)
        const val RETURNED = "RETURNED"
        const val REJECTED = "REJECTED"
    }
}

/** A line with its state as the progress shows it: who, how they decide, when, and the committee of a committee step. */
private class ProgressLines(
    private val head: ProgressHead,
    private val actions: List<ActionRow>,
    private val sources: ProgressSources,
) {
    fun of(
        slot: Slot,
        raw: Raw,
    ): StepProgress {
        val reached = raw.state !in NOT_YET
        val who = who(slot, raw)
        val current = raw.state == StepProgressState.CURRENT
        val open =
            raw.step
                ?.decisions
                ?.filter { it.state == TaskState.OPEN }
                .orEmpty()
                .takeIf { current }
        // A delegate acts for the holder who delegated the task (design E03 §4.4).
        val delegator =
            raw.action
                ?.taskId
                ?.let { id -> raw.step?.tasks?.firstOrNull { it.id == id } }
                ?.onBehalfOf
        return StepProgress(
            round = head.round,
            nodeId = slot.node.id,
            name = slot.node.name.takeIf { slot.ask == null },
            routeIndex = slot.routeIndex,
            routeEntry = slot.routeIndex?.let { head.route.getOrNull(it) },
            doaGroup = slot.doaGroup,
            who = who,
            mode = mode(slot, raw.step, who),
            state = raw.state,
            outcome = raw.outcome.takeIf { reached },
            actedBy = raw.action?.actor.takeIf { reached },
            actingFor = (raw.action?.actingFor ?: delegator ?: open?.firstNotNullOfOrNull { it.onBehalfOf }).takeIf { reached },
            actedAt = raw.action?.at.takeIf { reached },
            since = since(slot, raw.step).takeIf { reached },
            dueAt = open?.mapNotNull { it.dueAt }?.minOrNull(),
            forum = forum(slot),
            askedBy = slot.ask?.ask?.askedBy,
            approves = slot.forum == null && slot.node.type in PlannedSteps.APPROVING,
            seats = seats(slot, raw.step, who),
            approvals = approvals(slot, raw),
        )
    }

    private fun seats(
        slot: Slot,
        step: StepRow?,
        who: List<UUID>,
    ): Int = if (mode(slot, step, who) == GroupMode.ALL) who.size.coerceAtLeast(1) else needed(slot, step) ?: 1

    private fun needed(
        slot: Slot,
        step: StepRow?,
    ): Int? = step?.needed ?: slot.doaGroup?.let { sources.doaGroups.getOrNull(it)?.needed }

    /** The approvals the line stands on: of its tasks, or carried over; none when it is still to come or to run again. */
    private fun approvals(
        slot: Slot,
        raw: Raw,
    ): List<StepApproval> {
        val runs = raw.state == StepProgressState.DONE || raw.state == StepProgressState.CURRENT || raw.step?.held == true
        val latest = raw.action?.takeIf { runs && it.kind == ActionKind.CARRY }
        val tasks =
            raw.step
                ?.tasks
                .orEmpty()
                .associateBy { it.id }
        return when {
            !runs -> {
                emptyList()
            }

            latest != null -> {
                carried(slot, latest).map { it.given?.standing() ?: StepApproval(it.actor, null, it.seq, it.at, true) }
            }

            else -> {
                actions
                    .filter { it.kind == ActionKind.APPROVE && it.taskId in tasks }
                    .map { StepApproval(it.actor, it.actingFor ?: tasks[it.taskId]?.onBehalfOf, it.seq, it.at) }
            }
        }
    }

    /** The CARRYs of a line that [latest] is one of: a route's person has one; the others, each of their people's. */
    private fun carried(
        slot: Slot,
        latest: ActionRow,
    ): List<ActionRow> = actions.filter { it == latest || ((latest.resumed || slot.routeIndex == null) && it.carries(slot, head.route)) }

    /** Who holds or held the step (a group's members all); for a line still to come, who it would go to today. */
    private fun who(
        slot: Slot,
        raw: Raw,
    ): List<UUID> {
        val tasks = raw.step?.decisions.orEmpty()
        val carried = raw.action?.takeIf { it.kind == ActionKind.CARRY }
        return when {
            tasks.isNotEmpty() -> tasks.filter { it.state !in HANDED_ON }.mapNotNull { it.assignee }.distinct()
            carried != null -> carried(slot, carried).map { it.actor }.distinct()
            else -> planned(slot)
        }
    }

    private fun planned(slot: Slot): List<UUID> {
        val entry = slot.routeIndex?.let { head.route.getOrNull(it) }
        val node = slot.node
        val group = slot.doaGroup
        val assignees =
            when {
                entry != null -> {
                    (listOf(entry) + entry.group?.members.orEmpty()).mapNotNull(::assignee)
                }

                group != null -> {
                    sources.doaGroups
                        .getOrNull(group)
                        ?.members
                        .orEmpty()
                }

                slot.forum != null -> {
                    emptyList()
                }

                else -> {
                    listOfNotNull(node.assignee) + node.assignees
                }
            }
        return assignees.flatMap(sources.resolve).distinct()
    }

    private fun assignee(entry: RouteEntry): Assignee? =
        entry.userId?.let { Assignee(AssigneeKind.PERSON, userId = it) }
            ?: entry.positionId?.let { Assignee(AssigneeKind.POSITION, positionId = it) }

    /** How several holders decide: a group's or parallel step's rule, or the approvals a shared step needs. */
    private fun mode(
        slot: Slot,
        step: StepRow?,
        who: List<UUID>,
    ): GroupMode? {
        val group = slot.routeIndex?.let { head.route.getOrNull(it) }?.group
        val needed = needed(slot, step)
        return when {
            group != null -> group.mode
            slot.forum != null -> null
            slot.node.type == StepType.PARALLEL -> if (slot.node.mode == ParallelMode.ALL) GroupMode.ALL else GroupMode.ANY
            who.size < 2 -> null
            (needed ?: 1) >= who.size -> GroupMode.ALL
            else -> GroupMode.ANY
        }
    }

    /**
     * When the step was reached: its first decision task (of its latest run, after a committee its approver asked), or the
     * escalation to its committee.
     */
    private fun since(
        slot: Slot,
        step: StepRow?,
    ): Instant? {
        val tasks = step?.decisions.orEmpty()
        return tasks.filter { it.state != TaskState.CANCELLED }.ifEmpty { tasks }.minOfOrNull { it.createdAt }
            ?: actions.lastOrNull { it.kind == ActionKind.ESCALATE_TO_FORUM && it.ofForum(slot, step) }?.at
    }

    private fun forum(slot: Slot): StepForum? =
        slot.forum?.let { key ->
            val target = sources.forums[key]
            StepForum(key, target?.id, target?.name ?: key, waits = slot.node.type != StepType.ESCALATE_TO_FORUM || slot.node.wait)
        }

    private companion object {
        /** Tasks whose holder no longer holds the step: they handed it on, or an administrator moved it. */
        val HANDED_ON = setOf(TaskState.TRANSFERRED, TaskState.REASSIGNED)
    }
}
