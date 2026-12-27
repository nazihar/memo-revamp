package com.memo.memo

import com.memo.common.authz.Clearances
import com.memo.common.authz.Policy
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.memo.internal.MemoReadable
import com.memo.memo.internal.MemoStore
import com.memo.memo.internal.MemoTypes
import org.springframework.stereotype.Component
import java.util.UUID

/** A memo as someone about to show it to more people holds it. */
data class SharedMemo(
    val id: UUID,
    /** Who raised it; null for an imported memo whose initiator has no account. */
    val authorId: UUID?,
    /** Whether the actor shares the memo with others: its author, a co-author or an approver (ADR-0050). */
    val mayShare: Boolean,
    /** Submitted, and not withdrawn, cancelled or imported since: something a committee can be given. */
    val submitted: Boolean,
    /** Its type leaves the approvers to people: one of them may ask a committee to decide (ADR-0086). */
    val openRoute: Boolean,
)

/**
 * The sharing rule of a memo for other modules (ADR-0050, ADR-0086): showing it to people who may not read it is for those
 * who take part in deciding it. Inside a tenant transaction.
 */
@Component
class MemoSharing(
    private val store: MemoStore,
    private val readable: MemoReadable,
    private val policy: Policy,
    private val clearances: Clearances,
    private val types: MemoTypes,
) {
    /** [memoId] with its row locked until commit, as the signed-in actor holds it; null when they may not read it. */
    fun lock(memoId: UUID): SharedMemo? {
        val user = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId ?: return null
        return lock(memoId, user, policy.clearanceRank())
    }

    /** [memoId] as [user] holds it, who asked for this earlier and is not the actor now (ADR-0088). */
    fun lockFor(
        memoId: UUID,
        user: UUID,
    ): SharedMemo? = lock(memoId, user, clearances.rankOf(listOf(user))[user] ?: 0)

    private fun lock(
        memoId: UUID,
        user: UUID,
        rank: Int,
    ): SharedMemo? =
        store.visible(memoId, user, rank)?.let { store.lock(memoId) }?.let { memo ->
            SharedMemo(
                id = memo.id,
                authorId = memo.initiatorId,
                mayShare = readable.kindOf(memo.id, user)?.shares == true,
                submitted = memo.forCommittees,
                openRoute = types.forMemo(memo).openRoute,
            )
        }
}
