package com.memo.workflow.engine

import com.memo.workflow.ActionKind
import com.memo.workflow.definition.Definition

/**
 * An approver asks a forum to decide before they do (ADR-0086). Their step is held as it is: the approvals it has stay,
 * its open tasks close, and the item waits at a FORUM step of its own. When the forum decides for it, the same people get
 * their tasks again, so an approval is never skipped and never given twice; rejected or returned, the round ends as at any
 * forum step ([ForumSteps]). Pure, like [Transition].
 */
internal class ForumAsks(
    private val steps: Activations,
    private val people: HeldPeople,
    private val definition: Definition,
) {
    fun ask(
        state: InstanceState,
        command: AskForum,
    ): Outcome {
        val (step, task) = state.guardedTask(command.taskId)
        val open = step.tasks.filter { it.state == TaskState.OPEN }
        val closed = open.map { it.id }.toSet()
        val held =
            state.round.replaceStep(step.id) { current ->
                current.copy(
                    state = StepState.PENDING,
                    tasks = current.tasks.map { if (it.id in closed) it.copy(state = TaskState.CANCELLED, waiting = false) else it },
                )
            }
        val waiting = steps.forum(held, definition.step(step.nodeId), command.forum, null)
        val resolution =
            mapOf(
                FORUM to command.forum,
                ASKED_BY to command.actor.toString(),
                HOLDS to step.id.toString(),
                TASKS to open.filter { it.kind == TaskKind.DECIDE }.map { it.id.toString() },
            )
        val asked = waiting.copy(resolution = resolution)
        val details = mapOf("step" to step.nodeId, "forum" to command.forum, "stepId" to asked.id.toString())
        return Outcome(
            state.copy(round = held.copy(steps = held.steps + asked)),
            record(ActionKind.ESCALATE_TO_FORUM, state, task.id, command.actor, command.remark).copy(details = details),
            open.map { Effect.TaskClosed(it.id, TaskState.CANCELLED, null) } +
                Effect.EscalateToForum(step.nodeId, command.forum, asked.id),
        )
    }

    /** [asked] is done in [closed]: the step it held is active again, with a task for each it had open. */
    fun resume(
        state: InstanceState,
        closed: Round,
        asked: Step,
        action: ActionRecord,
    ): Outcome {
        val held = closed.step(checkNotNull(asked.holds))
        val before = (asked.resolution?.get(TASKS) as? List<*>).orEmpty().map { it.toString() }.toSet()
        val open = held.tasks.filter { it.id.toString() in before }
        val now = people.now(closed, held, state.initiator)?.takeIf { people.changed(held, it) }
        val again = if (now == null) open.map(steps::again) else people.tasks(held, open, now, steps)
        val back =
            held.copy(
                state = StepState.ACTIVE,
                tasks = held.tasks + again,
                assignee = if (now == null) held.assignee else held.assignee?.let { again.firstNotNullOfOrNull(HeldPeople::holder) },
                resolution = if (now == null) held.resolution else held.resolution.orEmpty() + now.record,
                claimedBy = held.claimedBy?.takeIf { claimer -> again.any { it.assignee == claimer } },
            )
        val round = closed.replaceStep(held.id) { back }
        return Outcome(state.copy(round = round), action, again.map { Effect.TaskCreated(held.id, it) })
    }

    companion object {
        const val FORUM = "forum"
        const val ASKED_BY = "askedBy"
        const val HOLDS = "holds"
        private const val TASKS = "tasks"

        /**
         * Who may ask: the holder of an approval they could give now, with the question; not on a review step, and not
         * where the definition alone says who decides (it takes no route).
         */
        fun refusal(
            state: InstanceState,
            command: AskForum,
            routed: Boolean,
        ): Refusal? {
            val refused = Guards.taskAction(state, command.actor, command.taskId)
            if (refused != null) return refused
            val (step, task) = state.guardedTask(command.taskId)
            return when {
                task.kind != TaskKind.DECIDE || step.kind == StepKind.REVIEW || !routed -> Refusal.ACTION_NOT_ALLOWED
                task.waiting -> Refusal.WAITING_FOR_ANSWER
                else -> Remarks.refusal(command.remark, required = true)
            }
        }
    }
}
