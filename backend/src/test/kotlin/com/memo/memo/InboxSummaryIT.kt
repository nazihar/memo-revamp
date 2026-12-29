package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.memo.internal.InboxSummaries
import com.memo.memo.internal.InboxSummary
import com.memo.org.OrgDirectory
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.workflow.calendar.WorkingPeriod
import com.memo.workflow.internal.Calendars
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpHeaders
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDateTime
import java.time.LocalTime

/**
 * Home's counts (redesign E04 T3, design §9.3; test plan `InboxSummaryIT`): the reader's open tasks, overdue and due
 * before the working week ends on the business calendar, and their own memos in review and returned; restricted tasks
 * still count; another tenant's rows under the same user id never do.
 */
class InboxSummaryIT : MemoIntegrationTest() {
    @Autowired lateinit var summaries: InboxSummaries

    @Autowired lateinit var calendars: Calendars

    @Autowired lateinit var org: OrgDirectory

    @Autowired lateinit var tenantDsl: TenantDsl

    private fun submitted(
        initiator: Person,
        approver: Person,
        rank: Int = 0,
    ): String {
        val id = aDraft(initiator, rank)
        uploadDocument(id, initiator.session)
        route(id, initiator, approver)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    private fun task(
        memo: String,
        holder: Person,
    ) = get(memo, holder.session).json()["myTask"]["id"].asString()

    @Test
    fun `the summary counts my tasks, overdue and due this week on the calendar, and my memos in review and returned`() {
        val reader = person(clearance = 1)
        val alice = person(clearance = 1)
        val bob = person()
        val zone = asUser(admin) { org.zone() }

        fun at(text: String): Instant = LocalDateTime.parse(text).atZone(zone).toInstant()

        // Eight tasks for the reader, one on a memo above the clearance it will have. 2026-12-01 is a Tuesday.
        val memos = (0 until 8).map { submitted(alice, reader, rank = if (it == 7) 1 else 0) }
        val dues = listOf("2026-11-30T10:00", "2026-12-01T09:00", "2026-12-03T16:00", "2026-12-04T10:00", "2026-12-09T12:00")
        memos.zip(dues).forEach { (memo, due) ->
            val id = task(memo, reader)
            asUser(admin) { tenantDsl.current().execute("update workflow_task set due_at = '${at(due)}' where id = '$id'") }
        }
        // The reader's own memos: three in review, one returned, a draft.
        repeat(3) { submitted(reader, bob) }
        val back = submitted(reader, bob)
        assertThat(post("/api/v1/tasks/${task(back, bob)}/return", bob.session, """{"remark":"Add the annex"}""")).hasStatusOk()
        aDraft(reader)
        clear(reader.id, 0)
        inOtherTenant(reader)

        fun summary(now: String) = asUser(reader.account) { summaries.of(at(now)) }

        // Tuesday on Sunday to Thursday (the default): the week ends when Thursday does.
        assertThat(summary("2026-12-01T10:00")).isEqualTo(InboxSummary(8, 2, 3, 3, 1, at("2026-12-04T00:00")))
        // Thursday evening: still this week; Friday afternoon is the weekend, so the coming week counts.
        assertThat(summary("2026-12-03T20:00")).isEqualTo(InboxSummary(8, 3, 3, 3, 1, at("2026-12-04T00:00")))
        assertThat(summary("2026-12-04T15:00")).isEqualTo(InboxSummary(8, 4, 5, 3, 1, at("2026-12-11T00:00")))

        // Monday to Friday: Friday's task is due this week on Tuesday.
        val nineToFive = listOf(WorkingPeriod(LocalTime.of(9, 0), LocalTime.of(17, 0)))
        asUser(admin) { calendars.replaceWeek(0, DayOfWeek.entries.take(5).associateWith { nineToFive }) }
        assertThat(summary("2026-12-01T10:00")).isEqualTo(InboxSummary(8, 2, 4, 3, 1, at("2026-12-05T00:00")))

        val answer = read("/api/v1/inbox/summary", reader.session)
        assertThat(answer).hasStatusOk()
        assertThat(answer.response.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store")
        val body = answer.json()
        assertThat(body["tasks"].asInt()).isEqualTo(8)
        assertThat(body["overdue"].asInt()).isLessThanOrEqualTo(body["dueThisWeek"].asInt())
        assertThat(body["inReview"].asInt()).isEqualTo(3)
        assertThat(body["returned"].asInt()).isEqualTo(1)
        assertThat(Instant.parse(body["weekEndsAt"].asString())).isAfter(Instant.now())

        val nobody = read("/api/v1/inbox/summary", person().session).json()
        assertThat(listOf("tasks", "overdue", "dueThisWeek", "inReview", "returned").map { nobody[it].asInt() }).containsOnly(0)
    }

    /**
     * A second tenant where a task and a memo are moved onto [person]'s id (one overdue task, one returned memo, one in
     * review): none of them may count in this tenant.
     */
    private fun inOtherTenant(person: Person) {
        val (home, homeAdmin) = tenant to admin
        tenant = registry.aTestTenant(transactions, settings, "other", mfaRequired = false)
        admin = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        try {
            val initiator = person()
            val approver = person()
            val pending = submitted(initiator, approver)
            val returned = submitted(initiator, approver)
            val pendingTask = task(pending, approver)
            val returnTask = task(returned, approver)
            assertThat(post("/api/v1/tasks/$returnTask/return", approver.session, """{"remark":"Elsewhere"}""")).hasStatusOk()
            asUser(admin) {
                val dsl = tenantDsl.current()
                dsl.execute(
                    "update workflow_task set assignee_id = '${person.id}', due_at = now() - interval '1 day' where id = '$pendingTask'",
                )
                dsl.execute("update memo set initiator_id = '${person.id}'")
            }
        } finally {
            tenant = home
            admin = homeAdmin
        }
    }
}
