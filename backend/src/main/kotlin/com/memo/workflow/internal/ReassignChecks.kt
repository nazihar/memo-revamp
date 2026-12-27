package com.memo.workflow.internal

import com.memo.workflow.InstanceStatus
import com.memo.workflow.ReassignBlock
import com.memo.workflow.WorkflowRefusedException
import com.memo.workflow.WorkflowSubject
import com.memo.workflow.engine.Guards
import com.memo.workflow.engine.Refusal
import com.memo.workflow.engine.TaskState
import com.memo.workflow.internal.WorkflowRunner.Companion.INSTANCE_NOT_FOUND
import com.memo.workflow.internal.WorkflowRunner.Companion.TASK_NOT_FOUND
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The check before a reassign (redesign E07 X3): whether each candidate may take an open task, by the reassign's own
 * rules ([Guards.reassignCandidate]). Reads the run once, without locking it, and changes nothing. In a tenant transaction.
 */
@Component
class ReassignChecks(
    private val instances: InstanceStore,
    private val subjects: List<WorkflowSubject>,
    private val kept: PrivateSubjects,
) {
    /**
     * Null for each of [candidates] who may take the open task [taskId], else why not. Refused as the reassign is when
     * the task is missing, not open, or its item is not running.
     */
    fun check(
        taskId: UUID,
        candidates: Collection<UUID>,
    ): Map<UUID, ReassignBlock?> {
        val instanceId = instances.instanceOfTask(taskId) ?: refuse(TASK_NOT_FOUND)
        val ref = instances.subjectOfInstance(instanceId) ?: refuse(INSTANCE_NOT_FOUND)
        kept.requireOpen(ref, TASK_NOT_FOUND)
        val subject = subjects.single { it.type == ref.type }
        val loaded = instances.load(instanceId, lock = false) ?: refuse(INSTANCE_NOT_FOUND)
        val state = loaded.state
        val task = state.findTask(taskId)?.second ?: refuse(TASK_NOT_FOUND)
        when {
            state.status != InstanceStatus.RUNNING -> refuse(Refusal.WRONG_STATE.name)
            task.state != TaskState.OPEN -> refuse(Refusal.TASK_NOT_OPEN.name)
        }
        val ineligible = subject.ineligible(loaded.subjectId, candidates)
        return candidates.associateWith { candidate ->
            Guards.reassignCandidate(state, taskId, candidate, subject.initiatorTakesPart, ineligible::get)
        }
    }
}

private fun refuse(reason: String): Nothing = throw WorkflowRefusedException(reason)
