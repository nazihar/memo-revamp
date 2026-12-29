package com.memo.memo.internal

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.workflow.TaskSummaries
import com.memo.workflow.WorkingDays
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Service
import java.time.Instant

/**
 * Home's figures and the sidebar's Inbox badge (redesign E04 design §3.2, §5, §9.3): the caller's open tasks, those
 * overdue and those due before the working week ends, and their own memos in review and returned.
 */
data class InboxSummary(
    /** Every open task the caller holds, restricted memos' too: they are still the caller's to act on. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val tasks: Int,
    /** Of [tasks], those past their due time. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val overdue: Int,
    /** Of [tasks], those due before the end of the current working week on the business calendar, overdue ones included. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val dueThisWeek: Int,
    /** The caller's own memos in review (the sent box with `status=IN_REVIEW`). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val inReview: Int,
    /** The caller's own memos returned to them (the sent box with `status=RETURNED`). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val returned: Int,
    /** When the current working week ends (the bound of [dueThisWeek]): Home counts the meetings still to come before it. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val weekEndsAt: Instant,
)

/**
 * The summary's reads (redesign E04 design §9.3, §13): the weekly hours, one count of the caller's open tasks and one of
 * their memos by status. Inside a tenant transaction; nothing is audited (lists are not, design §11).
 */
@Service
class InboxSummaries(
    private val tasks: TaskSummaries,
    private val workingDays: WorkingDays,
    private val lists: MemoListStore,
) {
    /** The signed-in user's summary at [now]. */
    fun of(now: Instant): InboxSummary {
        val user = checkNotNull((ActorContext.current().actor as? Actor.User)?.userId) { "the summary needs a signed-in user" }
        val weekEndsAt = workingDays.weekEndsAt(now)
        val counts = tasks.myTaskCounts(now, weekEndsAt)
        val memos = lists.countsOf(user, MemoBox.SENT.statuses)
        return InboxSummary(
            tasks = counts.tasks,
            overdue = counts.overdue,
            dueThisWeek = counts.dueThisWeek,
            inReview = memos[MemoStatus.IN_REVIEW] ?: 0,
            returned = memos[MemoStatus.RETURNED] ?: 0,
            weekEndsAt = weekEndsAt,
        )
    }
}
