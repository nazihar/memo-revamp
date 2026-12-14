package com.memo.workflow

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.web.Cursors
import com.memo.workflow.calendar.BusinessCalendar
import com.memo.workflow.internal.Asked
import com.memo.workflow.internal.Calendars
import com.memo.workflow.internal.DueWindow
import com.memo.workflow.internal.TaskQueryStore
import com.memo.workflow.internal.TaskSenders
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** My tasks' orders (redesign E04 design §9.2): due first (those without a due time last), newest first, oldest first. */
enum class TaskSort { DUE, NEWEST, OLDEST }

/** My tasks' due filter: past due; due before the end of the next working day; due later; no due time. */
enum class DueFilter { OVERDUE, SOON, LATER, NONE }

/**
 * What My tasks asks for: the subjects' filter (built by their module), the due filter, what the holder is asked to do
 * (any of [actions]; all when empty), who handed the task on ([from]) and the order.
 */
data class TaskQuery(
    val subject: SubjectFilter? = null,
    val due: DueFilter? = null,
    val sort: TaskSort = TaskSort.DUE,
    val actions: Set<TaskAction> = emptySet(),
    val from: UUID? = null,
)

/**
 * A page of My tasks: [total] counts every task the query matches, on the first page only (null on later ones);
 * [dueSoonBefore] is when "due soon" ends, the end of the next working day (redesign E04 design §9.2).
 */
data class MyTaskPage(
    val items: List<TaskItem>,
    val nextCursor: String?,
    val total: Int?,
    val dueSoonBefore: Instant,
)

/**
 * My tasks as the redesign reads them (redesign E04 design §9.2, NOTES 1–5): the signed-in user's open tasks under a query,
 * with the total and when "due soon" ends, and who handed each task on. Inside a tenant transaction.
 */
@Service
class MyTaskQueries(
    private val queries: WorkflowQueries,
    private val tasks: TaskQueryStore,
    private val senders: TaskSenders,
    private val calendars: Calendars,
) {
    /**
     * The signed-in user's open tasks under [query] at [now]: the page by keyset, its total on the first page (one count
     * with the same predicates, skipped when the first page holds them all) and when "due soon" ends.
     */
    fun myTasks(
        query: TaskQuery,
        cursor: String?,
        limit: Int,
        now: Instant,
    ): MyTaskPage {
        val soon = dueSoonBefore(now)
        val user =
            (ActorContext.current().actor as? Actor.User)?.userId
                ?: return MyTaskPage(emptyList(), null, if (cursor == null) 0 else null, soon)
        val window = query.due?.let { DueWindow(it, now, soon) }
        val page =
            queries.page(limit, sort = query.sort) {
                tasks.open(
                    listOf(user),
                    false,
                    cursor?.let(Cursors::decode),
                    it,
                    sort = query.sort,
                    subject = query.subject,
                    due = window,
                    asked = Asked(query.actions, query.from),
                )
            }
        val total =
            when {
                cursor != null -> null
                page.nextCursor == null -> page.items.size
                else -> tasks.countMine(user, query.subject, window, Asked(query.actions, query.from))
            }
        return MyTaskPage(page.items, page.nextCursor, total, soon)
    }

    /** Who handed each of [taskIds] to its holder (NOTES 4); absent for tasks the engine made alone. */
    fun handedBy(taskIds: Collection<UUID>): Map<UUID, UUID> = senders.of(taskIds)

    /**
     * When "due soon" ends at [now]: the end of the next working day on the tenant's business calendar, so "due tomorrow"
     * on the last working day of the week is the next week's first day. A day later when the calendar has no working day
     * ahead.
     */
    fun dueSoonBefore(now: Instant): Instant {
        val calendar = calendars.calendar()
        val today = now.atZone(calendar.zone).toLocalDate()
        val next =
            generateSequence(today.plusDays(1)) { it.plusDays(1) }
                .take(BusinessCalendar.MAX_DAYS)
                .firstOrNull(calendar::isWorkingDay)
                ?: return now.plus(Duration.ofDays(1))
        return next.atTime(calendar.periods(next).maxOf { it.end }).atZone(calendar.zone).toInstant()
    }
}
