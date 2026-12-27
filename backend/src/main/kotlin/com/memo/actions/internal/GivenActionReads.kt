package com.memo.actions.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.ACTIONS_ITEM
import com.memo.org.OrgDirectory
import org.jooq.Condition
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/** The actions of a memo, and of a meeting without a committee, every one by the one rule ([ActionAccess.seen]). */
@Component
class GivenActionReads(
    private val tenantDsl: TenantDsl,
    private val viewers: ActionViewers,
    private val access: ActionAccess,
    private val org: OrgDirectory,
) {
    /**
     * The actions given from the memo [memoId], or on an agenda item that is it, as the actor may see them, oldest first. The
     * caller has checked that the actor may read the memo.
     */
    fun ofMemo(memoId: UUID): List<ActionSummary> {
        val a = ACTIONS_ITEM
        val forums =
            tenantDsl
                .current()
                .selectDistinct(a.FORUM_ID)
                .from(a)
                .where(a.MEMO_ID.eq(memoId))
                .fetch(a.FORUM_ID)
        if (forums.isEmpty()) return emptyList()
        return access.summaries(read(a.MEMO_ID.eq(memoId), forums))
    }

    /**
     * The actions given at [meetingId], a meeting without a committee, as the actor may see them, oldest first, each with its
     * item where they see that. The caller has checked that the actor sees the meeting.
     */
    fun ofOpenMeeting(meetingId: UUID): List<ActionSummary> =
        access.summaries(read(ACTIONS_ITEM.MEETING_ID.eq(meetingId), listOf(null)), withItems = true)

    private fun read(
        which: Condition,
        forums: List<UUID?>,
    ): List<Pair<ActionRow, RagWord>> {
        val viewer = viewers.actor()
        val a = ACTIONS_ITEM
        return tenantDsl
            .current()
            .select(a.asterisk(), RagRule.field(org.today()).`as`(RAG))
            .from(a)
            .where(which, a.STATUS.ne(ActionStatus.DRAFT.name), DSL.or(forums.map { access.seen(viewer, it) }))
            .orderBy(a.CREATED_AT, a.ID)
            .fetch { it.into(a).actionRow() to RagWord.valueOf(it.get(RAG, String::class.java)) }
    }

    private companion object {
        const val RAG = "rag"
    }
}
