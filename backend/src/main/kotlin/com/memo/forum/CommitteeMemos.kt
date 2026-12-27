package com.memo.forum

import com.memo.forum.internal.SendToForumRequest
import com.memo.forum.internal.SubmissionSending
import com.memo.forum.internal.SubmissionStore
import com.memo.memo.MemoReaders
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * A memo on its way to a committee's agenda (ADR-0086): always as a submission, so the committee's membership decides who
 * reads it there and its register shows it (ADR-0059). Inside a tenant transaction.
 */
@Component
class CommitteeMemos(
    private val store: SubmissionStore,
    private val sending: SubmissionSending,
) {
    /** The submission of [memoId] that [forumId] holds and has not dealt with, if any. */
    fun waiting(
        memoId: UUID,
        forumId: UUID,
    ): UUID? = store.ofSubject(MemoReaders.SUBJECT_TYPE, memoId).firstOrNull { it.forumId == forumId && it.status.open }?.id

    /** Sends [memoId] to [forumId] for discussion, as the actor may; the new submission. */
    fun send(
        memoId: UUID,
        forumId: UUID,
    ): UUID = sending.send(memoId, SendToForumRequest(forumId)).id

    /** Sends [memoId] to [forumId] for [sender], who asked for it and may share the memo, as its secretary accepts. */
    fun sendFor(
        sender: UUID,
        memoId: UUID,
        forumId: UUID,
    ): UUID = sending.send(memoId, SendToForumRequest(forumId), sender).id
}
