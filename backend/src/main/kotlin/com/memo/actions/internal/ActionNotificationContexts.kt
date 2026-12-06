package com.memo.actions.internal

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.ACTIONS_ITEM
import com.memo.notification.NotificationContext
import com.memo.notification.NotificationContextSource
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The second line of action notices (ADR-0074): the action's title, for an action the reader sees now by the action
 * page's rule ([ActionAccess.seen]: involved, or by the paper rule and not a draft). One query for a page.
 */
@Component
class ActionNotificationContexts(
    private val tenantDsl: TenantDsl,
    private val viewers: ActionViewers,
    private val access: ActionAccess,
) : NotificationContextSource {
    override val kinds: Set<NotificationKind> = NotificationKind.entries.filter { it.name.startsWith(PREFIX) }.toSet()

    override fun contexts(
        reader: UUID,
        items: List<NotificationRef>,
    ): Map<UUID, NotificationContext> {
        val actionOf = items.mapNotNull { item -> item.linkedId(LINK)?.let { item.id to it } }.toMap()
        if (actionOf.isEmpty()) return emptyMap()
        val a = ACTIONS_ITEM
        val forums =
            tenantDsl
                .current()
                .selectDistinct(a.FORUM_ID)
                .from(a)
                .where(a.ID.`in`(actionOf.values.toSet()))
                .fetch(a.FORUM_ID)
                .filterNotNull()
        // No forum, no rule: an empty OR would be no condition at all, so nothing is read.
        val titles = if (forums.isEmpty()) emptyMap() else titles(actionOf.values.toSet(), forums)
        return actionOf.mapNotNull { (id, action) -> titles[action]?.let { id to NotificationContext(actionTitle = it) } }.toMap()
    }

    private fun titles(
        ids: Set<UUID>,
        forums: List<UUID>,
    ): Map<UUID, String> {
        val a = ACTIONS_ITEM
        val viewer = viewers.actor()
        return tenantDsl
            .current()
            .select(a.ID, a.TITLE)
            .from(a)
            .where(a.ID.`in`(ids), DSL.or(forums.map { access.seen(viewer, it) }))
            .fetch()
            .associate { it.value1()!! to it.value2().orEmpty() }
    }

    private companion object {
        const val PREFIX = "ACTION_"
        const val LINK = "/actions/"
    }
}
