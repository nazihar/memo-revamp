package com.memo.signature.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.etagOf
import com.memo.common.web.ifMatchVersion
import com.memo.signature.SignatureSubject
import com.memo.signature.SignatureSubjectKind
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** `POST /signatures/requests`: a document made before signing was switched on, or after a cancel. */
data class OpenSignatureRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subjectKind: SignatureSubjectKind,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subjectId: UUID,
)

data class CancelSignatureRequest(
    /** Why, 1 to 500 characters: shown on the request; the audit keeps its SHA-256. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val reason: String,
)

/**
 * Signature requests (design E06 §3): a subject's requests and one request for its readers (and the request's signers),
 * opening one by hand and cancelling it for the subject's managers, and the viewer's own waiting slots. Signing itself, the
 * document and the checks come with T4.
 */
@RestController
@Tag(name = "signature")
class SignatureRequestsController(
    private val requests: SignatureRequestService,
    private val views: SignatureViews,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/signatures/requests")
    @SignedIn
    @Operation(operationId = "listSignatureRequests", summary = "A document's signature requests, the newest first (its readers)")
    fun list(
        @RequestParam subjectKind: SignatureSubjectKind,
        @RequestParam subjectId: UUID,
    ): ResponseEntity<List<SignatureRequestView>> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { views.ofSubject(SignatureSubject(subjectKind, subjectId)) })

    @GetMapping("/api/v1/signatures/requests/{id}")
    @SignedIn
    @Operation(operationId = "getSignatureRequest", summary = "One signature request: its slots, head and the viewer's part (ETag)")
    fun get(
        @PathVariable id: UUID,
    ): ResponseEntity<SignatureRequestView> {
        val view = transactions.readInTenant(TenantContext.current()) { views.view(id) }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(view.version))
            .body(view)
    }

    @PostMapping("/api/v1/signatures/requests")
    @SignedIn
    @Operation(
        operationId = "openSignatureRequest",
        summary =
            "Ask for signatures on a made document (a secretary of the committee not recused, or forums.manage): 201; 409 " +
                "SIGNING_OFF, NOT_READY, NOTHING_TO_SIGN, ALREADY_OPEN",
    )
    fun open(
        @RequestBody body: OpenSignatureRequest,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<SignatureRequestView> {
        val view =
            transactions.inTenant(TenantContext.current()) {
                val id =
                    idempotency.once("signature.request.open", key, fingerprint("${body.subjectKind}:${body.subjectId}")) {
                        requests.openByHand(SignatureSubject(body.subjectKind, body.subjectId)).id.toString()
                    }
                views.view(UUID.fromString(id))
            }
        return ResponseEntity
            .status(HttpStatus.CREATED)
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(view.version))
            .body(view)
    }

    @PostMapping("/api/v1/signatures/requests/{id}/cancel")
    @SignedIn
    @Operation(
        operationId = "cancelSignatureRequest",
        summary = "Cancel open signatures with a reason (the subject's managers; If-Match): 409 NOT_OPEN, BUSY; 412 when it moved on",
    )
    fun cancel(
        @PathVariable id: UUID,
        @RequestBody body: CancelSignatureRequest,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<SignatureRequestView> {
        val version = ifMatchVersion(ifMatch)
        val reason = body.reason.trim()
        if (reason.isEmpty() || reason.length > MAX_REASON) {
            throw SignatureRejectedException(listOf(FieldProblem("reason", "LENGTH", "1 to $MAX_REASON characters.")))
        }
        val view =
            transactions.inTenant(TenantContext.current()) {
                idempotency.once("signature.request.cancel", key, fingerprint("$id:$version:$reason")) {
                    requests.cancel(id, reason, version).id.toString()
                }
                views.view(id)
            }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(view.version))
            .body(view)
    }

    @GetMapping("/api/v1/me/signatures")
    @SignedIn
    @Operation(
        operationId = "listMySignatures",
        summary = "My slots of open signature requests (WAITING by default), oldest first, a page at a time (cursor)",
    )
    fun mine(
        @RequestParam(defaultValue = "WAITING") state: SignatureSlotState,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "50") limit: Int,
    ): ResponseEntity<MySignaturesPage> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { views.mine(state, cursor, limit.coerceIn(1, MAX_PAGE)) })

    private fun fingerprint(request: String): String = "${actorOrNull()}\n$request"

    private companion object {
        const val MAX_PAGE = 100
        const val MAX_REASON = 500
    }
}
