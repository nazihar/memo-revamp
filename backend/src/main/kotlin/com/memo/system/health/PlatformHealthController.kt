package com.memo.system.health

import com.memo.common.authz.OperatorOnly
import com.memo.shared.health.HealthStatus
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@Schema(
    name = "PlatformHealth",
    description = "The platform's status per service, for the operator console. Only component names and states.",
)
data class PlatformHealthResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val status: HealthStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val checkedAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val components: List<ComponentHealthResponse>,
)

@Schema(name = "ComponentHealth")
data class ComponentHealthResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val name: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val status: ComponentStatus,
)

/**
 * The Status page of the operator console (ADR-0016 amendment 2026-12-12, ADR-0031): the same snapshot as the public
 * `GET /health`, with every service's state. Operators only, on the console's host; a read, so no audit entry.
 */
@RestController
@OperatorOnly
@RequestMapping("/api/v1/platform/health")
@Tag(name = "platform-health")
class PlatformHealthController(
    private val healthService: HealthService,
) {
    @GetMapping
    @Operation(
        operationId = "getPlatformHealth",
        summary = "Platform status per service",
        description =
            "Operators only. Status per dependency in a fixed order, no versions, hosts or error details. Cached for a " +
                "few seconds (the public status's snapshot).",
        responses = [
            ApiResponse(responseCode = "200", description = "UP or DEGRADED"),
            ApiResponse(
                responseCode = "503",
                description = "DOWN (the database is unreachable)",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = PlatformHealthResponse::class))],
            ),
        ],
    )
    fun health(): ResponseEntity<PlatformHealthResponse> {
        val snapshot = healthService.current()
        val body =
            PlatformHealthResponse(
                status = snapshot.status,
                checkedAt = snapshot.checkedAt,
                components = snapshot.components.map { ComponentHealthResponse(it.name, it.status) },
            )
        return healthAnswer(snapshot.status, body)
    }
}
