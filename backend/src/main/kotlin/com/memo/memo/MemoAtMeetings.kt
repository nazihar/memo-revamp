package com.memo.memo

import com.memo.common.authz.Clearances
import com.memo.common.authz.Policy
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.memo.internal.MemoAttachmentStore
import com.memo.memo.internal.MemoReadable
import com.memo.memo.internal.MemoStatus
import com.memo.memo.internal.MemoStore
import org.springframework.stereotype.Service
import java.util.UUID

/** A memo as someone about to put it on an agenda holds it. */
data class MemoForAgenda(
    val memo: MemoBrief,
    val classificationId: UUID,
    /** Whether the actor may show it to others: its author, a co-author or an approver (ADR-0050). */
    val mayShare: Boolean,
)

/** How the people of a meeting stand to a memo on its agenda (ADR-0086). */
data class MemoAudience(
    /** They take part in the memo or it was shared with them, and are cleared for it. */
    val readers: Set<UUID>,
    /** Not cleared for its level: nobody can let them in. */
    val uncleared: Set<UUID>,
)

/** Where a memo stands, for the agendas that carry it: whoever reads it, so the caller decides who sees it. */
data class MemoStanding(
    val memo: MemoBrief,
    /** Withdrawn by its author, discarded or cancelled: its papers close. */
    val withdrawn: Boolean,
    /** With its author, as a draft or returned: what changes now counts once it is submitted. */
    val withAuthor: Boolean,
    /** The memo's own document, also once a final record is made of it; null for one without. */
    val document: UUID?,
    val attachments: Set<UUID>,
)

/**
 * A memo at meetings, for the meeting module (ADR-0086): who may already read it, who may let others read its papers, and
 * whether it changed since. Unit readers (`memo.read.unit`) count only for themselves: a grant is known for the actor
 * alone, so another person who reads by one is confirmed like anyone else. Inside a tenant transaction.
 */
@Service
class MemoAtMeetings(
    private val store: MemoStore,
    private val attachments: MemoAttachmentStore,
    private val readable: MemoReadable,
    private val clearances: Clearances,
    private val policy: Policy,
) {
    /** [memoId] as the signed-in actor holds it; null when they may not read it now. */
    fun forAgenda(memoId: UUID): MemoForAgenda? {
        val user = (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId ?: return null
        return store.visible(memoId, user, policy.clearanceRank())?.let { memo ->
            MemoForAgenda(
                memo = MemoBrief(memo.id, memo.reference, memo.subject, memo.status.name),
                classificationId = memo.classificationId,
                mayShare = readable.kindOf(memo.id, user)?.shares == true,
            )
        }
    }

    /** How each of [users] stands to [memoId]. */
    fun audience(
        memoId: UUID,
        users: Collection<UUID>,
    ): MemoAudience {
        val memo = store.find(memoId)
        if (memo == null || users.isEmpty()) return MemoAudience(emptySet(), users.toSet())
        val ranks = clearances.rankOf(users)
        val (cleared, uncleared) = users.toSet().partition { (ranks[it] ?: 0) >= memo.classificationRank }
        return MemoAudience(readable.participantsAmong(memoId, cleared), uncleared.toSet())
    }

    /** Who may let others read [memoId]'s papers: its author, co-authors and approvers so far. */
    fun sharers(memoId: UUID): Set<UUID> = readable.sharers(memoId)

    fun standing(memoId: UUID): MemoStanding? =
        store.find(memoId)?.let { memo ->
            MemoStanding(
                memo = MemoBrief(memo.id, memo.reference, memo.subject, memo.status.name),
                withdrawn = memo.status in MemoStatus.TAKEN_BACK,
                withAuthor = memo.status.editable,
                document = memo.documentFileId,
                attachments = attachments.present(memo.id).map { it.fileId }.toSet(),
            )
        }
}
