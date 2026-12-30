package com.memo.identity.app

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.StepUp
import com.memo.identity.UserAccounts
import com.memo.identity.UserId
import com.memo.identity.mfa.QrSvg
import com.memo.identity.session.SessionPrincipal
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

@Schema(name = "AppDevice", description = "A phone or tablet connected to an account.")
data class AppDeviceResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val platform: AppPlatform,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val connectedAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val lastUsedAt: Instant,
)

@Schema(name = "AppConnectCode", description = "The code to scan with the app: the organisation's address, and nothing secret.")
data class AppConnectCodeResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val address: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "QR code of the address as SVG markup")
    val qrSvg: String,
)

private fun AppDevice.toResponse() = AppDeviceResponse(id, name, platform, connectedAt, lastUsedAt)

/** "Your phones and tablets" on My security. Removing only takes access away, so it needs no step-up. */
@RestController
@SignedIn
@RequestMapping("/api/v1/me/app-devices")
@Tag(name = "me")
class MyAppDevicesController(
    private val devices: AppDevices,
    private val endings: AppDeviceEndings,
    private val transactions: TenantTransactions,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
) {
    @GetMapping("/connect-code")
    @Operation(operationId = "getAppConnectCode", summary = "The code to scan when connecting a phone or tablet")
    fun connectCode(): AppConnectCodeResponse {
        val tenant = transactions.readInTenant(TenantContext.current()) { checkNotNull(registry.current()) }
        val address = tenancy.publicUrl(tenant.slug)
        return AppConnectCodeResponse(address, QrSvg.of(address))
    }

    @GetMapping
    @Operation(operationId = "listMyAppDevices", summary = "My connected phones and tablets")
    fun list(
        @AuthenticationPrincipal principal: SessionPrincipal,
    ): ResponseEntity<List<AppDeviceResponse>> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            transactions.readInTenant(TenantContext.current()) { devices.of(principal.userId).map { it.toResponse() } },
        )

    @DeleteMapping("/{id}")
    @Operation(
        operationId = "removeMyAppDevice",
        summary = "Remove one of my phones or tablets",
        responses = [
            ApiResponse(responseCode = "204", description = "Removed", content = [Content()]),
            ApiResponse(responseCode = "404", description = "No such device"),
        ],
    )
    fun remove(
        @AuthenticationPrincipal principal: SessionPrincipal,
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        val removed = transactions.inTenant(TenantContext.current()) { endings.end(principal.userId, id, AppEnding.REMOVED) }
        return if (removed) ResponseEntity.noContent().build() else ResponseEntity.notFound().build()
    }
}

/** A person's connected phones and tablets for an administrator, who removes a lost one for them. */
@RestController
@RequiresPermission(Permission.IDENTITY_USERS_MANAGE)
@RequestMapping("/api/v1/admin/users/{id}/app-devices")
@Tag(name = "admin-users")
class UserAppDevicesController(
    private val devices: AppDevices,
    private val endings: AppDeviceEndings,
    private val accounts: UserAccounts,
    private val transactions: TenantTransactions,
    private val stepUp: StepUp,
) {
    @GetMapping
    @Operation(operationId = "listUserAppDevices", summary = "A person's connected phones and tablets")
    fun list(
        @PathVariable id: UUID,
    ): ResponseEntity<List<AppDeviceResponse>> =
        transactions.readInTenant(TenantContext.current()) {
            if (accounts.find(UserId(id)) == null) {
                ResponseEntity.notFound().build()
            } else {
                ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(devices.of(id).map { it.toResponse() })
            }
        }

    @DeleteMapping("/{deviceId}")
    @Operation(
        operationId = "removeUserAppDevice",
        summary = "Remove a person's phone or tablet",
        responses = [
            ApiResponse(responseCode = "204", description = "Removed", content = [Content()]),
            ApiResponse(responseCode = "404", description = "No such device"),
        ],
    )
    fun remove(
        @PathVariable id: UUID,
        @PathVariable deviceId: UUID,
    ): ResponseEntity<Void> {
        stepUp.require()
        val removed = transactions.inTenant(TenantContext.current()) { endings.end(id, deviceId, AppEnding.REMOVED_BY_ADMIN) }
        return if (removed) ResponseEntity.noContent().build() else ResponseEntity.notFound().build()
    }
}
