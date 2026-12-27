package com.memo.workflow.internal

import com.memo.workflow.EscalationTargets
import com.memo.workflow.GroupMode
import com.memo.workflow.RouteEntry
import com.memo.workflow.StepForum
import com.memo.workflow.StepProgress
import com.memo.workflow.StepProgressState
import com.memo.workflow.WorkflowRefusedException
import com.memo.workflow.WorkflowSubject
import com.memo.workflow.definition.Definition
import com.memo.workflow.definition.ParallelMode
import com.memo.workflow.definition.StepDef
import com.memo.workflow.definition.StepType
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The steps an item not yet started would take if its initiator started it now: the newest published version of its
 * definition run by the [DefinitionSimulator] on the item's attributes today, committees approving, as lines of the
 * round's progress, each PLANNED. Only the lines the progress shows once it runs (people's steps, DoA groups, route
 * entries, committees); branches and notifications are left out. A run that stops at a step nobody could hold today
 * (a vacant position, rules not in force) gives the steps up to and with that one, which names nobody, so the author
 * sees where it would wait. Empty when the run cannot be planned: no published version, a refusal, or the command
 * limit. Writes nothing. Inside a tenant transaction.
 */
@Component
class PlannedSteps(
    private val definitions: DefinitionStore,
    private val compiled: CompiledDefinitions,
    private val subjects: List<WorkflowSubject>,
    private val simulator: DefinitionSimulator,
    private val targets: List<EscalationTargets>,
) {
    fun of(
        subjectType: String,
        subjectId: UUID,
        initiator: UUID,
        definitionKey: String,
        route: List<RouteEntry>,
    ): List<StepProgress> {
        val subject = subjects.singleOrNull { it.type == subjectType }
        val definition = definitions.newestPublished(definitionKey)?.let(compiled::get)
        if (subject == null || definition == null) return emptyList()
        val steps = simulated(definition, subjectType, initiator, subject.attributeValues(subjectId), route)
        val lines = steps.map { definition.step(it.nodeId) to it }.filter { (node, _) -> node.type in LINES }
        val forums by lazy { targets.flatMap { it.list() }.associateBy { it.key } }
        return lines.map { (node, step) ->
            val entry = step.routeIndex?.let(route::getOrNull)
            val who = step.people.map { it.id }.distinct()
            StepProgress(
                round = 1,
                nodeId = node.id,
                name = node.name,
                routeIndex = step.routeIndex,
                routeEntry = entry,
                doaGroup = step.group,
                who = who,
                mode = mode(node, entry, step.needed, who),
                state = StepProgressState.PLANNED,
                actingFor = step.people.singleOrNull()?.actingFor,
                forum =
                    (entry?.forumKey ?: node.forum?.takeIf { node.type == StepType.ESCALATE_TO_FORUM })?.let { key ->
                        val target = forums[key]
                        StepForum(key, target?.id, target?.name ?: key, waits = entry != null || node.wait)
                    },
                approves = entry?.forumKey == null && node.type in APPROVING,
                seats = if (mode(node, entry, step.needed, who) == GroupMode.ALL) who.size.coerceAtLeast(1) else step.needed ?: 1,
            )
        }
    }

    /** The steps of a run, committees approving, to its end or the step it stops at; none when it is refused or runs too long. */
    private fun simulated(
        definition: Definition,
        subjectType: String,
        initiator: UUID,
        attributes: Map<String, Any?>,
        route: List<RouteEntry>,
    ): List<SimulatedStep> =
        try {
            simulator
                .simulate(definition, subjectType, initiator, attributes, route, throughForums = true)
                .takeIf { it.ended != SimulationEnd.LIMIT }
                ?.steps
                .orEmpty()
        } catch (_: WorkflowRefusedException) {
            emptyList()
        }

    /** As the progress of a running round says it: a group's or parallel step's rule, or the decisions a shared step needs. */
    private fun mode(
        node: StepDef,
        entry: RouteEntry?,
        needed: Int?,
        who: List<UUID>,
    ): GroupMode? {
        // Read once: a smart cast reads the getter twice, which SpotBugs takes for a possible null.
        val group = entry?.group
        return when {
            group != null -> group.mode
            node.type == StepType.PARALLEL -> if (node.mode == ParallelMode.ALL) GroupMode.ALL else GroupMode.ANY
            who.size < 2 -> null
            (needed ?: 1) >= who.size -> GroupMode.ALL
            else -> GroupMode.ANY
        }
    }

    internal companion object {
        /** The steps whose decision is an approval (a review recommends, a committee decides in its meeting). */
        val APPROVING = setOf(StepType.ROUTE, StepType.APPROVE, StepType.PARALLEL, StepType.DOA)

        /** The definition steps the progress shows as lines (as the progress of a running round does). */
        private val LINES = APPROVING + StepType.REVIEW + StepType.ESCALATE_TO_FORUM
    }
}
