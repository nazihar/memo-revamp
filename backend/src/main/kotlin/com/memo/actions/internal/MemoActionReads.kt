package com.memo.actions.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.ACTIONS_ITEM
import com.memo.org.OrgDirectory
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/** A memo's actions, every one by the one rule ([ActionAccess.seen]). */
@Component
class MemoActionReads(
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
        val viewer = viewers.actor()
        val a = ACTIONS_ITEM
        val dsl = tenantDsl.current()
        val forums =
            dsl
                .selectDistinct(a.FORUM_ID)
                .from(a)
                .where(a.MEMO_ID.eq(memoId))
                .fetch(a.FORUM_ID)
        if (forums.isEmpty()) return emptyList()
        return dsl
            .select(a.asterisk(), RagRule.field(org.today()).`as`(RAG))
            .from(a)
            .where(a.MEMO_ID.eq(memoId), a.STATUS.ne(ActionStatus.DRAFT.name), DSL.or(forums.map { access.seen(viewer, it) }))
            .orderBy(a.CREATED_AT, a.ID)
            .fetch { it.into(a).actionRow() to RagWord.valueOf(it.get(RAG, String::class.java)) }
            .let(access::summaries)
    }

    private companion object {
        const val RAG = "rag"
    }
}
