package com.memo.workflow.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.authz.StepUpCheck
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.system.Idempotency
import com.memo.workflow.BlockedReason
import com.memo.workflow.ReassignBlock
import com.memo.workflow.WorkflowHandOns
import com.memo.workflow.WorkflowQueries
import com.memo.workflow.WorkflowRefusedException
import com.memo.workflow.WorkflowView
import com.memo.workflow.Workflows
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.Parameter
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** The subject of an open task as administrators see it: the title only if they are cleared for it (design E01 §5). */
data class AdminTaskSubject(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val type: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    val reference: String?,
    /** Null when [restricted]. */
    val title: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val restricted: Boolean,
    /** The item's kind in its own words, a memo's type name (redesign E07 X2); null when [restricted] or it has none. */
    val typeName: String? = null,
)

data class Person(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
)

data class AdminTaskResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val taskId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: AdminTaskSubject,
    /** Null while nobody is found for the step (blocked `UNRESOLVED`, design E04 §4.1). */
    val assignee: Person?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    val blocked: BlockedReason?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val createdAt: Instant,
    /** When the decision is due (design E05 §4.4). */
    val dueAt: Instant? = null,
)

data class AdminTaskPage(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<AdminTaskResponse>,
    val nextCursor: String?,
    /** Every open task (of the assignee asked for), whatever the filter; on the first page only (redesign E07 X1). */
    val total: Int? = null,
    /** How many of them wait for reassignment (blocked); on the first page only. */
    val blocked: Int? = null,
    /** When the oldest of the blocked ones was given; on the first page only, null when none is blocked. */
    val oldestBlockedAt: Instant? = null,
    /** How many of them are past their due time; on the first page only. */
    val overdue: Int? = null,
    /** How many tasks match everything a search asked for; on the first page of a search only (feature update 17). */
    val matching: Int? = null,
)

data class ReassignCheckRequest(
    /** The people to check, 1 to 20. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val candidateIds: List<UUID>,
)

data class ReassignCandidate(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val eligible: Boolean,
    /** Why not, when not [eligible]. */
    val reason: ReassignBlock? = null,
)

data class ReassignCheckResponse(
    /** One per candidate, in the order asked. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val candidates: List<ReassignCandidate>,
)

data class ReassignRequest(
    val newAssigneeId: UUID,
    val reason: String? = null,
)

/**
 * Open tasks for reassignment (design E01 §5, T6), for holders of `workflow.tasks.reassign`. Reassigning needs a fresh
 * step-up, a reason, and an `Idempotency-Key`; the engine checks that the new assignee may hold the task.
 */
@RestController
@RequestMapping("/api/v1/admin/workflow/tasks")
@Tag(name = "workflow")
class WorkflowAdminController(
    private val queries: WorkflowQueries,
    private val workflows: Workflows,
    private val reassignChecks: ReassignChecks,
    private val handOns: WorkflowHandOns,
    private val kept: PrivateSubjects,
    private val views: AdminTaskViews,
    private val stepUp: StepUpCheck,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
    private val json: JsonMapper,
    private val clock: Clock,
) {
    @GetMapping
    @RequiresPermission(Permission.WORKFLOW_TASKS_REASSIGN)
    @Operation(
        operationId = "listOpenTasks",
        summary = "Open workflow tasks, or only the blocked or overdue ones; newest first, or the blocked ones first",
    )
    fun list(
        @RequestParam(defaultValue = "open") filter: String,
        @RequestParam(required = false) assignee: UUID?,
        @Parameter(schema = Schema(allowableValues = ["newest", "blocked"]))
        @RequestParam(defaultValue = "newest")
        sort: String,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "25") limit: Int,
    ): ResponseEntity<AdminTaskPage> {
        require(filter in FILTERS) { "filter is open, blocked or overdue" }
        require(sort in SORTS) { "sort is newest or blocked" }
        val page =
            transactions.readInTenant(TenantContext.current()) {
                val now = clock.instant()
                val overdueAt = if (filter == "overdue") now else null
                val tasks = queries.openTasks(filter == "blocked", assignee, cursor, limit, overdueAt, blockedFirst = sort == "blocked")
                val totals = if (cursor == null) queries.openTaskTotals(assignee, now) else null
                AdminTaskPage(
                    items = views.of(tasks.items),
                    nextCursor = tasks.nextCursor,
                    total = totals?.total,
                    blocked = totals?.blocked,
                    oldestBlockedAt = totals?.oldestBlockedAt,
                    overdue = totals?.overdue,
                )
            }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page)
    }

    @PostMapping("/{taskId}/reassign")
    @RequiresPermission(Permission.WORKFLOW_TASKS_REASSIGN)
    @Operation(operationId = "reassignTask", summary = "Give an open task to someone else")
    fun reassign(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: ReassignRequest,
    ): WorkflowView {
        stepUp.require()
        return transactions.inTenant(TenantContext.current()) {
            val user = (ActorContext.current().actor as? Actor.User)?.userId
            val request = "$user\n$taskId\n${json.writeValueAsString(body)}"
            idempotency.once("workflow.task.reassign", key, request) {
                workflows.reassign(taskId, body.newAssigneeId, body.reason).instanceId.toString()
            }
            // The instance as it is now (a replayed key answers with the current state, like the memo endpoints).
            val subject = checkNotNull(queries.subjectOfTask(taskId))
            checkNotNull(queries.viewOf(subject.type, subject.id))
        }
    }

    @PostMapping("/{taskId}/reassign-check")
    @RequiresPermission(Permission.WORKFLOW_TASKS_REASSIGN)
    @Operation(
        operationId = "checkReassignCandidates",
        summary = "Whether each person may take an open task, and why not, before reassigning it",
    )
    fun reassignCheck(
        @PathVariable taskId: UUID,
        @RequestBody body: ReassignCheckRequest,
    ): ReassignCheckResponse {
        require(body.candidateIds.size in 1..MAX_CANDIDATES) { "candidateIds holds 1 to $MAX_CANDIDATES people" }
        val asked = body.candidateIds.distinct()
        val blocks = transactions.readInTenant(TenantContext.current()) { reassignChecks.check(taskId, asked) }
        return ReassignCheckResponse(asked.map { ReassignCandidate(it, blocks[it] == null, blocks[it]) })
    }

    @PostMapping("/{taskId}/release")
    @RequiresPermission(Permission.WORKFLOW_TASKS_REASSIGN)
    @Operation(operationId = "releaseClaimedTask", summary = "Give a claimed step back to everyone it was offered to")
    fun release(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): WorkflowView =
        transactions.inTenant(TenantContext.current()) {
            val user = (ActorContext.current().actor as? Actor.User)?.userId
            kept.requireOpen(queries.subjectOfTask(taskId), "TASK_NOT_FOUND")
            idempotency.once("workflow.task.release.admin", key, "$user\n$taskId") {
                handOns.release(taskId, byAdministrator = true).instanceId.toString()
            }
            val subject = checkNotNull(queries.subjectOfTask(taskId))
            checkNotNull(queries.viewOf(subject.type, subject.id))
        }

    private companion object {
        val FILTERS = setOf("open", "blocked", "overdue")
        val SORTS = setOf("newest", "blocked")
        const val MAX_CANDIDATES = 20
    }
}

data class CancelRequest(
    /** Why the workflow stops; recorded in the history and shown to the people involved. */
    val reason: String?,
)

/** Stopping a running workflow (design E03 §4.4, §5): administrators with `workflow.instances.cancel`, after a step-up. */
@RestController
@RequestMapping("/api/v1/admin/workflow/instances")
@Tag(name = "workflow")
class WorkflowInstancesAdminController(
    private val queries: WorkflowQueries,
    private val workflows: Workflows,
    private val kept: PrivateSubjects,
    private val stepUp: StepUpCheck,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
    private val json: JsonMapper,
) {
    @PostMapping("/{instanceId}/cancel")
    @RequiresPermission(Permission.WORKFLOW_INSTANCES_CANCEL)
    @Operation(operationId = "cancelWorkflow", summary = "Cancel a running workflow with a reason")
    fun cancel(
        @PathVariable instanceId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: CancelRequest,
    ): WorkflowView {
        stepUp.require()
        return transactions.inTenant(TenantContext.current()) {
            val user = (ActorContext.current().actor as? Actor.User)?.userId
            kept.requireOpen(queries.subjectOfInstance(instanceId), "INSTANCE_NOT_FOUND")
            idempotency.once("workflow.instance.cancel", key, "$user\n$instanceId\n${json.writeValueAsString(body)}") {
                workflows.cancel(instanceId, body.reason).instanceId.toString()
            }
            val subject = queries.subjectOfInstance(instanceId) ?: throw WorkflowRefusedException("INSTANCE_NOT_FOUND")
            checkNotNull(queries.viewOf(subject.type, subject.id))
        }
    }
}
