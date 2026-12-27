package com.memo.memo

import com.memo.common.authz.Policy
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.memo.internal.MemoReadable
import com.memo.memo.internal.MemoShares
import com.memo.memo.internal.MemoStatus
import com.memo.memo.internal.MemoStore
import org.springframework.stereotype.Service
import java.util.UUID

/** A memo as one of its parties may act on it from another module. */
data class MemoParty(
    val memo: MemoBrief,
    val classificationId: UUID,
    /** The signed-in actor is its author, a co-author or an approver: those who may also share it. */
    val party: Boolean,
    /** It was submitted at least once and is not discarded. */
    val submitted: Boolean,
)

/**
 * The people a memo belongs to, for modules that let them act on it (an action given from the memo): its author, its
 * co-authors and its approvers, the same people who may share it. Inside a tenant transaction.
 */
@Service
class MemoParties(
    private val store: MemoStore,
    private val readable: MemoReadable,
    private val policy: Policy,
) {
    /** The memo [memoId] and how the signed-in actor stands to it; null when they may not read it now. */
    fun of(memoId: UUID): MemoParty? {
        val user = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId
        val memo = user?.let { store.visible(memoId, it, policy.clearanceRank()) } ?: return null
        return MemoParty(
            memo = MemoBrief(memo.id, memo.reference, memo.subject, memo.status.name),
            classificationId = memo.classificationId,
            party = readable.kindOf(memoId, user) in MemoShares.SHARERS,
            submitted = memo.workflowInstanceId != null && memo.status != MemoStatus.DISCARDED,
        )
    }

    /** Who raised [memoId]; null for an imported memo whose author has no account here. */
    fun author(memoId: UUID): UUID? = store.find(memoId)?.initiatorId
}
