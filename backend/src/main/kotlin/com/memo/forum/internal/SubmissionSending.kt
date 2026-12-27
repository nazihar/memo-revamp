package com.memo.forum.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.forum.ForumStatus
import com.memo.forum.SubmissionPurpose
import com.memo.memo.MemoReaders
import com.memo.memo.MemoSharing
import com.memo.workflow.WorkflowQueries
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * A person sends a memo to a committee for discussion (ADR-0086): its author, a co-author or an approver, to any active
 * committee within their clearance, whatever the memo's type planned. It joins the committee's queue like any paper, and
 * the memo's approvals carry on: nothing waits on it. The committee's officers read the memo while it is there (ADR-0059).
 * Inside a tenant transaction.
 */
@Service
class SubmissionSending(
    private val store: SubmissionStore,
    private val forums: ForumStore,
    private val cleared: ClearedForums,
    private val memos: MemoSharing,
    private val workflow: WorkflowQueries,
    private val support: SubmissionSupport,
    private val notifier: SubmissionNotifier,
    private val audit: AuditLog,
) {
    fun send(
        memoId: UUID,
        forumId: UUID,
        message: String?,
        /** Who sends it, when a secretary accepts what they asked for earlier (ADR-0088); null: the actor. */
        sender: UUID? = null,
    ): SubmissionRow {
        val memo = (if (sender == null) memos.lock(memoId) else memos.lockFor(memoId, sender)) ?: throw ForumNotFoundException("memo")
        if (!memo.mayShare) throw ForbiddenException(null)
        // The memo's row is locked: two sends of it follow each other, and the second finds the first.
        val instance = workflow.viewOf(MemoReaders.SUBJECT_TYPE, memoId)?.takeIf { memo.submitted }
        refuseIf(instance == null, "NOT_SUBMITTED") { "Submit the memo first; a withdrawn or imported memo cannot be sent." }
        val forum = forums.find(forumId)?.takeIf { it.status == ForumStatus.ACTIVE && cleared.check()(it) }
        val text = message?.trim()?.ifEmpty { null }
        requireNoProblems(
            listOfNotNull(
                FieldProblem("forumId", "unknown", "No such active committee.").takeIf { forum == null },
                support.tooLong("message", text),
            ),
        )
        val earlier = store.ofSubject(MemoReaders.SUBJECT_TYPE, memoId).filter { it.forumId == forumId }
        refuseIf(earlier.any { it.status.open }, "ALREADY_THERE") { "This committee already has the memo." }
        val me = sender ?: actor()
        val id =
            store.insert(
                newSubmission(
                    forumId = checkNotNull(forum).id,
                    subjectType = MemoReaders.SUBJECT_TYPE,
                    subjectId = memoId,
                    instanceId = checkNotNull(instance).instanceId,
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
