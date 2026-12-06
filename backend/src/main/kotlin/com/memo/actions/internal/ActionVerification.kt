package com.memo.actions.internal

import com.memo.jooq.tables.references.ACTIONS_CONTRIBUTOR
import com.memo.jooq.tables.references.ACTIONS_ITEM
import com.memo.meeting.PaperExclusions
import org.jooq.Condition
import org.jooq.impl.DSL

/**
 * [ActionClosure.verify]'s rule as a condition on `actions_item`, beside [ActionAccess.seen] (which the caller adds):
 * done and awaiting verification, not the viewer's own (holder, owner or owner's position), not one they contribute
 * to, and not from an item they are recused from. The caller adds that its verification task is the viewer's to hold or
 * claim ([ActionViewer.tasks]). Used by [ActionAccess.verifiable] and the committee work's count (redesign E11 T2), so
 * both agree.
 */
fun verifiableBy(
    viewer: ActionViewer,
    exclusions: PaperExclusions,
): Condition {
    val a = ACTIONS_ITEM
    val c = ACTIONS_CONTRIBUTOR
    val contributes =
        DSL.exists(
            DSL
                .selectOne()
                .from(c)
                .where(c.TENANT_ID.eq(a.TENANT_ID), c.ACTION_ID.eq(a.ID), c.USER_ID.eq(viewer.userId), c.REMOVED_AT.isNull),
        )
    // Null-safe, so that NOT of it holds for an action without a holder or a person owner.
    val owns =
        DSL.or(
            listOfNotNull(
                a.HOLDER_USER_ID.isNotDistinctFrom(viewer.userId),
                a.OWNER_USER_ID.isNotDistinctFrom(viewer.userId),
                viewer.positions.takeIf { it.isNotEmpty() }?.let { a.OWNER_POSITION_ID.isNotNull.and(a.OWNER_POSITION_ID.`in`(it)) },
            ),
        )
    val recused = a.ITEM_ID.isNotNull.and(exclusions.excluded(viewer.userId, a.ITEM_ID, a.ITEM_PARENT_ID))
    return DSL.and(
        a.STATUS.eq(ActionStatus.DONE_PENDING.name),
        owns.not(),
        contributes.not(),
        recused.not(),
    )
}
