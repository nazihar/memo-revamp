package com.memo.identity.auth

import com.memo.common.authz.PublicEndpoint
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import com.memo.identity.EmailChanges
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.servlet.http.HttpServletRequest
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.CacheControl
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@Schema(name = "EmailChangeToken")
data class EmailChangeToken(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "From the emailed link (its fragment)", maxLength = 100)
    val token: String,
)

@Schema(name = "EmailChange")
data class EmailChangeResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val organisation: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val displayName: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "The new address, masked, for example n***@bank.example")
    val email: String,
)

/**
 * Confirming a new email address (feature update 23). As the other emailed links (design E03 §3): the token travels in
 * the URL fragment and in request bodies only, and both endpoints are anonymous and rate-limited per address. Opening the
 * link changes nothing (mail scanners open links); the person confirms with a button.
 */
@RestController
@PublicEndpoint
@RequestMapping("/api/v1/auth/email-change")
@Tag(name = "auth")
class EmailChangeController(
    private val changes: EmailChanges,
    private val transactions: TenantTransactions,
    private val limiter: RateLimiter,
) {
    @PostMapping("/lookup")
    @Operation(
        operationId = "lookUpEmailChange",
        summary = "Show a new email address that waits for confirmation",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "Waiting",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = EmailChangeResponse::class))],
            ),
            ApiResponse(responseCode = "404", description = "Unknown, used, withdrawn or expired link"),
        ],
    )
    fun lookUp(
        @RequestBody body: EmailChangeToken,
        request: HttpServletRequest,
    ): ResponseEntity<EmailChangeResponse> {
        limiter.consume(RateLimit.INVITATION_PER_IP, request.remoteAddr)
        val details = transactions.readInTenant(TenantContext.current()) { changes.details(body.token.take(MAX_TOKEN)) }
        return if (details == null) {
            ResponseEntity.notFound().build()
        } else {
            ResponseEntity
                .ok()
                .cacheControl(CacheControl.noStore())
                .body(EmailChangeResponse(details.organisation, details.displayName, details.maskedEmail))
        }
    }

    @PostMapping("/confirm")
    @Operation(
        operationId = "confirmEmailChange",
        summary = "Confirm a new email address",
        description = "From now on the new address signs in. The link works once; the old address is told.",
        responses = [
            ApiResponse(responseCode = "204", description = "Confirmed", content = [Content()]),
            ApiResponse(
                responseCode = "400",
                description = "Invalid or expired link (errors[].field token)",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun confirm(
        @RequestBody body: EmailChangeToken,
        request: HttpServletRequest,
    ): ResponseEntity<Any> {
        limiter.consume(RateLimit.INVITATION_PER_IP, request.remoteAddr)
        val account =
            try {
                transactions.inTenant(TenantContext.current()) { changes.confirm(body.token.take(MAX_TOKEN)) }
            } catch (_: DuplicateKeyException) {
                // Another account took the address in the same moment.
                null
            }
        return if (account != null) {
            ResponseEntity.noContent().build()
        } else {
            ResponseEntity
                .badRequest()
                .body(ProblemTypes.validation(listOf(FieldProblem("token", "INVALID", "This link is no longer valid. Ask for a new one."))))
        }
    }

    private companion object {
        const val MAX_TOKEN = 100
    }
}
