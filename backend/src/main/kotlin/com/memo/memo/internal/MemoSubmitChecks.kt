package com.memo.memo.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.docedit.DocumentEditing
import com.memo.workflow.RouteEntry
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** What stands between a memo and its approvers now, with what a submit needs when nothing does. */
class SubmitCheck(
    val problems: List<FieldProblem>,
    val route: List<RouteEntry>,
    /** The type version it would be submitted under; null when its type has none published. */
    val version: MemoTypeVersionRow?,
    /** The details it would be submitted with: those of fields the type still has. */
    val values: Map<String, Any> = emptyMap(),
)

/**
 * Everything a memo needs before it goes to its approvers (design E01 §3), in one place: [MemoReviews] refuses a submit or
 * a resubmit with these problems, and [forAuthor] tells the author the same ones before they press it, so the two cannot
 * disagree. Reads only. Inside a tenant transaction.
 */
@Component
class MemoSubmitChecks(
    private val memos: Memos,
    private val routes: MemoRoutes,
    private val editing: DocumentEditing,
    private val types: MemoTypes,
    private val metadata: MemoMetadata,
    private val numbers: MemoNumbers,
    private val attachments: MemoAttachments,
    private val copies: MemoCopies,
) {
    /** A draft: its document, type, details, number, attachments, approvers and copies, under the type as published today. */
    fun ofDraft(memo: Memo): SubmitCheck {
        val type = types.get(memo.typeId)
        val version = types.published(memo.typeId)
        val route = route(memo, type)
        val fields = version?.settings?.fields.orEmpty()
        val keys = fields.map { it.key }.toSet()
        val checked = metadata.check(fields, memo.metadata.filterKeys { it in keys }, requireAll = true)
        val problems =
            listOfNotNull(
                FieldProblem("document", "required", "Upload the memo document first.").takeIf { memo.documentFileId == null },
                FieldProblem("typeId", "inactive", "This memo type is no longer used.").takeIf { !type.active || version == null },
            ) + checked.problems + version?.let { numbers.problems(memo, it) }.orEmpty() +
                version?.let { attachments.problems(memo, it.settings.attachmentRules) }.orEmpty() + problems(memo, type, route) +
                copies.problemsAtSubmit(memo)
        return SubmitCheck(problems, route, version, checked.values)
    }

    /** A returned memo: its approvers, attachments and copies, under the version it was submitted under, not today's (ADR-0043). */
    fun ofReturned(memo: Memo): SubmitCheck {
        val type = types.forMemo(memo)
        val version = types.versionFor(memo)
        val route = route(memo, type)
        val problems =
            problems(memo, type, route) + version?.let { attachments.problems(memo, it.settings.attachmentRules) }.orEmpty() +
                copies.problemsAtSubmit(memo)
        return SubmitCheck(problems, route, version)
    }

    /** What is still open in an editor: a review never starts on a file that may still change (ADR-0037). */
    fun openInEditor(memo: Memo): List<FieldProblem> =
        listOfNotNull(
            FieldProblem("document", BEING_EDITED, "The document is open in the editor. Close it and wait for the save.")
                .takeIf { memo.documentFileId?.let(editing::beingEdited) == true },
            FieldProblem("attachments", BEING_EDITED, "An attachment is open in the editor. Close it and wait for the save.")
                .takeIf { attachments.beingEdited(memo.id) },
        )

    /** The problems the author would be refused with if they sent the memo now; empty when it is ready. */
    fun forAuthor(id: UUID): List<FieldProblem> {
        val memo = memos.own(id)
        refuseIf(!memo.status.editable, "WRONG_STATE") { "Only a draft or a memo returned to you can be submitted." }
        val check = if (memo.status == MemoStatus.DRAFT) ofDraft(memo) else ofReturned(memo)
        return openInEditor(memo) + check.problems
    }

    /** The initiator's route, unless the type's definition names every step (`FIXED`): then there is none. */
    private fun route(
        memo: Memo,
        type: MemoType?,
    ): List<RouteEntry> = if (type?.routePolicy == RoutePolicy.FIXED) emptyList() else routes.route(memo.id)

    private fun problems(
        memo: Memo,
        type: MemoType?,
        route: List<RouteEntry>,
    ) = if (type?.routePolicy == RoutePolicy.FIXED) {
        emptyList()
    } else {
        routes.problems(memo, route).ifEmpty { routes.authority(memo, type, route) }
    }

    companion object {
        const val BEING_EDITED = "BEING_EDITED"
    }
}

/** What is still missing before the memo can be sent, as submitting would say it. */
data class SubmitCheckView(
    /** Whether nothing is missing now; submitting checks everything again. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val ready: Boolean,
    /** What submitting would refuse, in the form of its 422 `errors`; `BEING_EDITED` for a file still open in the editor. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val problems: List<FieldProblem>,
)

/** The check before the submit form opens (owner's update 13): for the memo's author, read only. */
@RestController
@RequestMapping("/api/v1/memos/{id}")
@Tag(name = "memo")
class MemoSubmitCheckController(
    private val checks: MemoSubmitChecks,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/submit-check")
    @SignedIn
    @Operation(operationId = "checkMemoSubmit", summary = "What is still missing before the memo can be submitted or resubmitted")
    fun check(
        @PathVariable id: UUID,
    ): ResponseEntity<SubmitCheckView> {
        val problems = transactions.readInTenant(TenantContext.current()) { checks.forAuthor(id) }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(SubmitCheckView(problems.isEmpty(), problems))
    }
}
