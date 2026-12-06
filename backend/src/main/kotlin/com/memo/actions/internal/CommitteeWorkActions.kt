package com.memo.actions.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.ACTIONS_ITEM
import com.memo.meeting.PaperExclusions
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/** A committee's actions that wait for its secretary (redesign E11 T2). */
data class ActionsWork(
    /** Raised and not yet issued. */
    val drafts: Int,
    /** Done and awaiting a verification the viewer may give ([verifiableBy], its task theirs). */
    val toVerify: Int,
)

/**
 * The actions part of the committee work on Home (redesign E11 T2), on the one rule ([ActionAccess.seen]) so it counts
 * only what the tracker shows the viewer: one query over the committees' drafts and done actions, through
 * `actions_item_forum_idx`. Inside a tenant transaction.
 */
@Component
class CommitteeWorkActions(
    private val tenantDsl: TenantDsl,
    private val access: ActionAccess,
    private val exclusions: PaperExclusions,
) {
    /**
     * Per committee of [forumIds] with any: its drafts, and the done actions [viewer] may verify now. The query returns the
     * verifiable candidates' ids; only when there are any does it read the viewer's open tasks (three queries more), so
     * committees with nothing done cost none.
     */
    fun of(
        viewer: ActionViewer,
        forumIds: Collection<UUID>,
    ): Map<UUID, ActionsWork> {
        if (forumIds.isEmpty()) return emptyMap()
        val a = ACTIONS_ITEM
        val seen = DSL.or(forumIds.map { access.seen(viewer, it) })
        val drafts = DSL.count().filterWhere(a.STATUS.eq(ActionStatus.DRAFT.name))
        val candidates = DSL.arrayAgg(a.ID).filterWhere(verifiableBy(viewer, exclusions))
        val rows =
            tenantDsl
                .current()
                .select(a.FORUM_ID, drafts, candidates)
                .from(a)
                .where(
                    a.FORUM_ID.`in`(forumIds.toSet()),
                    a.STATUS.`in`(ActionStatus.DRAFT.name, ActionStatus.DONE_PENDING.name),
                    seen,
                ).groupBy(a.FORUM_ID)
                .fetch()
        val tasks = if (rows.any { !it.value3().isNullOrEmpty() }) viewer.tasks() else emptySet()
        return rows.associate { r ->
            val toVerify = r.value3().orEmpty().count { it in tasks }
            r.value1()!! to ActionsWork(r.value2() ?: 0, toVerify)
        }
    }
}
