package com.memo.identity.app

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.ProblemTypes
import com.memo.identity.session.SessionPrincipal
import com.memo.notification.PushPlatform
import com.memo.notification.PushTargets
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@Schema(name = "AppPushAddressRequest")
data class AppPushAddressRequest(
    @field:Schema(
        requiredMode = Schema.RequiredMode.REQUIRED,
        maxLength = 512,
        description = "Android: the Firebase installation id. iOS: the APNs device token, hexadecimal",
    )
    val address: String,
)

/** Where this phone gets its push messages (ADR-0093, design E04 §1). The device is the one that proved its token. */
@RestController
@SignedIn
@RequestMapping("/api/v1/app/device/push")
@Tag(name = "app")
class AppPushController(
    private val devices: AppDevices,
    private val push: PushTargets,
    private val transactions: TenantTransactions,
) {
    @PutMapping
    @Operation(
        operationId = "registerAppPush",
        summary = "Send this device's notifications here",
        responses = [
            ApiResponse(responseCode = "204", description = "Registered", content = [Content()]),
            ApiResponse(
                responseCode = "400",
                description = "Not an address",
                content = [Content(mediaType = "application/problem+json", schema = Schema(implementation = ProblemDetail::class))],
            ),
        ],
    )
    fun register(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @RequestBody body: AppPushAddressRequest,
    ): ResponseEntity<Any> {
        val id = principal.deviceId ?: throw NotAnAppDeviceException()
        if (!PushTargets.validAddress(body.address)) {
            val problem = FieldProblem("address", "INVALID", "This is not a push address.")
            return ResponseEntity.badRequest().body(ProblemTypes.validation(listOf(problem)))
        }
        transactions.inTenant(TenantContext.current()) {
            // Locked, so a removal at the same moment comes before or after, and never leaves an address behind.
            devices.find(id, lock = true)?.let { push.register(it.id, it.userId, PushPlatform.valueOf(it.platform.name), body.address) }
        }
        return ResponseEntity.noContent().build()
    }

    @DeleteMapping
    @Operation(
        operationId = "forgetAppPush",
        summary = "Send this device no notifications",
        responses = [ApiResponse(responseCode = "204", description = "Forgotten", content = [Content()])],
    )
    fun forget(
        @AuthenticationPrincipal principal: SessionPrincipal,
    ): ResponseEntity<Void> {
        val id = principal.deviceId ?: throw NotAnAppDeviceException()
        transactions.inTenant(TenantContext.current()) { push.forget(id) }
        return ResponseEntity.noContent().build()
    }

    @ExceptionHandler
    fun notAnApp(
        @Suppress("unused") e: NotAnAppDeviceException,
    ): ResponseEntity<ProblemDetail> =
        ResponseEntity
            .status(HttpStatus.CONFLICT)
            .body(ProblemTypes.of(HttpStatus.CONFLICT, ProblemTypes.CONFLICT, "Only a connected phone or tablet can do this."))
}
