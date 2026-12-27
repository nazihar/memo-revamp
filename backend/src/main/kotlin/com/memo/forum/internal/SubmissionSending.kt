package com.memo.forum.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.forum.ForumStatus
import com.memo.forum.SubmissionPurpose
import com.memo.memo.MemoReaders
import com.memo.memo.MemoSharing
import com.memo.memo.SharedMemo
import com.memo.workflow.MyTask
import com.memo.workflow.TaskRole
import com.memo.workflow.WorkflowForums
import com.memo.workflow.WorkflowQueries
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * A person sends a memo to a committee for discussion (ADR-0086): its author, a co-author or an approver, to any active
 * committee within their clearance, whatever the memo's type planned. It joins the committee's queue like any paper, and
 * the memo's approvals carry on: nothing waits on it. The approver whose turn it is may ask for a decision instead, which the
 * memo then waits for. The committee's officers read the memo while it is there (ADR-0059).
 * Inside a tenant transaction.
 */
@Service
class SubmissionSending(
    private val store: SubmissionStore,
    private val forums: ForumStore,
    private val cleared: ClearedForums,
    private val memos: MemoSharing,
    private val workflow: WorkflowQueries,
    private val waits: WorkflowForums,
    private val support: SubmissionSupport,
    private val notifier: SubmissionNotifier,
    private val audit: AuditLog,
) {
    fun send(
        memoId: UUID,
        request: SendToForumRequest,
        /** Who sends it, when a secretary accepts what they asked for earlier (ADR-0088); null: the actor. */
        sender: UUID? = null,
    ): SubmissionRow {
        val memo = (if (sender == null) memos.lock(memoId) else memos.lockFor(memoId, sender)) ?: throw ForumNotFoundException("memo")
        val asks = request.purpose == SubmissionPurpose.DECISION
        val task = if (asks) workflow.myTask(MemoReaders.SUBJECT_TYPE, memoId, actor()) else null
        if (task == null && !memo.mayShare) throw ForbiddenException(null)
        // The memo's row is locked: two sends of it follow each other, and the second finds the first.
        val instance = workflow.viewOf(MemoReaders.SUBJECT_TYPE, memoId)?.takeIf { memo.submitted }
        refuseIf(instance == null, "NOT_SUBMITTED") { "Submit the memo first; a withdrawn or imported memo cannot be sent." }
        val forum = forums.find(request.forumId)?.takeIf { it.status == ForumStatus.ACTIVE && cleared.check()(it) }
        val text = request.message?.trim()?.ifEmpty { null }
        requireNoProblems(
            listOfNotNull(
                FieldProblem("forumId", "unknown", "No such active committee.").takeIf { forum == null },
                support.tooLong("message", text),
                FieldProblem("message", "required", "Say what the committee should decide.").takeIf { asks && text == null },
                FieldProblem("purpose", "unsupported", "Send a memo for discussion or for a decision.")
                    .takeIf { request.purpose == SubmissionPurpose.INFORMATION },
            ),
        )
        checkNotNull(forum)
        refuseIf(
            asks && !memo.openRoute,
            "ACTION_NOT_ALLOWED",
        ) { "The memo type says who approves this memo: a committee can only discuss it." }
        if (asks) return ask(memoId, forum, task, checkNotNull(text))
        return discuss(memo, forum, checkNotNull(instance).instanceId, text, sender ?: actor())
    }

    /**
     * The approver whose turn it is has [forum] decide before they do: the workflow holds their step and queues the
     * submission itself ([SubmissionIntake]), as for a step that waits for a committee.
     */
    private fun ask(
        memoId: UUID,
        forum: ForumRow,
        task: MyTask?,
        question: String,
    ): SubmissionRow {
        refuseIf(task == null || task.role != TaskRole.DECIDE, "NOT_YOUR_TURN") {
            "Only the approver whose turn it is can ask a committee to decide."
        }
        waits.ask(checkNotNull(task).id, forum.key, question)
        val row = store.ofSubject(MemoReaders.SUBJECT_TYPE, memoId).first { it.forumId == forum.id && it.waits && it.status.open }
        // The question is written here: the workflow's event carries ids only.
        check(store.edit(row.copy(message = question), row.version)) { "submission ${row.id} changed while it was asked" }
        return checkNotNull(store.find(row.id))
    }

    private fun discuss(
        memo: SharedMemo,
        forum: ForumRow,
        instanceId: UUID,
        text: String?,
        me: UUID,
    ): SubmissionRow {
        val earlier = store.ofSubject(MemoReaders.SUBJECT_TYPE, memo.id).filter { it.forumId == forum.id }
        refuseIf(earlier.any { it.status.open }, "ALREADY_THERE") { "This committee already has the memo." }
        val id =
            store.insert(
                newSubmission(
                    forumId = forum.id,
                    subjectType = MemoReaders.SUBJECT_TYPE,
                    subjectId = memo.id,
                    instanceId = instanceId,
                    purpose = SubmissionPurpose.DISCUSSION,
                    submittedBy = me,
                    submittedAt = store.now().toInstant(),
                ).copy(
                    // Only an earlier send: a decision's time counts from when it was asked for, not from a discussion.
                    previousId = earlier.firstOrNull { it.sentBy != null }?.id,
                    presenterId = memo.authorId ?: me,
                    sentBy = me,
                    message = text,
                ),
            )
        val row = checkNotNull(store.find(id))
        audit.record("forum.submission.created", ForumSubmissions.OBJECT_TYPE, id.toString(), after = ForumSubmissions.audited(row))
        notifier.received(forum, row)
        support.changed(row)
        return row
    }
}
