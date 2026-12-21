package com.memo.signature.internal

import com.memo.common.authz.SignedIn
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.etagOf
import com.memo.common.web.ifMatchVersion
import com.memo.files.FileServing
import com.memo.files.OpenAudit
import com.memo.files.ServeOutcome
import com.memo.files.ServedContent
import com.memo.system.Idempotency
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** `POST /signatures/requests/{id}/sign`: the slot, and the head's SHA-256 the signer saw (design E06 §3). */
data class SignSlotRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val slotId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val expectedHeadSha256: String,
)

/** `POST /signatures/requests/{id}/slots/{slotId}/signer`: who a manager names for an open slot. */
data class NameSignerRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
)

/**
 * The head of a request's document, streamed to its readers (design E06 §3): ADR-0061's `FileServing` (ranges, `HEAD`,
 * `If-None-Match`), which skips the purpose's `mayRead` (signed revisions are never served by the generic files endpoints),
 * the open audited `signature.document.opened` once per session and revision.
 */
@Component
class SignatureDocumentStreams(
    private val serving: FileServing,
) {
    fun head(
        row: RequestRow,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val details =
            mapOf(
                "revision" to row.headRevision,
                "sha256" to row.headSha256,
                "subjectKind" to row.subject.kind.name,
                "subjectId" to row.subject.id.toString(),
            )
        val audit = OpenAudit("signature.document.opened", SignatureRequestService.OBJECT_TYPE, row.id.toString(), details)
        val outcome = serving.serve(row.headVersionId, ServedContent.ORIGINAL, request, response, audit)
        if (outcome != ServeOutcome.SERVED) throw SignatureNotFoundException()
    }
}

/**
 * Signing (design E06 §3, T4): sign a slot (step-up), name a signer for an open slot, ask for a check (10 a minute each),
 * and read the signed document. Each answers 404 to someone who may not read the document (a slot holder who no longer
 * may still sees the request, and is refused `CANNOT_READ`).
 */
@RestController
@Tag(name = "signature")
class SigningController(
    private val signing: SignatureSigning,
    private val checks: SignatureChecks,
    private val views: SignatureViews,
    private val store: SignatureRequestStore,
    private val documents: SignableRegistry,
    private val streams: SignatureDocumentStreams,
    private val limiter: RateLimiter,
    private val idempotency: Idempotency,
    private val transactions: TenantTransactions,
) {
    @PostMapping("/api/v1/signatures/requests/{id}/sign")
    @SignedIn
    @Operation(
        operationId = "signSignatureRequest",
        summary =
            "Sign a slot (its signer; step-up in the approval window; If-Match): 202, the job applies it. 403 NOT_A_SIGNER, " +
                "CANNOT_READ; 409 SIGNING_OFF, NO_CERTIFICATE, CERTIFICATE_NOT_VALID, NOT_OPEN, BUSY, ALREADY_SIGNED, " +
                "ALREADY_SIGNER, HEAD_CHANGED; 412",
    )
    fun sign(
        @PathVariable id: UUID,
        @RequestBody body: SignSlotRequest,
        @RequestHeader("Idempotency-Key") key: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<SignatureRequestView> {
        val version = ifMatchVersion(ifMatch)
        val head = body.expectedHeadSha256.trim().lowercase()
        if (!SHA256.matches(head)) {
            throw SignatureRejectedException(listOf(FieldProblem("expectedHeadSha256", "FORMAT", "A SHA-256 in hex.")))
        }
        val view =
            transactions.inTenant(TenantContext.current()) {
                idempotency.once("signature.sign", key, fingerprint("$id:${body.slotId}:$head:$version")) {
                    signing.sign(id, body.slotId, head, version).toString()
                }
                views.view(id)
            }
        return accepted(view)
    }

    @PostMapping("/api/v1/signatures/requests/{id}/slots/{slotId}/signer")
    @SignedIn
    @Operation(
        operationId = "nameSignatureSigner",
        summary =
            "Name a signer for an open slot (the subject's managers): someone of the committee who reads the whole document; " +
                "409 NOT_OPEN, SLOT_TAKEN, ALREADY_SIGNER; 422 userId NOT_ELIGIBLE",
    )
    fun name(
        @PathVariable id: UUID,
        @PathVariable slotId: UUID,
        @RequestBody body: NameSignerRequest,
        @RequestHeader("Idempotency-Key") key: String,
    ): ResponseEntity<SignatureRequestView> {
        val view =
            transactions.inTenant(TenantContext.current()) {
                idempotency.once("signature.slot.name", key, fingerprint("$id:$slotId:${body.userId}")) {
                    signing.name(id, slotId, body.userId).toString()
                }
                views.view(id)
            }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(view.version))
            .body(view)
    }

    @PostMapping("/api/v1/signatures/requests/{id}/check")
    @SignedIn
    @Operation(
        operationId = "checkSignatureRequest",
        summary = "Check the document's signatures again (its readers; 10 a minute): 202, the result arrives as lastCheck; 429",
    )
    fun check(
        @PathVariable id: UUID,
    ): ResponseEntity<SignatureRequestView> {
        limiter.consume(RateLimit.SIGNATURE_CHECK_PER_USER, "${TenantContext.current()}:${actorOrNull()}")
        val view =
            transactions.inTenant(TenantContext.current()) {
                checks.ask(id)
                views.view(id)
            }
        return accepted(view)
    }

    @GetMapping("/api/v1/signatures/requests/{id}/document")
    @SignedIn
    @Operation(
        operationId = "getSignatureDocument",
        summary = "The newest signed revision of the document (PDF, supports Range and HEAD), for its readers",
    )
    fun document(
        @PathVariable id: UUID,
        request: HttpServletRequest,
        response: HttpServletResponse,
    ) {
        val row =
            transactions.readInTenant(TenantContext.current()) {
                store.find(id)?.takeIf { documents.of(it.subject.kind).access(it.subject).read }
            } ?: throw SignatureNotFoundException()
        streams.head(row, request, response)
    }

    private fun accepted(view: SignatureRequestView): ResponseEntity<SignatureRequestView> =
        ResponseEntity
            .status(HttpStatus.ACCEPTED)
            .cacheControl(CacheControl.noStore())
            .eTag(etagOf(view.version))
            .body(view)

    private fun fingerprint(request: String): String = "${actorOrNull()}\n$request"

    private companion object {
        val SHA256 = Regex("^[0-9a-f]{64}$")
    }
}
