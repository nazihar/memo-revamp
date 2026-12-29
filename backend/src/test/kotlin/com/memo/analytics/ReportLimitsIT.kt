package com.memo.analytics

import com.memo.analytics.api.ReportLimits
import com.memo.common.tenant.TenantContext
import com.memo.identity.MfaSeeding
import com.memo.testsupport.Audit
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.sendJson
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus

/**
 * The limits of Committee reports (feature updates round 2, item 36): the ones in force and the overdue actions past them
 * come with the report; whoever manages committees changes them, audited, never twice from the same version; an officer
 * may not; another organisation keeps its own.
 */
class ReportLimitsIT : AnalyticsFixture() {
    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var limits: ReportLimits

    private fun put(
        session: Cookie,
        body: String,
        version: Long,
    ) = mvc.sendJson(HttpMethod.PUT, tenant, URI, session, body, mapOf("If-Match" to "\"$version\""))

    private fun body(
        attendance: Int = 75,
        papers: Int = 75,
        days: Int = 90,
    ) = """{"attendancePercent":$attendance,"papersPercent":$papers,"overdueDays":$days}"""

    @Test
    fun `the report carries the limits, and counts the overdue actions past the organisation's own`() {
        val meeting = meetingWith(listOf("Term loan, Karnaphuli Steel"), listOf(chair, vice, director))
        held(meeting)
        overdueAction(meeting.meeting, null, director, daysAgo = 40)
        overdueAction(meeting.meeting, null, director, daysAgo = 95)
        val before = analytics(secretary).json()
        assertThat(before["limits"].let { listOf(it["attendancePercent"], it["papersPercent"], it["overdueDays"]).map { n -> n.asInt() } })
            .containsExactly(75, 75, 90)
        assertThat(overLimit(before)).isEqualTo(1)

        val admin = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        assertThat(put(admin, body(days = 40), 0)).hasStatusOk()
        assertThat(overLimit(analytics(secretary).json())).isEqualTo(1)
        assertThat(put(admin, body(days = 39), 1)).hasStatusOk()
        val after = analytics(secretary).json()
        assertThat(after["limits"]["overdueDays"].asInt()).isEqualTo(39)
        assertThat(overLimit(after)).isEqualTo(2)
        // A member reads the same limits as an officer.
        assertThat(analytics(director).json()["limits"]).isEqualTo(after["limits"])
    }

    @Test
    fun `values out of range and an old version are refused, only real changes are audited, and officers may not change them`() {
        val admin = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val refused = put(admin, body(attendance = 101, days = 0), 0)
        assertThat(refused).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(refused.response.contentAsString).contains("attendancePercent", "overdueDays").doesNotContain("papersPercent")

        assertThat(put(admin, body(attendance = 80), 0)).hasStatusOk()
        assertThat(put(admin, body(attendance = 60), 0).response.status)
            .isIn(HttpStatus.CONFLICT.value(), HttpStatus.PRECONDITION_FAILED.value())
        val changed = Audit.entries(tenant.id).filter { it.action.startsWith("tenant.setting.") }.map { it.objectId }
        assertThat(changed).contains("reports.attendance.percent").doesNotContain("reports.papers.percent", "reports.overdue.days")

        assertThat(put(secretary.session, body(), 1)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(read(URI, secretary.session)).hasStatus(HttpStatus.FORBIDDEN)

        val other = registry.aTestTenant(transactions, settings, "limitsother", mfaRequired = false)
        val theirs = TenantContext.call(other.id) { transactions.readInTenant(other.id) { limits.current() } }
        assertThat(theirs.attendancePercent).isEqualTo(75)
    }

    private fun overLimit(report: tools.jackson.databind.JsonNode) =
        report["committees"].items().single { it["forumId"].asString() == brc.toString() }["actions"]["overdueOverLimit"].asInt()

    private companion object {
        const val URI = "/api/v1/admin/report-limits"
    }
}
