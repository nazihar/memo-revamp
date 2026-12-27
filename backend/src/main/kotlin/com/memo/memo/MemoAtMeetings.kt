package com.memo.memo

import com.memo.common.authz.Clearances
import com.memo.common.authz.Policy
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.jooq.tables.references.MEMO_ATTACHMENT
import com.memo.memo.internal.MemoAttachmentStore
import com.memo.memo.internal.MemoReadable
import com.memo.memo.internal.MemoStatus
import com.memo.memo.internal.MemoStore
import com.memo.workflow.WorkflowQueries
import org.jooq.Condition
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Service
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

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
    /** Submitted and not withdrawn since: something a committee can be given. */
    val submitted: Boolean,
    /** The memo's own document, also once a final record is made of it; null for one without. */
    val document: UUID?,
    val attachments: Set<UUID>,
    /** Whose memo it is. */
    val authorId: UUID?,
    /** Who it waits for now; empty when nobody decides on it. */
    val waitingFor: List<UUID> = emptyList(),
) {
    /** Its files: the document and the attachments. */
    val files: Set<UUID> get() = setOfNotNull(document) + attachments
}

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
    private val workflow: WorkflowQueries,
) {
    /** Locks [memoId] until commit: its changes wait, and one just made is seen. */
    fun lock(memoId: UUID) {
        store.lock(memoId)
    }

    /**
     * Whether the memo whose id is [memoId] (a column of the caller's query) is one [user], cleared for [levels], takes part
     * in or was given to read; by a unit grant only when [user] is the actor, whose grants are known.
     */
    fun reads(
        memoId: Field<UUID?>,
        user: UUID,
        levels: Set<UUID>,
    ): Condition = cleared(memoId, levels).and(DSL.exists(readable.participant(memoId, user)).or(granted(memoId, user)))

    private fun granted(
        memoId: Field<UUID?>,
        user: UUID,
    ): Condition =
        if ((ActorContext.currentOrNull()?.actor as? Actor.User)?.userId == user) readable.granted(memoId) else DSL.falseCondition()

    /** Whether the memo of [memoId] is, today, at one of [levels]. */
    fun cleared(
        memoId: Field<UUID?>,
        levels: Set<UUID>,
    ): Condition =
        if (levels.isEmpty()) {
            DSL.falseCondition()
        } else {
            DSL.exists(DSL.selectOne().from(MEMO).where(MEMO.ID.eq(memoId), MEMO.CLASSIFICATION_ID.`in`(levels)))
        }

    /** Whether [fileId] is an attachment of [memoId] that is, today, at a level of its own outside [levels]. */
    fun raised(
        memoId: Field<UUID?>,
        fileId: Field<UUID?>,
        levels: Set<UUID>,
    ): Condition {
        val a = MEMO_ATTACHMENT
        return DSL.exists(
            DSL
                .selectOne()
                .from(a)
                .where(a.MEMO_ID.eq(memoId), a.FILE_ID.eq(fileId), a.CLASSIFICATION_ID.isNotNull, a.CLASSIFICATION_ID.notIn(levels)),
        )
    }

    /** Whether the memo of [memoId] was withdrawn, discarded or cancelled: its papers are closed. */
    fun takenBack(memoId: Field<UUID?>): Condition =
        DSL.exists(DSL.selectOne().from(MEMO).where(MEMO.ID.eq(memoId), MEMO.STATUS.`in`(MemoStatus.TAKEN_BACK.map { it.name })))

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

    /** Whether [user] is one of them, cleared for the memo. */
    fun mayShare(
        memoId: UUID,
        user: UUID,
    ): Boolean = user in sharers(memoId) && user !in audience(memoId, listOf(user)).uncleared

    fun standing(memoId: UUID): MemoStanding? =
        store.find(memoId)?.let { memo ->
            MemoStanding(
                memo = MemoBrief(memo.id, memo.reference, memo.subject, memo.status.name),
                withdrawn = memo.status in MemoStatus.TAKEN_BACK,
                withAuthor = memo.status.editable,
                submitted = memo.forCommittees,
                document = memo.documentFileId,
                attachments = attachments.present(memo.id).map { it.fileId }.toSet(),
                authorId = memo.initiatorId,
                waitingFor =
                    if (memo.status == MemoStatus.IN_REVIEW) {
                        workflow.viewOf(MemoReaders.SUBJECT_TYPE, memo.id)?.currentAssignees.orEmpty()
                    } else {
                        emptyList()
                    },
            )
        }
}
