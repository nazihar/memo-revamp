package com.memo.workflow.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.common.authz.RequiresPermission
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserSummaries
import com.memo.workflow.DueFilter
import com.memo.workflow.MyTaskQueries
import com.memo.workflow.SubjectFilter
import com.memo.workflow.TaskItem
import com.memo.workflow.TaskNarrowing
import com.memo.workflow.WorkflowQueries
import com.memo.workflow.WorkflowSubject
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Clock
import java.util.UUID

/** Which of the open tasks: every one, those waiting for reassignment, or those past their due time. */
enum class OpenTaskFilter { OPEN, BLOCKED, OVERDUE }

data class OpenTaskSearch(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val filter: OpenTaskFilter = OpenTaskFilter.OPEN,
    /** Words in the item's title, or the start of its number. */
    @field:Schema(maxLength = 200) val q: String? = null,
    /** Items of any of these kinds (memo types); every kind when empty. */
    val kinds: List<UUID> = emptyList(),
    val due: DueFilter? = null,
    val assigneeId: UUID? = null,
    val cursor: String? = null,
    val limit: Int = 25,
)

/** A kind of item, such as a memo type, by name. */
data class SubjectKind(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
) {
    companion object {
        fun of(subject: WorkflowSubject): List<SubjectKind> =
            subject.kinds().map { (id, name) -> SubjectKind(id, name) }.sortedBy { it.name }
    }
}

/** Open tasks as the administrators' list shows them, with the item and the holder by name. */
@Component
class AdminTaskViews(
    private val subjects: AdminSubjects,
    private val users: UserSummaries,
) {
    fun of(tasks: List<TaskItem>): List<AdminTaskResponse> {
        val shown = subjects.of(tasks.map { it.subject })
        val names = users.names(tasks.mapNotNull { it.assigneeId }.toSet())
        return tasks.map { task ->
            AdminTaskResponse(
                taskId = task.taskId,
                subject = shown.getValue(task.subject),
                assignee = task.assigneeId?.let { Person(it, names[it].orEmpty()) },
                round = task.round,
                blocked = task.blocked,
                createdAt = task.createdAt,
                dueAt = task.dueAt,
            )
        }
    }
}

/**
 * Searching the open tasks (feature update 17), for holders of `workflow.tasks.reassign`. The words travel in the body,
 * never in the address (AGENTS.md §3.4), and find a title only up to the administrator's clearance.
 */
@RestController
@RequiresPermission(Permission.WORKFLOW_TASKS_REASSIGN)
@RequestMapping("/api/v1/admin/workflow/tasks")
@Tag(name = "workflow")
class AdminTaskSearchController(
    private val queries: WorkflowQueries,
    private val mine: MyTaskQueries,
    private val subjects: List<WorkflowSubject>,
    private val views: AdminTaskViews,
    private val policy: Policy,
    private val limiter: RateLimiter,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    @PostMapping("/query")
    @Operation(
        operationId = "searchOpenTasks",
        summary = "Open workflow tasks by words, kind of item and due time; the blocked ones first",
    )
    fun search(
        @RequestBody body: OpenTaskSearch,
    ): ResponseEntity<AdminTaskPage> {
        val words = body.q?.trim()?.ifEmpty { null }
        require((words?.length ?: 0) <= MAX_WORDS) { "Search for at most $MAX_WORDS characters." }
        if (words != null) {
            limiter.consume(
                RateLimit.INBOX_FILTER_PER_USER,
                ActorContext
                    .current()
                    .actor.id
                    .orEmpty(),
            )
        }
        require(body.kinds.size <= MAX_KINDS) { "Choose at most $MAX_KINDS kinds." }
        val page =
            transactions.readInTenant(TenantContext.current()) {
                val now = clock.instant()
                val narrowing =
                    TaskNarrowing(
                        subjects = subjectsOf(words, body.kinds),
                        due = body.due?.let { DueWindow(it, now, mine.dueSoonBefore(now)) },
                    )
                val blocked = body.filter == OpenTaskFilter.BLOCKED
                val overdueAt = now.takeIf { body.filter == OpenTaskFilter.OVERDUE }
                val tasks =
                    queries.openTasks(
                        blocked,
                        body.assigneeId,
                        body.cursor,
                        body.limit,
                        overdueAt,
                        blockedFirst = true,
                        narrowing = narrowing,
                    )
                val first = body.cursor == null
                val totals = if (first) queries.openTaskTotals(body.assigneeId, now) else null
                val found = if (first) queries.openTaskTotals(body.assigneeId, now, narrowing) else null
                AdminTaskPage(
                    views.of(tasks.items),
                    tasks.nextCursor,
                    totals?.total,
                    totals?.blocked,
                    totals?.oldestBlockedAt,
                    totals?.overdue,
                    when (body.filter) {
                        OpenTaskFilter.OPEN -> found?.total
                        OpenTaskFilter.BLOCKED -> found?.blocked
                        OpenTaskFilter.OVERDUE -> found?.overdue
                    },
                )
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page)
    }

    @GetMapping("/kinds")
    @Operation(operationId = "listOpenTaskKinds", summary = "The kinds of item open tasks can be about (memo types), by name")
    fun kinds(): ResponseEntity<List<SubjectKind>> {
        val kinds = transactions.readInTenant(TenantContext.current()) { subjects.flatMap(SubjectKind::of).sortedBy { it.name } }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(kinds)
    }

    /** Null when neither [words] nor [kinds] narrow the list. */
    private fun subjectsOf(
        words: String?,
        kinds: List<UUID>,
    ): List<SubjectFilter>? =
        if (words == null && kinds.isEmpty()) null else subjects.mapNotNull { it.search(words, kinds, policy.clearanceRank()) }

    private companion object {
        const val MAX_WORDS = 200
        const val MAX_KINDS = 10
    }
}
