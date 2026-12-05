package com.memo.workflow

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.workflow.internal.TaskSummaryStore
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/** Home's counts of a person's open tasks (redesign E04 design §9.3): all, overdue, and due before the working week ends. */
data class MyTaskCounts(
    val tasks: Int,
    val overdue: Int,
    val dueThisWeek: Int,
)

/** The latest action that sent a subject back: who, the remark (if any) and when (redesign E04 design §9.3). */
data class LastReturn(
    val actorId: UUID,
    val remark: String?,
    val at: Instant,
)

/**
 * The workflow's reads for Home and the sent box (redesign E04 design §9.3): the signed-in user's task counts, and who
 * last sent each of a page of subjects back. Inside a tenant transaction.
 */
@Service
class TaskSummaries(
    private val store: TaskSummaryStore,
) {
    /** The signed-in user's open tasks at [now]: all, overdue, and due before [weekEndsAt]; zeros for anyone but a user. */
    fun myTaskCounts(
        now: Instant,
        weekEndsAt: Instant,
    ): MyTaskCounts {
        val user = (ActorContext.current().actor as? Actor.User)?.userId ?: return MyTaskCounts(0, 0, 0)
        return store.countsOf(user, now, weekEndsAt)
    }

    /**
     * For each of [instanceIds], the latest action that sent it back (a return, a send back, a recall, a committee's
     * return): who, when and the remark, for a returned subject's row. One read for a page.
     */
    fun lastReturns(instanceIds: Collection<UUID>): Map<UUID, LastReturn> = store.lastReturnsOf(instanceIds)
}
