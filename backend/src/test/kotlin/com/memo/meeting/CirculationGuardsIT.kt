package com.memo.meeting

import com.memo.common.web.RefusedException
import com.memo.meeting.internal.ConsentRequests
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingSweepStore
import com.memo.testsupport.Person
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * The meeting-only features a circulation does not have (Phase 5 E05, T6; design §2), one test per guard: invitations and
 * the calendar file, replies, the sweep's meeting reminders, the attendance register, the live quorum and the forecast,
 * "Now: item n", asking to discuss an item, minutes, and attendance analytics. Each refuses with 409 `CIRCULATION`, or
 * leaves the circulation out. And its page, a meeting's (the leak suite's MEETING surface), carries no item content.
 */
class CirculationGuardsIT : CirculationFixture() {
    @Autowired lateinit var sweepStore: MeetingSweepStore

    @Autowired lateinit var consentRequests: ConsentRequests

    /** A circulation sent out with one memo on it. */
    private fun sent(subject: String = CREDIT): Pair<MeetingRow, Placed> {
        val (draft, placed) = circulation(subject)
        assertThat(circulate(draft)).hasStatusOk()
        return row(draft.id) to placed.single()
    }

    @Test
    fun `no invitation, invitation email or calendar file goes out`() {
        val (c, _) = sent()
        assertThat(rowsOf("meeting_invitation", c.id)).isZero()
        assertThat(listOf(chair, director, colleague).sumOf { notified(it, "MEETING_INVITATION") }).isZero()
        assertThat(read("/api/v1/meetings/${c.id}/calendar.ics", director.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `nobody replies to it, and no reply is recorded for anyone`() {
        val (c, _) = sent()
        assertThat(read("/api/v1/meetings/${c.id}/rsvp/mine", director.session).reason()).isEqualTo(CIRCULATION)
        assertThat(send(HttpMethod.PUT, "/api/v1/meetings/${c.id}/rsvp/mine", director, """{"answer":"IN_PERSON"}""").reason())
            .isEqualTo(CIRCULATION)
        assertThat(read("/api/v1/meetings/${c.id}/rsvps", secretary.session).reason()).isEqualTo(CIRCULATION)
        val onBehalf =
            send(HttpMethod.PUT, "/api/v1/meetings/${c.id}/rsvps/${director.id}", secretary, """{"answer":"APOLOGIES","how":"EMAIL"}""")
        assertThat(onBehalf.reason()).isEqualTo(CIRCULATION)
    }

    @Test
    fun `the sweep reminds nobody of it, neither that its agenda is due, that it is coming nor that it was not held`() {
        val (draft, _) = circulation(CREDIT)
        val (c, _) = sent(LIQUIDITY)
        val now = Instant.now()
        val later = now.plus(Duration.ofDays(LATER_DAYS))
        val swept =
            transactions.readInTenant(tenant.id) {
                sweepStore.agendaDue(now, later, LIMIT) + sweepStore.upcoming(now.minus(Duration.ofDays(1)), later, LIMIT) +
                    sweepStore.notHeld(later, LIMIT)
            }
        assertThat(swept.map { it.id }).doesNotContain(draft.id, c.id)
    }

    @Test
    fun `it has no attendance register`() {
        val (c, _) = sent()
        assertThat(read("/api/v1/meetings/${c.id}/attendance", secretary.session).reason()).isEqualTo(CIRCULATION)
        val arrivals =
            send(HttpMethod.POST, "/api/v1/meetings/${c.id}/attendance/arrivals", secretary, """{"userIds":["${director.id}"]}""")
        assertThat(arrivals.reason()).isEqualTo(CIRCULATION)
    }

    @Test
    fun `it has no live quorum and no forecast`() {
        val (c, _) = sent()
        assertThat(read("/api/v1/meetings/${c.id}/quorum", secretary.session).reason()).isEqualTo(CIRCULATION)
        assertThat(read("/api/v1/meetings/${c.id}/quorum/changes", secretary.session).reason()).isEqualTo(CIRCULATION)
        assertThat(read("/api/v1/meetings/${c.id}/quorum/forecast", secretary.session).reason()).isEqualTo(CIRCULATION)
    }

    @Test
    fun `no item of it is the one now under way`() {
        val (c, p) = sent()
        assertThat(send(HttpMethod.POST, "/api/v1/meetings/${c.id}/progress", secretary, """{"itemId":"${p.item}"}""").reason())
            .isEqualTo(CIRCULATION)
    }

    @Test
    fun `no member asks to discuss one of its items`() {
        val (c, p) = sent()
        val refused = runCatching { asUser(director.account) { consentRequests.ask(c.id, p.item) } }.exceptionOrNull()
        assertThat((refused as? RefusedException)?.reason).isEqualTo(CIRCULATION)
    }

    @Test
    fun `ended, it gets no minutes`() {
        val (c, p) = sent()
        planted(c, p)
        ended(c)
        assertThat(rowsOf("minutes", c.id)).isZero()
        assertThat(read("/api/v1/meetings/${c.id}/minutes", secretary.session).response.status).isIn(404, 409)
    }

    @Test
    fun `attendance analytics leave it out`() {
        val (c, p) = sent()
        planted(c, p)
        ended(c)
        val from = Instant.now().minus(Duration.ofDays(LATER_DAYS))
        val held = transactions.readInTenant(tenant.id) { meetingStore.held(setOf(brc), from, from.plus(Duration.ofDays(2 * LATER_DAYS))) }
        assertThat(held.map { it.id }).doesNotContain(c.id)
    }

    @Test
    fun `its page is a meeting's, with no item content for anyone who reads it`() {
        val (c, _) = sent(CANARY)
        listOf(secretary, chair, director, reader).forEach { person ->
            listOf("/api/v1/meetings/${c.id}", "/api/v1/forums/$brc/meetings").forEach { uri ->
                val page = read(uri, person.session)
                assertThat(page.response.status).describedAs("$uri as a reader of it").isIn(200, 404)
                assertThat(page.response.contentAsString).describedAs(uri).doesNotContain(CANARY)
            }
        }
        val page = read("/api/v1/meetings/${c.id}", director.session).json()
        assertThat(listOf(page["kind"].asString(), page["form"].asString(), page["label"].asString()))
            .containsExactly("CIRCULATION", "CIRCULAR_RESOLUTION", "BRC C1/${c.date.year}")
    }

    private fun send(
        method: HttpMethod,
        uri: String,
        by: Person,
        body: String,
    ): MvcTestResult =
        mvc.sendJson(method, tenant, uri, by.session, body, mapOf("Idempotency-Key" to UUID.randomUUID().toString(), "If-Match" to "\"0\""))

    private companion object {
        const val CIRCULATION = "CIRCULATION"
        const val CANARY = "CANARY acquisition of Beta Bank"
        const val LATER_DAYS = 60L
        const val LIMIT = 500
    }
}
