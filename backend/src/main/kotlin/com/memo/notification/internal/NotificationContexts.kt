package com.memo.notification.internal

import com.memo.common.tenant.TenantDsl
import com.memo.notification.NotificationContext
import com.memo.notification.NotificationContextSource
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The second line of a page of notices (ADR-0074): each [NotificationContextSource] asked once for the items of its
 * kinds, inside the reader's tenant transaction. A source that fails is rolled back to a savepoint and logged, and its
 * items keep no context; the page still answers.
 */
@Component
internal class NotificationContexts(
    private val sources: List<NotificationContextSource>,
    private val tenantDsl: TenantDsl,
) {
    fun withContext(
        reader: UUID,
        items: List<NotificationView>,
    ): List<NotificationView> {
        if (items.isEmpty() || sources.isEmpty()) return items
        val refs =
            items.mapNotNull { item ->
                NotificationKind.entries.firstOrNull { it.name == item.kind }?.let { NotificationRef(item.id, it, item.params, item.link) }
            }
        val found = mutableMapOf<UUID, NotificationContext>()
        sources.forEach { source ->
            val mine = refs.filter { it.kind in source.kinds }
            if (mine.isNotEmpty()) {
                guarded(source) { source.contexts(reader, mine) }.forEach { (id, context) ->
                    found[id] = found[id]?.merge(context) ?: context
                }
            }
        }
        return items.map { item -> found[item.id]?.takeUnless { it.isEmpty() }?.let { item.copy(context = it) } ?: item }
    }

    /** [block]'s answer, or nothing when it fails: its statements rolled back to a savepoint so the transaction goes on. */
    private fun guarded(
        source: NotificationContextSource,
        block: () -> Map<UUID, NotificationContext>,
    ): Map<UUID, NotificationContext> {
        val dsl = tenantDsl.current()
        val savepoint = dsl.connectionResult { it.setSavepoint() }
        val answer = runCatching(block)
        dsl.connection { c -> if (answer.isSuccess) c.releaseSavepoint(savepoint) else c.rollback(savepoint) }
        answer.exceptionOrNull()?.let { log.warn("notification context source {} failed", source.javaClass.simpleName, it) }
        return answer.getOrDefault(emptyMap())
    }

    private companion object {
        val log = LoggerFactory.getLogger(NotificationContexts::class.java)
    }
}
