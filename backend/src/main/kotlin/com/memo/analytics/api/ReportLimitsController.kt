package com.memo.analytics.api

import com.memo.common.authz.Permission
import com.memo.common.authz.RequiresPermission
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.ProblemTypes
import com.memo.common.web.etagOf
import com.memo.common.web.ifMatchVersion
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * The limits past which Committee reports marks a figure (feature updates round 2, item 36). Whoever manages committees
 * changes them, on the page itself: `forums.manage` opens every committee's report, so they see what they change.
 */
@RestController
@RequiresPermission(Permission.FORUMS_MANAGE)
@RequestMapping("/api/v1/admin/report-limits")
@Tag(name = "analytics")
class ReportLimitsController(
    private val transactions: TenantTransactions,
    private val limits: ReportLimits,
) {
    @GetMapping
    @Operation(operationId = "getReportLimits", summary = "When Committee reports marks a figure as needing attention")
    fun get(): ResponseEntity<ReportLimitsView> {
        val view = transactions.readInTenant(TenantContext.current()) { limits.view() }
        return ResponseEntity
            .ok()
            .eTag(etagOf(view.version))
            .cacheControl(CacheControl.noStore())
            .body(view)
    }

    @PutMapping
    @Operation(
        operationId = "updateReportLimits",
        summary = "Change the limits of Committee reports (If-Match)",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "OK",
                content = [Content(mediaType = "application/json", schema = Schema(implementation = ReportLimitsView::class))],
            ),
            ApiResponse(responseCode = "400", description = "A value is outside its range"),
            ApiResponse(responseCode = "409", description = "Changed meanwhile"),
        ],
    )
    fun update(
        @RequestBody body: ReportLimitsBody,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Any> {
        val expected = ifMatchVersion(ifMatch)
        val problems = limits.problems(body)
        if (problems.isNotEmpty()) return ResponseEntity.badRequest().body(ProblemTypes.validation(problems))
        val saved = transactions.inTenant(TenantContext.current()) { limits.update(body, expected) }
        return ResponseEntity.ok().eTag(etagOf(saved.version)).body(saved)
    }
}
