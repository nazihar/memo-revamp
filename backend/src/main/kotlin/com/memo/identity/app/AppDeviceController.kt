package com.memo.identity.app

import com.memo.common.authz.SignedIn
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.ProblemTypes
import com.memo.identity.SecurityLimit
import com.memo.identity.SecuritySettings
import com.memo.identity.StepUp
import com.memo.identity.session.SessionPrincipal
import com.memo.notification.PushPlatform
import com.memo.notification.PushTargets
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
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

@Schema(name = "ThisAppDevice", description = "The phone or tablet that asks.")
data class ThisAppDeviceResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val platform: AppPlatform,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Face ID or fingerprint confirms on this device")
    val biometricOn: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "The organisation allows it; otherwise only the code counts")
    val biometricAllowed: Boolean,
    @field:Schema(
        requiredMode = Schema.RequiredMode.REQUIRED,
        description = "Days a memo opened here can be read without a connection; 0: keep none",
    )
    val savedMemoDays: Int,
    @field:Schema(
        requiredMode = Schema.RequiredMode.REQUIRED,
        description = "Notifications can reach this device; otherwise do not ask the person to allow them",
    )
    val pushAvailable: Boolean,
    @field:Schema(
        requiredMode = Schema.RequiredMode.REQUIRED,
        description = "Screenshots of memos are allowed, where the system lets an app decide",
    )
    val screenshotsAllowed: Boolean,
)

@Schema(name = "AppChallenge")
data class AppChallengeResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Works once")
    val challenge: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val expiresAt: Instant,
)

@Schema(name = "AppBiometricKeyRequest", description = "A P-256 public key and its signature over a challenge (design E01 §3).")
data class AppBiometricKeyRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 43, description = "base64url, 32 bytes")
    val x: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 43, description = "base64url, 32 bytes")
    val y: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 43)
    val challenge: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 200, description = "ECDSA with SHA-256, DER, base64url")
    val signature: String,
)

@Schema(name = "AppStepUpRequest")
data class AppStepUpRequest(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 43)
    val challenge: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, maxLength = 200, description = "ECDSA with SHA-256, DER, base64url")
    val signature: String,
)

/** A browser asked for something only a connected phone can do. */
class NotAnAppDeviceException : RuntimeException("only for a connected phone or tablet")

/** What a connected phone does about itself (ADR-0089, ADR-0090): its state, Face ID or fingerprint, signing out. */
@RestController
@SignedIn
@RequestMapping("/api/v1/app")
@Tag(name = "app")
class AppDeviceController(
    private val devices: AppDevices,
    private val endings: AppDeviceEndings,
    private val biometrics: AppBiometrics,
    private val security: SecuritySettings,
    private val push: PushTargets,
    private val transactions: TenantTransactions,
    private val stepUp: StepUp,
    private val limiter: RateLimiter,
) {
    @GetMapping("/device")
    @Operation(operationId = "getThisAppDevice", summary = "This phone or tablet")
    fun device(
        @AuthenticationPrincipal principal: SessionPrincipal,
    ): ResponseEntity<ThisAppDeviceResponse> {
        val id = deviceOf(principal)
        val body =
            transactions.readInTenant(TenantContext.current()) {
                devices.find(id)?.let {
                    ThisAppDeviceResponse(
                        it.id,
                        it.name,
                        it.platform,
                        biometricOn = it.biometricKey != null,
                        biometricAllowed = biometrics.allowed(),
                        savedMemoDays = security.int(SecurityLimit.SAVED_MEMO_DAYS),
                        pushAvailable = push.available(PushPlatform.valueOf(it.platform.name)),
                        screenshotsAllowed = security.phoneScreenshots(),
                    )
                }
            }
        return body?.let { ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(it) } ?: ResponseEntity.notFound().build()
    }

    @DeleteMapping("/device")
    @Operation(
        operationId = "signOutThisAppDevice",
        summary = "Sign this phone or tablet out",
        responses = [ApiResponse(responseCode = "204", description = "Signed out", content = [Content()])],
    )
    fun signOut(
        @AuthenticationPrincipal principal: SessionPrincipal,
    ): ResponseEntity<Void> {
        val id = deviceOf(principal)
        transactions.inTenant(TenantContext.current()) { endings.end(principal.userId, id, AppEnding.SIGNED_OUT) }
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/challenges")
    @Operation(operationId = "createAppChallenge", summary = "A challenge for this device's biometric key to sign")
    fun challenge(
        @AuthenticationPrincipal principal: SessionPrincipal,
    ): ResponseEntity<AppChallengeResponse> {
        val id = deviceOf(principal)
        limiter.consume(RateLimit.APP_CONFIRM_PER_DEVICE, id.toString())
        val made = transactions.inTenant(TenantContext.current()) { biometrics.challenge(id) }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(AppChallengeResponse(made.challenge, made.expiresAt))
    }

    @PutMapping("/device/biometric-key")
    @Operation(
        operationId = "turnOnAppBiometrics",
        summary = "Confirm with Face ID or a fingerprint on this device",
        description = "Needs a recent step-up by code: a face or fingerprint cannot vouch for a new one.",
        responses = [
            ApiResponse(responseCode = "204", description = "On", content = [Content()]),
            ApiResponse(
                responseCode = "400",
                description = "The key did not sign the challenge, or the organisation does not allow it",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun turnOn(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @RequestBody body: AppBiometricKeyRequest,
    ): ResponseEntity<Any> {
        val id = deviceOf(principal)
        stepUp.requireWithoutBiometrics()
        limiter.consume(RateLimit.APP_CONFIRM_PER_DEVICE, id.toString())
        val key = AppBiometrics.key(body.x.take(MAX_FIELD), body.y.take(MAX_FIELD))
        val on =
            key != null &&
                transactions.inTenant(TenantContext.current()) {
                    biometrics.turnOn(id, key, body.challenge.take(MAX_FIELD), body.signature.take(MAX_SIGNATURE))
                }
        return if (on) {
            ResponseEntity.noContent().build()
        } else {
            ResponseEntity.badRequest().body(
                ProblemTypes.of(HttpStatus.BAD_REQUEST, ProblemTypes.VALIDATION, "Face ID or fingerprint could not be turned on."),
            )
        }
    }

    @DeleteMapping("/device/biometric-key")
    @Operation(
        operationId = "turnOffAppBiometrics",
        summary = "Confirm with the code only on this device",
        responses = [ApiResponse(responseCode = "204", description = "Off", content = [Content()])],
    )
    fun turnOff(
        @AuthenticationPrincipal principal: SessionPrincipal,
    ): ResponseEntity<Void> {
        val id = deviceOf(principal)
        transactions.inTenant(TenantContext.current()) { devices.setBiometricKey(id, null) }
        return ResponseEntity.noContent().build()
    }

    @PostMapping("/step-up")
    @Operation(
        operationId = "confirmOnAppDevice",
        summary = "Confirm it is you with Face ID or a fingerprint",
        responses = [
            ApiResponse(responseCode = "204", description = "Confirmed; repeat the refused request", content = [Content()]),
            ApiResponse(
                responseCode = "401",
                description = "Not confirmed: use the code",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun confirm(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @RequestBody body: AppStepUpRequest,
    ): ResponseEntity<Any> {
        val id = deviceOf(principal)
        limiter.consume(RateLimit.APP_CONFIRM_PER_DEVICE, id.toString())
        val confirmed =
            transactions.inTenant(TenantContext.current()) {
                devices.find(id)?.let { biometrics.confirm(it, body.challenge.take(MAX_FIELD), body.signature.take(MAX_SIGNATURE)) }
                    ?: false
            }
        return if (confirmed) {
            ResponseEntity.noContent().build()
        } else {
            ResponseEntity
                .status(HttpStatus.UNAUTHORIZED)
                .body(ProblemTypes.of(HttpStatus.UNAUTHORIZED, ProblemTypes.INVALID_CREDENTIALS, "That did not match. Use the code."))
        }
    }

    @ExceptionHandler
    fun notAnApp(
        @Suppress("unused") e: NotAnAppDeviceException,
    ): ResponseEntity<ProblemDetail> =
        ResponseEntity
            .status(HttpStatus.CONFLICT)
            .body(ProblemTypes.of(HttpStatus.CONFLICT, ProblemTypes.CONFLICT, "Only a connected phone or tablet can do this."))

    private fun deviceOf(principal: SessionPrincipal): UUID = principal.deviceId ?: throw NotAnAppDeviceException()

    private companion object {
        const val MAX_FIELD = 64
        const val MAX_SIGNATURE = 200
    }
}
