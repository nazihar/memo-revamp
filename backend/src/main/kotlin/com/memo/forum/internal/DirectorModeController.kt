package com.memo.forum.internal

import com.memo.common.authz.SignedIn
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.unreadableBody
import com.memo.forum.DirectorMode
import com.memo.forum.DirectorModeChoice
import com.memo.forum.DirectorModes
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

@Schema(name = "DirectorMode")
data class DirectorModeResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "What the person chose; AUTO lets memo choose")
    val choice: DirectorModeChoice,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Whether director mode is on now")
    val on: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Whether the person may choose director mode")
    val available: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "What AUTO gives")
    val byDefault: Boolean,
)

@Schema(name = "DirectorModeRequest")
data class DirectorModeRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val choice: DirectorModeChoice,
)

/**
 * The signed-in user's own director mode (ADR-0082, design E08 §3): no user id in the path, so only the session's own row
 * is read or written. The mode decides how the web shows the app, never what the API allows.
 */
@RestController
@Tag(name = "me")
class DirectorModeController(
    private val modes: DirectorModes,
    private val transactions: TenantTransactions,
    private val limiter: RateLimiter,
) {
    @GetMapping("/api/v1/me/director-mode")
    @SignedIn
    @Operation(operationId = "getMyDirectorMode", summary = "How memo looks for me: my choice and what it gives now")
    fun get(): ResponseEntity<DirectorModeResponse> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            transactions.readInTenant(TenantContext.current()) { modes.resolve().response() },
        )

    @PutMapping("/api/v1/me/director-mode")
    @SignedIn
    @Operation(
        operationId = "setMyDirectorMode",
        summary = "Choose director mode, the full app, or let memo choose",
        description = "The same choice again changes nothing. A change is audited.",
        responses = [
            ApiResponse(responseCode = "200", description = "Chosen"),
            ApiResponse(
                responseCode = "429",
                description = "More than 30 changes in a minute; Retry-After says when",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
            ApiResponse(
                responseCode = "422",
                description = "choice NOT_AVAILABLE: ON without a seat in office on a committee; choice INVALID: not a choice",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun put(
        @RequestBody body: DirectorModeRequest,
    ): ResponseEntity<DirectorModeResponse> {
        // Each real change is an audit row (threat model E08 D-rows): a loop of toggles is refused from the 31st in a minute.
        (ActorContext.current().actor as? Actor.User)?.userId?.let {
            limiter.consume(RateLimit.DIRECTOR_MODE_WRITE_PER_USER, "${TenantContext.current()}:$it")
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            transactions.inTenant(TenantContext.current()) { modes.choose(body.choice).response() },
        )
    }

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadable(ex: HttpMessageNotReadableException): ResponseEntity<ProblemDetail> = unreadableBody(ex)

    private fun DirectorMode.response() = DirectorModeResponse(choice, on, available, byDefault)
}
