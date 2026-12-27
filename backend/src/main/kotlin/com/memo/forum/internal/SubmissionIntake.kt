package com.memo.forum.internal

import com.memo.audit.AuditLog
import com.memo.common.web.refuseIf
import com.memo.forum.ForumStatus
import com.memo.forum.SubmissionPurpose
import com.memo.forum.SubmissionStatus
import com.memo.workflow.ActionKind
import com.memo.workflow.InstanceStatus
import com.memo.workflow.WorkflowActionTaken
import com.memo.workflow.WorkflowEscalatedToForum
import com.memo.workflow.WorkflowInstanceEnded
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Submissions come and go with their workflow items (ADR-0059): an escalation queues one in the escalating transaction
 * (an inactive forum refuses the action that led there); an item that ends while waiting closes its submission.
 */
@Component
class SubmissionIntake(
    private val store: SubmissionStore,
    private val forums: ForumStore,
    private val support: SubmissionSupport,
    private val notifier: SubmissionNotifier,
    private val audit: AuditLog,
) {
    @EventListener
    fun onEscalated(event: WorkflowEscalatedToForum) {
        val forum = forums.findByKey(event.forumKey)
        refuseIf(forum == null || forum.status != ForumStatus.ACTIVE, "FORUM_INACTIVE") {
            "The committee ${event.forumKey} is not active; the item cannot be sent to it."
        }
        checkNotNull(forum)
        val author = event.initiatorId ?: actor()
        val id =
            store.insert(
                newSubmission(
                    forumId = forum.id,
                    subjectType = event.subjectType,
                    subjectId = event.subjectId,
                    instanceId = event.instanceId,
                    purpose = if (event.waitingStepId != null) SubmissionPurpose.DECISION else SubmissionPurpose.INFORMATION,
                    submittedBy = author,
                    submittedAt = store.now().toInstant(),
                ).copy(
                    stepId = event.waitingStepId,
                    previousId = store.latest(forum.id, event.subjectType, event.subjectId)?.id,
                    askedBy = event.askedBy,
                    message = event.question,
                ),
            )
        val row = checkNotNull(store.find(id))
        audit.record("forum.submission.created", ForumSubmissions.OBJECT_TYPE, id.toString(), after = ForumSubmissions.audited(row))
        notifier.received(forum, row)
        support.changed(row)
    }

    /**
     * An item that ends while waiting closes its open submissions; pass-through ones stay for information. One sent for
     * discussion (ADR-0086) stays through an approval or a rejection, and closes when the item is withdrawn or cancelled.
     */
    @EventListener
    fun onEnded(event: WorkflowInstanceEnded) =
        withdraw(event.instanceId, event.status) { it.waits || (it.sentBy != null && event.status in TAKEN_BACK) }

    /** Pulled back by its initiator before the committee decided: nothing waits for it any more (ADR-0086). */
    @EventListener
    fun onAction(event: WorkflowActionTaken) {
        if (event.kind == ActionKind.RECALL) withdraw(event.instanceId, event.status) { it.waits }
    }

    private fun withdraw(
        instanceId: UUID,
        status: InstanceStatus,
        which: (SubmissionRow) -> Boolean,
    ) = store.openOf(instanceId).filter(which).forEach { row ->
        if (store.move(row, SubmissionStatus.WITHDRAWN, row.version)) {
            audit.record(
                "forum.submission.withdrawn",
                ForumSubmissions.OBJECT_TYPE,
                row.id.toString(),
                after = mapOf("status" to status.name),
            )
            support.changed(row)
        }
    }

    private companion object {
        val TAKEN_BACK = setOf(InstanceStatus.WITHDRAWN, InstanceStatus.CANCELLED)
    }
}
