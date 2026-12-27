package com.memo.workflow.engine

import com.memo.workflow.ActionKind
import com.memo.workflow.definition.Definition
import com.memo.workflow.definition.StepType
import java.util.UUID

/**
 * The people of a step that was held while a committee decided (ADR-0086), when the positions or roles it was resolved from
 * changed meanwhile. The approvals given stay, whoever still has to decide gets it back, and the place of someone who no
 * longer holds the position goes to who does now, or waits for an administrator. Pure, like [Transition].
 */
internal class HeldPeople(
    private val context: TransitionContext,
    private val definition: Definition,
) {
    private val candidates = Candidates(context)

    /** Who [step] would go to if it were reached now; null for one that names a person, which stays theirs. */
    fun now(
        round: Round,
        step: Step,
        initiator: UUID,
    ): Found? {
        val node = definition.step(step.nodeId)
        val index = step.routeIndex
        val entry = index?.let(round.route::getOrNull)
        val group = step.doaGroup ?: 0
        return when {
            entry != null -> {
                if (entry.userId != null) null else candidates.of(node, initiator, round, members = entry.members(index))
            }

            node.type == StepType.DOA -> {
                context
                    .doa()
                    .groups
                    .getOrNull(group)
                    ?.let { candidates.of(node, initiator, round, members = Members(it.members, group = group)) }
            }

            else -> {
                candidates.of(node, initiator, round)
            }
        }
    }

    /** Whether [now] resolves to other people than [held] was resolved to. */
    fun changed(
        held: Step,
        now: Found,
    ): Boolean = slots(held.resolution) != slots(now.record)

    /** The tasks [held] gets in place of its [open] ones, for the people [now]. */
    fun tasks(
        held: Step,
        open: List<Task>,
        now: Found,
        steps: Activations,
    ): List<Task> {
        val before = slots(held.resolution)
        val today = slots(now.record)
        val stay = today.flatten().toSet()
        // A task that was handed to somebody outside the resolution stays with them while the places are as they were.
        val resolved = before.flatten().toSet()
        val kept = open.filter { task -> holder(task)?.let { it in stay || it !in resolved } == true }
        val said = held.tasks.filter { it.state == TaskState.COMPLETED && it.kind == TaskKind.DECIDE }
        val known = (kept + said).mapNotNull(::holder).toSet()
        val taken = taken(before, today, open.mapNotNull(::holder).toSet() - stay)
        val again = kept.map(steps::again) + taken.filter { it in now.people && it !in known }.map(steps::newTask)
        val missing = needed(held, said.size + open.size) - said.count { it.outcome != ActionKind.REJECT } - again.size
        return again + List(missing.coerceAtLeast(0)) { steps.again(VACANT) }
    }

    /** Who is new to a place of [today] that somebody [leaving] had not decided in, or that was vacant [before]. */
    private fun taken(
        before: List<Set<UUID>>,
        today: List<Set<UUID>>,
        leaving: Set<UUID>,
    ): Set<UUID> =
        today
            .flatMapIndexed { at, people ->
                val old = before.getOrElse(at) { emptySet() }
                if (old.isEmpty() || old.any { it in leaving }) people - old else emptySet()
            }.toSet()

    private fun needed(
        held: Step,
        people: Int,
    ): Int = held.needed ?: if (held.kind == StepKind.PARALLEL) Parallel.needed(definition.step(held.nodeId), people) else 1

    /** The people each assignee of a step was resolved to, in the step's order. */
    private fun slots(resolution: Map<String, Any?>?): List<Set<UUID>> =
        (resolution?.get("resolved") as? List<*>).orEmpty().filterIsInstance<Map<*, *>>().map { entry ->
            (entry["people"] as? List<*>).orEmpty().map { UUID.fromString(it.toString()) }.toSet()
        }

    companion object {
        private val VACANT = Task(UUID(0, 0), null, TaskState.OPEN)

        /** Whose decision [task] is: a substitute's is that of the person they act for. */
        fun holder(task: Task): UUID? = task.onBehalfOf ?: task.assignee
    }
}
