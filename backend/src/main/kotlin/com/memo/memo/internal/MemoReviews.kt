package com.memo.memo.internal

import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.web.refuseIf
import com.memo.workflow.Workflows
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Sends memos through their approval (design E01 §3): the memo is the workflow's subject `memo`, and its status follows
 * the workflow's events ([MemoWorkflowListener]). The workflow audits each action. Inside a tenant transaction.
 */
@Service
class MemoReviews(
    private val memos: Memos,
    private val store: MemoStore,
    private val checks: MemoSubmitChecks,
    private val workflows: Workflows,
    private val audit: AuditLog,
    private val numbers: MemoNumbers,
    private val attachments: MemoAttachments,
    private val copies: MemoCopies,
) {
    /**
     * Round 1: the memo needs a document, a valid route and its required details; the first approver gets the task. The
     * memo is pinned to its type's published version with its final metadata (ADR-0043): values for fields that version
     * no longer has are dropped and recorded.
     */
    fun submit(
        id: UUID,
        remark: String?,
    ): Memo {
        val memo = locked(id)
        refuseIf(memo.status != MemoStatus.DRAFT, "WRONG_STATE") { "Only a draft can be submitted." }
        notBeingEdited(memo)
        val check = checks.ofDraft(memo)
        if (check.problems.isNotEmpty()) throw MemoRejectedException(check.problems)
        val pinned = checkNotNull(check.version)
        val values = check.values
        if (!store.pin(id, memo.version, pinned.id, values)) throw ConcurrentModificationException("memo $id", memo.version)
        audit.record(
            "memo.type_pinned",
            Memos.OBJECT_TYPE,
            id.toString(),
            after =
                mapOf(
                    "typeId" to memo.typeId.toString(),
                    "version" to pinned.number,
                    "dropped" to (memo.metadata.keys - values.keys).sorted(),
                ),
        )
        // A type that numbers on submit numbers now (ADR-0044); its counter stays locked until commit.
        numbers.assign(memo.copy(memoTypeVersionId = pinned.id), pinned, NumberMoment.ON_SUBMIT)
        // The memo type's workflow (E03): new memos pin its newest published version.
        workflows.start(MemoWorkflowSubject.TYPE, id, emptyList(), remark, pinned.settings.definitionKey, check.route)
        // What this round's approvers see (ADR-0046); copies for information during review go now (ADR-0050).
        return memos.get(id).also {
            attachments.bind(id, it.currentRound)
            copies.send(it, SendWhen.AT_SUBMIT)
        }
    }

    /** Round N+1 after a return (design E01 §3): from the first approver of the route as it is now; earlier approvals lapse. */
    fun resubmit(
        id: UUID,
        remark: String?,
    ): Memo {
        val memo = locked(id)
        refuseIf(memo.status != MemoStatus.RETURNED, "WRONG_STATE") { "Only a memo returned to you can be resubmitted." }
        notBeingEdited(memo)
        val check = checks.ofReturned(memo)
        if (check.problems.isNotEmpty()) throw MemoRejectedException(check.problems)
        workflows.resubmit(checkNotNull(memo.workflowInstanceId), emptyList(), remark, check.route)
        return memos.get(id).also {
            attachments.bind(id, it.currentRound)
            copies.send(it, SendWhen.AT_SUBMIT)
        }
    }

    /** Ends the approval for good, in review or returned; the open task, if any, is cancelled. */
    fun withdraw(
        id: UUID,
        remark: String?,
    ): Memo {
        val memo = locked(id)
        refuseIf(memo.status != MemoStatus.IN_REVIEW && memo.status != MemoStatus.RETURNED, "WRONG_STATE") {
            "Only a memo in review or returned to you can be withdrawn."
        }
        workflows.withdraw(checkNotNull(memo.workflowInstanceId), remark)
        return memos.get(id)
    }

    /** Pulls the memo back before any approver acted (design E03 §4.4); it returns to the initiator to edit and resubmit. */
    fun recall(
        id: UUID,
        remark: String?,
    ): Memo {
        val memo = locked(id)
        refuseIf(memo.status != MemoStatus.IN_REVIEW, "WRONG_STATE") { "Only a memo in review can be recalled." }
        workflows.recall(checkNotNull(memo.workflowInstanceId), remark)
        return memos.get(id)
    }

    /** A review never starts on a document that may still change in an open editor (ADR-0037). */
    private fun notBeingEdited(memo: Memo) {
        refuseIf(checks.openInEditor(memo).isNotEmpty(), "DOCUMENT_BEING_EDITED") {
            "The document is open in the editor. Close it, wait for the save, then submit."
        }
    }

    /** The actor's own memo, its row locked so uploads and edits cannot slip in between the checks and the action. */
    private fun locked(id: UUID): Memo {
        memos.own(id)
        return store.lock(id) ?: throw MemoNotFoundException()
    }
}
