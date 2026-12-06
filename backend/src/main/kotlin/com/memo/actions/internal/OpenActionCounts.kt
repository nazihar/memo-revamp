package com.memo.actions.internal

import com.memo.common.tenant.TenantDsl
import com.memo.forum.CommitteeOpenActions
import com.memo.jooq.tables.references.ACTIONS_ITEM
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The open actions per committee for a committee type draft's impact (redesign E11 T3): the actions policy applies to
 * them at once (`ForumPolicies.current`), so a draft that changes it reaches them. A count only, with no title or owner,
 * for the type's administrators; one grouped query through `actions_item_forum_idx`. Inside a tenant transaction.
 */
@Component
class OpenActionCounts(
    private val tenantDsl: TenantDsl,
) : CommitteeOpenActions {
    override fun count(forumIds: Collection<UUID>): Map<UUID, Int> {
        if (forumIds.isEmpty()) return emptyMap()
        val a = ACTIONS_ITEM
        return tenantDsl
            .current()
            .select(a.FORUM_ID, DSL.count())
            .from(a)
            .where(a.FORUM_ID.`in`(forumIds.toSet()), a.STATUS.`in`(OPEN.map { it.name }))
            .groupBy(a.FORUM_ID)
            .fetch()
            .associate { it.value1()!! to it.value2() }
    }

    private companion object {
        val OPEN = listOf(ActionStatus.OPEN, ActionStatus.IN_PROGRESS, ActionStatus.DONE_PENDING)
    }
}
