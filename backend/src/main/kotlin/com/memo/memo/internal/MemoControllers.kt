package com.memo.memo.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.authz.SignedIn
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import com.memo.common.web.etagOf
import com.memo.common.web.ifMatchVersion
import com.memo.common.web.unreadableBody
import com.memo.identity.UserSummaries
import com.memo.org.OrgDirectory
import com.memo.system.Idempotency
import com.memo.workflow.DefinitionChoice
import com.memo.workflow.RouteEntry
import com.memo.workflow.WorkflowDefinitions
import com.memo.workflow.Workflows
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.time.Clock
import java.util.UUID

data class MemoRequest(
    val subject: String,
    val typeId: UUID,
    /** Null: the type's default classification. */
    val classificationId: UUID? = null,
    /**
     * The values of the type's fields by key (ADR-0043): text, numbers as decimal strings, dates as `YYYY-MM-DD`, unit and
     * person ids, choice keys, `{value, currency}` for an amount, a list of keys for a multiple choice. On an edit, null
     * leaves them unchanged. Required fields are checked at submit.
     */
    val metadata: Map<String, Any?>? = null,
    /**
     * On create only (design E05 §13, X5): the memo the new draft follows up, linked as FOLLOWS_UP in the create's
     * transaction. A numbered memo the creator may read, never a draft or a discarded one. Refused on an edit.
     */
    val followsUpId: UUID? = null,
)

/**
 * Memos (design E01 §5). Creating and discarding need an `Idempotency-Key`, bound to the actor, so a key replayed by
 * someone else is refused; edits need `If-Match`. Memos the actor may not see answer 404.
 */
@RestController
@RequestMapping("/api/v1/memos")
@Tag(name = "memo")
class MemosController(
    private val notes: MemoNotes,
    private val memos: Memos,
    private val copies: MemoCopies,
    private val routes: MemoRoutes,
    private val reviews: MemoReviews,
    private val views: MemoViews,
    private val links: MemoLinks,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
    private val json: JsonMapper,
) {
    @PostMapping
    @RequiresPermission(Permission.MEMO_CREATE)
    @Operation(operationId = "createMemo", summary = "Create a draft memo")
    fun create(
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: MemoRequest,
    ): ResponseEntity<MemoView> {
        val created =
            transactions.inTenant(TenantContext.current()) {
                val id =
                    idempotency.once("memo.create", key, fingerprint(json.writeValueAsString(body))) {
                        // X5: the target is checked first, and the draft and its link are one transaction, so a refused
                        // follow-up creates nothing.
                        val target = body.followsUpId?.let(links::followUpTarget)
                        val memo = memos.create(MemoFields(body.subject, body.typeId, body.classificationId, body.metadata))
                        target?.let { links.followUp(memo.id, it) }
                        memo.id.toString()
                    }
                views.of(memos.get(UUID.fromString(id)))
            }
        // ADR-0048 (amended 2026-12-13): a new memo starts without a document. The draft offers FILL_FROM_TEMPLATE, so the
        // author fills the type's details first and the template is filled with them.
        val view = created
        return ResponseEntity
            .created(URI.create("/api/v1/memos/${view.id}"))
            .eTag(etagOf(view.version))
            .body(view)
    }

    @GetMapping("/{id}")
    @SignedIn
    @Operation(operationId = "getMemo", summary = "A memo the actor takes part in")
    fun get(
        @PathVariable id: UUID,
    ): ResponseEntity<MemoView> {
        val (memo, view) =
            transactions.readInTenant(TenantContext.current()) {
                val memo = memos.get(id)
                memo to views.of(memo)
            }
        // A copy recipient's or an approver's first open is a read receipt (ADR-0050), in a write of its own.
        if (view.readingAs == ParticipantKind.COPY || view.readingAs == ParticipantKind.APPROVER) {
            transactions.inTenant(TenantContext.current()) { copies.recordOpen(memo, view.document?.number) }
        }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(view.version))
            .body(view)
    }

    @PutMapping("/{id}")
    @SignedIn
    @Operation(operationId = "updateMemo", summary = "Change a memo's subject, type or classification")
    fun update(
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: MemoRequest,
    ): ResponseEntity<MemoView> {
        val version = ifMatchVersion(ifMatch)
        if (body.followsUpId != null) {
            throw MemoRejectedException(
                listOf(FieldProblem("followsUpId", "CREATE_ONLY", "A follow-up is set when the memo is created; add a link instead.")),
            )
        }
        val view =
            transactions.inTenant(TenantContext.current()) {
                views.of(memos.update(id, version, MemoFields(body.subject, body.typeId, body.classificationId, body.metadata)))
            }
        return ResponseEntity.ok().eTag(etagOf(view.version)).body(view)
    }

    @PutMapping("/{id}/route")
    @SignedIn
    @Operation(operationId = "replaceMemoRoute", summary = "Set the ordered approvers of a memo")
    fun route(
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: RouteRequest,
    ): ResponseEntity<MemoView> {
        val version = ifMatchVersion(ifMatch)
        val view =
            transactions.inTenant(TenantContext.current()) {
                views.of(
                    routes.replace(
                        id,
                        version,
                        body.entries ?: body.approvers.map(RouteEntry::person),
                    ),
                )
            }
        return ResponseEntity.ok().eTag(etagOf(view.version)).body(view)
    }

    @PostMapping("/{id}/submit")
    @SignedIn
    @Operation(operationId = "submitMemo", summary = "Send a draft to its first approver")
    fun submit(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody(required = false) body: RemarkRequest?,
    ): ResponseEntity<MemoView> =
        act(key, "memo.submit", id, body) { notes.decision({ memos.get(id) }, body) { r -> reviews.submit(id, r) } }

    @PostMapping("/{id}/resubmit")
    @SignedIn
    @Operation(operationId = "resubmitMemo", summary = "Start the next round after a return")
    fun resubmit(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody(required = false) body: RemarkRequest?,
    ): ResponseEntity<MemoView> =
        act(key, "memo.resubmit", id, body) {
            notes.decision({ memos.get(id) }, body) { r -> reviews.resubmit(id, r) }
        }

    @PostMapping("/{id}/withdraw")
    @SignedIn
    @Operation(operationId = "withdrawMemo", summary = "Withdraw a memo from review")
    fun withdraw(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody(required = false) body: RemarkRequest?,
    ): ResponseEntity<MemoView> =
        act(key, "memo.withdraw", id, body) {
            notes.decision({ memos.get(id) }, body) { r -> reviews.withdraw(id, r) }
        }

    @PostMapping("/{id}/recall")
    @SignedIn
    @Operation(operationId = "recallMemo", summary = "Pull a memo back before any approver acted")
    fun recall(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody(required = false) body: RemarkRequest?,
    ): ResponseEntity<MemoView> = act(key, "memo.recall", id, body) { reviews.recall(id, body?.remark) }

    @PostMapping("/{id}/discard")
    @SignedIn
    @Operation(operationId = "discardMemo", summary = "Discard a draft")
    fun discard(
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<MemoView> = act(key, "memo.discard", id, null) { memos.discard(id) }

    /** Runs a memo action once per key, then answers with the memo as it is now. */
    private fun act(
        key: String,
        operation: String,
        id: UUID,
        body: Any?,
        action: () -> Memo,
    ): ResponseEntity<MemoView> {
        val view =
            transactions.inTenant(TenantContext.current()) {
                idempotency.once(operation, key, fingerprint("$id\n${json.writeValueAsString(body)}")) { action().id.toString() }
                views.of(memos.get(id))
            }
        return ResponseEntity.ok().eTag(etagOf(view.version)).body(view)
    }
}

data class RouteRequest(
    /** The approvers in order, people only; ignored when [entries] is given. */
    val approvers: List<UUID> = emptyList(),
    /** The route with positions and groups as well as people (design E04 §4.7). */
    val entries: List<RouteEntry>? = null,
)

/** A decision on a memo's task: its remark, and the comments the approver chose to send with it (item 2). */
data class TaskDecisionRequest(
    /** Plain text; kept for older clients. Ignored when [remarkBody] is given. */
    val remark: String? = null,
    /** The remark as a note, `noteDoc/v1` (ADR-0049); its plain text becomes the action's remark. */
    val remarkBody: tools.jackson.databind.JsonNode? = null,
    /** The caller's own marks to send, by id, at most 50: only marks with words, never a drawing. None by default. */
    val commentIds: List<UUID>? = null,
    /** Approving only: the saved signature shown before confirming (`getMemoSigningPreview`), so another is never placed. */
    val signatureId: UUID? = null,
) {
    fun asRemark() = RemarkRequest(remark, remarkBody)
}

data class RemarkRequest(
    /** Plain text; kept for older clients. Ignored when [remarkBody] is given. */
    val remark: String? = null,
    /** The remark as a note, `noteDoc/v1` (ADR-0049); its plain text becomes the action's remark. */
    val remarkBody: tools.jackson.databind.JsonNode? = null,
)

/** The request as [Idempotency] compares it: with the actor, so another user's replay of a key is refused (422). */
internal fun fingerprint(request: String): String {
    val user = (ActorContext.current().actor as? Actor.User)?.userId
    return "$user\n$request"
}

/** Where to send the memo back to: a step listed in the memo's `sendBackTargets`. */
data class SendBackRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val targetStepId: UUID,
    val remark: String?,
)

/** Forward, delegate or ask: the person, and the remark (the reason, or the question). */
data class HandOnRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val to: UUID,
    val remark: String?,
)

/** Refer for opinion: up to ten people, and what they should comment on. */
data class ReferRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val to: List<UUID>,
    val remark: String?,
)

/** A memo type as the create form needs it. */
data class MemoTypeOption(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    val defaultClassificationId: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val stepUpOnApprove: Boolean,
    /** Whether the type has fields to fill in (fetch them with `getMemoTypeForm`). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val hasFields: Boolean = false,
    /** When memos of the type get their number (ADR-0044). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val numberingMoment: NumberMoment = NumberMoment.ON_SUBMIT,
    /** Whether the type has a template the draft's document can start from (ADR-0048). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val template: Boolean = false,
)

/** The form of a memo type: its published version's fields, in order. */
data class MemoTypeForm(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val fields: List<MemoField>,
    /** When memos of the type get their number (ADR-0044). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val numberingMoment: NumberMoment,
)

@RestController
@RequestMapping("/api/v1/memo-types")
@Tag(name = "memo")
class MemoTypesController(
    private val access: MemoTypeAccess,
    private val templates: MemoTemplateStore,
    private val transactions: TenantTransactions,
) {
    @GetMapping
    @SignedIn
    @Operation(operationId = "listMemoTypes", summary = "The active memo types the caller may raise")
    fun list(): List<MemoTypeOption> =
        transactions.readInTenant(TenantContext.current()) {
            access.raisable(currentUser()).map { (type, version) ->
                MemoTypeOption(
                    type.id,
                    type.name,
                    type.defaultClassificationId,
                    type.stepUpOnApprove,
                    version.settings.fields.isNotEmpty(),
                    version.settings.numbering.moment,
                    templates.of(version.id)?.present == true,
                )
            }
        }

    @GetMapping("/{id}/form")
    @SignedIn
    @Operation(operationId = "getMemoTypeForm", summary = "The fields of a memo type the caller may raise")
    fun form(
        @PathVariable id: UUID,
    ): MemoTypeForm =
        transactions.readInTenant(TenantContext.current()) {
            val version = access.raisableVersion(id, currentUser())
            MemoTypeForm(id, version.settings.name, version.number, version.settings.fields, version.settings.numbering.moment)
        }

    private fun currentUser(): UUID =
        (ActorContext.current().actor as? Actor.User)?.userId ?: throw IllegalStateException("memo types are listed for signed-in users")
}

/** A new memo type: its name and short code (used in memo numbers); everything else is set on its draft. */
data class NewMemoTypeRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val code: String,
)

/** Whether a memo type is offered for new memos. */
data class ActiveRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val active: Boolean,
)

/** Memo-type administration (design E01 §5): since E03 a type chooses its workflow definition and route policy. */
@RestController
@RequestMapping("/api/v1/admin/memo-types")
@Tag(name = "memo")
class AdminMemoTypesController(
    private val types: MemoTypes,
    private val definitions: WorkflowDefinitions,
    private val users: UserSummaries,
    private val directory: OrgDirectory,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
    private val json: JsonMapper,
    private val versions: MemoTypeVersionStore,
) {
    @GetMapping
    @RequiresPermission(Permission.MEMO_TYPES_MANAGE, orAnyOf = [Permission.MEMO_TYPES_APPROVE])
    @Operation(operationId = "listAllMemoTypes", summary = "Every memo type, active or not")
    fun list(): ResponseEntity<List<MemoType>> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { named(types.all()) })

    @GetMapping("/definitions")
    @RequiresPermission(Permission.MEMO_TYPES_MANAGE, orAnyOf = [Permission.MEMO_TYPES_APPROVE])
    @Operation(operationId = "listMemoTypeDefinitions", summary = "Published workflow definitions a memo type can run on")
    fun definitions(): List<DefinitionChoice> =
        transactions.readInTenant(TenantContext.current()) { definitions.published(MemoWorkflowSubject.TYPE) }

    @PostMapping
    @RequiresPermission(Permission.MEMO_TYPES_MANAGE)
    @Operation(operationId = "createMemoType", summary = "Start a memo type as draft version 1")
    fun create(
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: NewMemoTypeRequest,
    ): ResponseEntity<MemoType> {
        val type =
            transactions.inTenant(TenantContext.current()) {
                val id =
                    idempotency.once("memo.type.create", key, fingerprint(json.writeValueAsString(body))) {
                        types
                            .createDraft(body.name, body.code)
                            .first.id
                            .toString()
                    }
                types.get(UUID.fromString(id))
            }
        return ResponseEntity
            .created(URI.create("/api/v1/admin/memo-types/${type.id}"))
            .eTag(etagOf(type.version))
            .body(type)
    }

    @PutMapping("/{id}/active")
    @RequiresPermission(Permission.MEMO_TYPES_MANAGE)
    @Operation(operationId = "setMemoTypeActive", summary = "Switch a memo type on or off")
    fun setActive(
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: ActiveRequest,
    ): ResponseEntity<MemoType> {
        val version = ifMatchVersion(ifMatch)
        val type = transactions.inTenant(TenantContext.current()) { types.setActive(id, version, body.active) }
        return ResponseEntity.ok().eTag(etagOf(type.version)).body(type)
    }

    /** The types with the names of their allowed people and positions, and their open versions. */
    private fun named(all: List<MemoType>): List<MemoType> {
        val open = versions.open()
        val people =
            users
                .of((all.flatMap { it.allowedApprovers.people } + open.values.mapNotNull { it.submittedBy }).toSet())
                .mapValues { it.value.displayName }
        val positions = directory.positions(all.flatMap { it.allowedApprovers.positions }.toSet()).mapValues { it.value.title }
        return all.map { type ->
            val allowed = type.allowedApprovers
            val pending =
                open[type.id]?.let { v ->
                    PendingVersion(v.number, v.state, v.submittedBy?.let { Named(it, people[it].orEmpty()) }, v.submittedAt)
                }
            type.copy(
                allowedNames = (people.filterKeys { it in allowed.people } + positions.filterKeys { it in allowed.positions }),
                pending = pending,
            )
        }
    }
}

/**
 * An approver's actions on a memo task (design E01 §5). Each needs an `Idempotency-Key` bound to the actor; the answer is
 * the memo as it is now, so the client needs no second request. Approving may need a fresh step-up (401).
 */
@RestController
@RequestMapping("/api/v1/tasks")
@Tag(name = "memo")
class MemoTasksController(
    private val notes: MemoNotes,
    private val tasks: MemoTasks,
    private val memos: Memos,
    private val views: MemoViews,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
    private val json: JsonMapper,
) {
    @PostMapping("/{taskId}/approve")
    @SignedIn
    @Operation(operationId = "approveTask", summary = "Approve the memo of a task")
    fun approve(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody(required = false) body: TaskDecisionRequest?,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.approve", taskId, body) {
            notes.decision({ tasks.memoOf(taskId) }, body?.asRemark(), body?.commentIds.orEmpty()) { r ->
                tasks.approve(taskId, r, body?.signatureId)
            }
        }

    @PostMapping("/{taskId}/return")
    @SignedIn
    @Operation(operationId = "returnTask", summary = "Return the memo of a task to its initiator")
    fun returnToInitiator(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: TaskDecisionRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.return", taskId, body) {
            notes.decision({ tasks.memoOf(taskId) }, body.asRemark(), body.commentIds.orEmpty()) { r -> tasks.returnToInitiator(taskId, r) }
        }

    @PostMapping("/{taskId}/reject")
    @SignedIn
    @Operation(operationId = "rejectTask", summary = "Reject the memo of a task")
    fun reject(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: TaskDecisionRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.reject", taskId, body) {
            notes.decision({ tasks.memoOf(taskId) }, body.asRemark(), body.commentIds.orEmpty()) { r -> tasks.reject(taskId, r) }
        }

    @PostMapping("/{taskId}/send-back")
    @SignedIn
    @Operation(operationId = "sendBackTask", summary = "Send the memo back to an earlier step of this round")
    fun sendBack(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: SendBackRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.send_back", taskId, body) { tasks.handOn(taskId) { it.sendBack(taskId, body.targetStepId, body.remark) } }

    @PostMapping("/{taskId}/forward")
    @SignedIn
    @Operation(operationId = "forwardTask", summary = "Hand the task to someone else, who then holds the step")
    fun forward(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: HandOnRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.forward", taskId, body) {
            tasks.handOn(taskId) { it.forward(taskId, body.to, body.remark) }
        }

    @PostMapping("/{taskId}/delegate")
    @SignedIn
    @Operation(operationId = "delegateTask", summary = "Hand the task to someone who acts for you")
    fun delegate(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: HandOnRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.delegate", taskId, body) {
            tasks.handOn(taskId) { it.delegate(taskId, body.to, body.remark) }
        }

    @PostMapping("/{taskId}/ask")
    @SignedIn
    @Operation(operationId = "askOnTask", summary = "Ask someone a question; the task waits for the answer")
    fun ask(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: HandOnRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.ask", taskId, body) { tasks.handOn(taskId) { it.ask(taskId, body.to, body.remark) } }

    @PostMapping("/{taskId}/answer")
    @SignedIn
    @Operation(operationId = "answerTask", summary = "Answer the question this task asks")
    fun answer(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: RemarkRequest,
    ): ResponseEntity<MemoView> = act(key, "workflow.task.answer", taskId, body) { tasks.handOn(taskId) { it.answer(taskId, body.remark) } }

    @PostMapping("/{taskId}/refer")
    @SignedIn
    @Operation(operationId = "referTask", summary = "Ask people for their opinions; you keep the task")
    fun refer(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: ReferRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.refer", taskId, body) {
            tasks.handOn(taskId) { it.refer(taskId, body.to, body.remark) }
        }

    @PostMapping("/{taskId}/opinion")
    @SignedIn
    @Operation(operationId = "giveOpinion", summary = "Give the opinion this task asks for")
    fun opinion(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: RemarkRequest,
    ): ResponseEntity<MemoView> =
        act(key, "workflow.task.opinion", taskId, body) {
            tasks.handOn(taskId) { it.giveOpinion(taskId, body.remark) }
        }

    private fun act(
        key: String,
        operation: String,
        taskId: UUID,
        body: Any?,
        action: () -> Memo,
    ): ResponseEntity<MemoView> {
        val view =
            transactions.inTenant(TenantContext.current()) {
                val memo =
                    idempotency.once(
                        operation,
                        key,
                        fingerprint("$taskId\n${json.writeValueAsString(body)}"),
                    ) { action().id.toString() }
                views.of(memos.get(UUID.fromString(memo)))
            }
        return ResponseEntity.ok().eTag(etagOf(view.version)).body(view)
    }
}

/** The initiator's boxes and a memo's history (design E01 §5). */
@RestController
@RequestMapping("/api/v1/memos")
@Tag(name = "memo")
class MemoListsController(
    private val inbox: MemoInbox,
    private val transactions: TenantTransactions,
) {
    @GetMapping
    @SignedIn
    @Operation(
        operationId = "listMyMemos",
        summary = "My drafts, sent or closed memos; the sent ones only in review or only returned with status",
    )
    fun box(
        @RequestParam box: String,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "25") limit: Int,
        @RequestParam(required = false) status: SentStatus?,
    ): ResponseEntity<BoxPage> {
        val which =
            MemoBox.entries.firstOrNull { it.name.equals(box, ignoreCase = true) }
                ?: throw IllegalArgumentException("box is drafts, sent or closed")
        if (status != null && which != MemoBox.SENT) {
            throw MemoRejectedException(listOf(FieldProblem("status", "NOT_ALLOWED", "Only the sent box filters by status.")))
        }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { inbox.box(which, cursor, limit, status) })
    }

    @GetMapping("/{id}/history")
    @SignedIn
    @Operation(operationId = "getMemoHistory", summary = "A memo's actions by round")
    fun history(
        @PathVariable id: UUID,
    ): ResponseEntity<List<HistoryRound>> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { inbox.history(id) })
}

/**
 * The signed-in user's open tasks (design E01 §5): newest first or by due time; and My tasks with words, types, the due
 * filter, three orders and a total (redesign E04 design §9.2), the words in the body only.
 */
@RestController
@RequestMapping("/api/v1/inbox")
@Tag(name = "memo")
class InboxController(
    private val inbox: MemoInbox,
    private val queries: InboxQueries,
    private val transactions: TenantTransactions,
    private val limiter: RateLimiter,
    private val clock: Clock,
) {
    @PostMapping("/tasks/query")
    @SignedIn
    @Operation(
        operationId = "queryMyTasks",
        summary =
            "My open tasks filtered by words (subject or reference), memo types and due, in due, newest or oldest order; " +
                "the total on the first page, and when due soon ends",
    )
    fun query(
        @RequestBody(required = false) body: InboxQuery?,
    ): ResponseEntity<InboxPage> {
        val query = queries.check(body ?: InboxQuery())
        // Words make it a search: one token each, before the transaction (threat model E04 D1).
        if (query.hasWords) {
            limiter.consume(RateLimit.INBOX_FILTER_PER_USER, "${TenantContext.current()}:${ActorContext.current().actor.id.orEmpty()}")
        }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { inbox.tasks(query, clock.instant()) })
    }

    /**
     * A body Jackson cannot read (an unknown sort or due value, a type that is not an id): 422 naming the field, as the
     * other invalid fields are. The value is never echoed: it may be someone's words.
     */
    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadable(ex: HttpMessageNotReadableException): ResponseEntity<ProblemDetail> = unreadableBody(ex)

    @GetMapping("/tasks")
    @SignedIn
    @Operation(
        operationId = "listMyTasks",
        summary = "My open tasks: newest first, or with sort=due by due time (overdue first, those without a due time last)",
    )
    fun tasks(
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "25") limit: Int,
        @RequestParam(defaultValue = "assigned") sort: String,
    ): ResponseEntity<InboxPage> {
        require(sort == "assigned" || sort == "due") { "sort is assigned or due" }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { inbox.tasks(cursor, limit, byDue = sort == "due") })
    }
}

/**
 * Claiming and releasing a memo task shared by several candidates (design E04 §4.2): the candidate who claims it decides
 * it alone until they release it; and standing aside with a declared interest (§4.4). Each needs an `Idempotency-Key`;
 * the answer is the memo as it is now.
 */
@RestController
@RequestMapping("/api/v1/tasks")
@Tag(name = "memo")
class MemoTaskClaimsController(
    private val tasks: MemoTasks,
    private val interests: MemoInterests,
    private val memos: Memos,
    private val views: MemoViews,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
) {
    @PostMapping("/{taskId}/claim")
    @SignedIn
    @Operation(operationId = "claimTask", summary = "Take a step offered to several people; the others wait until you release it")
    fun claim(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<MemoView> = act(key, "workflow.task.claim", taskId) { tasks.handOn(taskId) { it.claim(taskId) } }

    @PostMapping("/{taskId}/release")
    @SignedIn
    @Operation(operationId = "releaseTask", summary = "Give a step you claimed back to everyone it was offered to")
    fun release(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<MemoView> = act(key, "workflow.task.release", taskId) { tasks.handOn(taskId) { it.release(taskId) } }

    @PostMapping("/{taskId}/recuse")
    @SignedIn
    @Operation(operationId = "recuseFromTask", summary = "Declare an interest in the memo and stand aside; the step goes to someone else")
    fun recuse(
        @PathVariable taskId: UUID,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestBody body: RemarkRequest,
    ): ResponseEntity<MemoView> = act(key, "workflow.task.recuse", taskId) { interests.recuse(taskId, body.remark) }

    private fun act(
        key: String,
        operation: String,
        taskId: UUID,
        action: () -> Memo,
    ): ResponseEntity<MemoView> {
        val view =
            transactions.inTenant(TenantContext.current()) {
                val memo = idempotency.once(operation, key, fingerprint("$taskId")) { action().id.toString() }
                views.of(memos.get(UUID.fromString(memo)))
            }
        return ResponseEntity.ok().eTag(etagOf(view.version)).body(view)
    }
}

data class InterestRequest(
    val userId: UUID,
    /** What the interest is (kept with the memo, never in the audit log). */
    val reason: String? = null,
)

/** The people with a declared interest in a memo (design E04 §4.4), listed by its initiator while the memo is theirs to edit. */
@RestController
@RequestMapping("/api/v1/memos/{id}/interests")
@Tag(name = "memo")
class MemoInterestsController(
    private val interests: MemoInterests,
    private val views: MemoViews,
    private val transactions: TenantTransactions,
) {
    @PostMapping
    @SignedIn
    @Operation(operationId = "declareMemoInterest", summary = "Record that someone has an interest in the memo")
    fun declare(
        @PathVariable id: UUID,
        @RequestBody body: InterestRequest,
    ): MemoView = transactions.inTenant(TenantContext.current()) { views.of(interests.declare(id, body.userId, body.reason)) }

    @DeleteMapping("/{userId}")
    @SignedIn
    @Operation(operationId = "removeMemoInterest", summary = "Remove a declared interest")
    fun remove(
        @PathVariable id: UUID,
        @PathVariable userId: UUID,
    ): MemoView = transactions.inTenant(TenantContext.current()) { views.of(interests.remove(id, userId)) }
}
