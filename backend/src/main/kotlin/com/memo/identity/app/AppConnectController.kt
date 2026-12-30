package com.memo.identity.app

import com.memo.common.authz.AuthenticationFlow
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import com.memo.identity.StepUp
import com.memo.identity.session.SessionPrincipal
import com.memo.tenancy.TenantRegistry
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.util.UriComponentsBuilder

@Schema(name = "AppServer", description = "What an app needs to know before anyone signs in (ADR-0089).")
data class AppServerResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Always memo: the address is one of ours")
    val product: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val organisation: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val clientId: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val redirectUri: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "The page to open in the system browser")
    val authorizationPath: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val tokenPath: String,
    @field:Schema(description = "Apps older than this ask for an update; absent: any version")
    val minimumAppVersion: String? = null,
)

@Schema(
    name = "AllowAppConnectionRequest",
    description = "What the app sent to the connect page, unchanged (RFC 6749, RFC 7636, RFC 9449).",
)
data class AllowAppConnectionRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val clientId: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val redirectUri: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "PKCE, S256")
    val codeChallenge: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val state: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Thumbprint of the device's key (dpop_jkt)")
    val keyThumbprint: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 60, description = "The device's name as the person will see it")
    val deviceName: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val platform: AppPlatform,
)

@Schema(name = "AppConnectionAllowed")
data class AppConnectionAllowedResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Where the browser goes next: back to the app, with the code")
    val redirectTo: String,
)

/** The start of connecting a phone (ADR-0089): what the app asks first, and what the web's connect page sends. */
@RestController
@RequestMapping("/api/v1/app")
@Tag(name = "app")
class AppConnectController(
    private val properties: AppProperties,
    private val connections: AppConnections,
    private val registry: TenantRegistry,
    private val transactions: TenantTransactions,
    private val stepUp: StepUp,
) {
    @GetMapping("/server")
    @AuthenticationFlow
    @Operation(operationId = "getAppServer", summary = "What an app needs to connect to this organisation")
    fun server(): ResponseEntity<AppServerResponse> {
        val organisation = transactions.readInTenant(TenantContext.current()) { registry.current()?.name.orEmpty() }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            AppServerResponse(
                product = "memo",
                organisation = organisation,
                clientId = AppProperties.CLIENT_ID,
                redirectUri = properties.redirectUri,
                authorizationPath = AppProperties.AUTHORIZATION_PATH,
                tokenPath = AppProperties.TOKEN_PATH,
                minimumAppVersion = properties.minimumVersion.ifBlank { null },
            ),
        )
    }

    @PostMapping("/connections")
    @SignedIn
    @Operation(
        operationId = "allowAppConnection",
        summary = "Allow a phone or tablet to connect to my account",
        description = "From the web's connect page only, with a recent step-up. The code in the answer works once, for 60 seconds.",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "Allowed",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = AppConnectionAllowedResponse::class))],
            ),
            ApiResponse(
                responseCode = "400",
                description = "Not a request one of our apps makes",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun allow(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @RequestBody body: AllowAppConnectionRequest,
    ): ResponseEntity<Any> {
        stepUp.require()
        val problems = problems(body)
        if (problems.isNotEmpty()) return ResponseEntity.badRequest().body(ProblemTypes.validation(problems))
        val request = AppConnectionRequest(body.codeChallenge, body.keyThumbprint, body.deviceName.trim(), body.platform)
        val code = transactions.inTenant(TenantContext.current()) { connections.allow(principal, request) }
        val redirect =
            UriComponentsBuilder
                .fromUriString(properties.redirectUri)
                .queryParam("code", code)
                .queryParam("state", body.state)
                .build()
                .toUriString()
        return ResponseEntity.status(HttpStatus.OK).cacheControl(CacheControl.noStore()).body(AppConnectionAllowedResponse(redirect))
    }

    private fun problems(body: AllowAppConnectionRequest): List<FieldProblem> {
        val name = body.deviceName.trim()
        return listOfNotNull(
            invalid("clientId").takeIf { body.clientId != AppProperties.CLIENT_ID },
            invalid("redirectUri").takeIf { body.redirectUri != properties.redirectUri },
            invalid("codeChallenge").takeIf { !SHA_256.matches(body.codeChallenge) },
            invalid("keyThumbprint").takeIf { !SHA_256.matches(body.keyThumbprint) },
            invalid("state").takeIf { !STATE.matches(body.state) },
            invalid("deviceName").takeIf { name.length !in 1..MAX_NAME || name.any { it.isISOControl() } },
        )
    }

    private fun invalid(field: String) = FieldProblem(field, "INVALID", "The app sent something this server does not accept.")

    private companion object {
        /** A SHA-256 in base64url without padding. */
        val SHA_256 = Regex("[A-Za-z0-9_-]{43}")
        val STATE = Regex("[A-Za-z0-9_-]{16,128}")
        const val MAX_NAME = 60
    }
}
