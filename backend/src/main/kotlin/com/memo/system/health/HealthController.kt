package com.memo.system.health

import com.memo.common.authz.PublicEndpoint
import com.memo.shared.health.HealthStatus
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@Schema(
    name = "Health",
    description =
        "Public platform status: the overall state and when it was checked, nothing else. The state of each service is " +
            "on the operator console only (`PlatformHealth`, ADR-0016 amendment 2026-12-12).",
)
data class HealthResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val status: HealthStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val checkedAt: Instant,
)

/** UP and DEGRADED answer 200, DOWN 503, never stored by caches (both health endpoints). */
internal fun <T : Any> healthAnswer(
    status: HealthStatus,
    body: T,
): ResponseEntity<T> {
    val code = if (status == HealthStatus.DOWN) HttpStatus.SERVICE_UNAVAILABLE else HttpStatus.OK
    return ResponseEntity.status(code).cacheControl(CacheControl.noStore()).body(body)
}

@RestController
@PublicEndpoint
@RequestMapping("/api/v1/health")
@Tag(name = "system")
class HealthController(
    private val healthService: HealthService,
) {
    @GetMapping
    @Operation(
        operationId = "getHealth",
        summary = "Platform status",
        description =
            "Anonymous, on any host. The overall state only (UP, DEGRADED or DOWN) and when it was checked; which " +
                "services exist and how each is doing is on the operator console. Cached for a few seconds.",
        responses = [
            ApiResponse(responseCode = "200", description = "UP or DEGRADED"),
            ApiResponse(
                responseCode = "503",
                description = "DOWN (the database is unreachable)",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = HealthResponse::class))],
            ),
        ],
    )
    fun health(): ResponseEntity<HealthResponse> {
        val snapshot = healthService.current()
        return healthAnswer(snapshot.status, HealthResponse(snapshot.status, snapshot.checkedAt))
    }
}
