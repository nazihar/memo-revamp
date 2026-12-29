package com.memo.analytics.api

import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.web.FieldProblem
import com.memo.tenancy.TenantSettings
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Service

@Schema(name = "ReportLimits", description = "When Committee reports marks a figure as needing attention.")
data class ReportLimitsBody(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Attendance below this percentage")
    val attendancePercent: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Meetings with papers on time below this percentage")
    val papersPercent: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "An action overdue for more than this many days")
    val overdueDays: Int,
)

@Schema(name = "ReportLimitsView")
data class ReportLimitsView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED)
    val limits: ReportLimitsBody,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED, description = "Send back as If-Match")
    val version: Long,
)

/**
 * The organisation's limits for Committee reports (feature updates round 2, item 36), kept as tenant settings, so each
 * change is audited as one. Every method runs inside a tenant transaction.
 */
@Service
class ReportLimits(
    private val settings: TenantSettings,
) {
    fun current() = ReportLimitsBody(value(Limit.ATTENDANCE), value(Limit.PAPERS), value(Limit.OVERDUE))

    fun view() = ReportLimitsView(current(), Limit.entries.mapNotNull { settings.get(it.key) }.sumOf { it.version + 1 })

    /** What is wrong with [body], by field. */
    fun problems(body: ReportLimitsBody): List<FieldProblem> =
        Limit.entries.filter { it.of(body) !in it.range }.map {
            FieldProblem(it.field, "OUT_OF_RANGE", "Enter a number from ${it.range.first} to ${it.range.last}.")
        }

    /** Writes the values that differ from the ones in force; 409 when they changed since [expected] was read. */
    fun update(
        body: ReportLimitsBody,
        expected: Long,
    ): ReportLimitsView {
        if (view().version != expected) throw ConcurrentModificationException("report limits", expected)
        Limit.entries.forEach { if (it.of(body) != value(it)) settings.put(it.key, it.of(body).toString()) }
        return view()
    }

    private fun value(limit: Limit): Int =
        settings
            .get(limit.key)
            ?.value
            ?.toIntOrNull()
            ?.takeIf { it in limit.range } ?: limit.default

    private enum class Limit(
        val field: String,
        val key: String,
        val default: Int,
        val range: IntRange,
        val of: (ReportLimitsBody) -> Int,
    ) {
        ATTENDANCE("attendancePercent", "reports.attendance.percent", DEFAULT_PERCENT, 1..MAX_PERCENT, ReportLimitsBody::attendancePercent),
        PAPERS("papersPercent", "reports.papers.percent", DEFAULT_PERCENT, 1..MAX_PERCENT, ReportLimitsBody::papersPercent),
        OVERDUE("overdueDays", "reports.overdue.days", DEFAULT_DAYS, 1..MAX_DAYS, ReportLimitsBody::overdueDays),
    }

    private companion object {
        const val DEFAULT_PERCENT = 75
        const val MAX_PERCENT = 100
        const val DEFAULT_DAYS = 90
        const val MAX_DAYS = 365
    }
}
