package com.memo.meeting

import com.memo.common.authz.ForbiddenException
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.files.internal.UploadRequest
import com.memo.files.internal.Uploads
import com.memo.meeting.internal.AudienceStore
import com.memo.meeting.internal.MeetingPaperPurpose
import com.memo.meeting.internal.MeetingSweepStore
import com.memo.meeting.internal.OpenMeetingLifecycle
import com.memo.meeting.internal.invite.InvitationPanel
import com.memo.notification.Mail
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.query
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Where a meeting without a committee could still tell someone who no longer belongs to it, or never did (ADR-0085, the
 * independent review of lane 1): a draft that is discarded, what is sent after someone was removed or lost their clearance,
 * a hand-over at the same moment as another change, and many such meetings beside a committee's.
 */
class OpenMeetingEdgesIT : OpenMeetingFixture() {
    @Autowired lateinit var sweeps: MeetingSweepStore

    @Autowired lateinit var audience: AudienceStore

    @Autowired lateinit var panel: InvitationPanel

    @Autowired private lateinit var uploads: Uploads

    @Test
    fun `a discarded draft stays its organiser's alone`() {
        val id = open(send = false)
        act(id, "cancel", """{"reason":"CANARY-REASON"}""").ok()
        assertThat(page(id).ok()["status"].asString()).isEqualTo("CANCELLED")
        assertThat(page(id, invited).response.status).isEqualTo(404)
        assertThat(read("/api/v1/me/meetings", invited.session).ok().toString()).doesNotContain(id.toString())
        assertThat(kindsOf(invited)).isEmpty()
    }

    @Test
    fun `sending again leaves out someone removed or no longer cleared`() {
        val third = person(clearance = 1)
        val id = open(people = listOf(invited, second, third), rank = 1)
        runJobs(id)
        remove(id, second).ok()
        clear(invited.id, 0)
        assertThat(resend(id, second).errors()).containsExactly("userIds:NOT_INVITED")
        val later = Instant.now().plus(AFTER_THE_WAIT).plus(RESEND_AFTER)
        asUser(organiser.account) { panel.resend(id, null, later) }
        assertThat(listOf(invited, second, third).map(::invitationsTo)).containsExactly(1, 1, 2)
    }

    @Test
    fun `whoever may no longer open it gets the event off their calendar, and not its new title or place`() {
        val low = person()
        val id = open(people = listOf(invited, low), title = "Weekly catch-up")
        runJobs(id)
        call(HttpMethod.PATCH, "/api/v1/meetings/$id", organiser, details("CANARY-TITLE", rank = 1), versionOf(id)).ok()
        runJobs(id)
        val file = lastFile(low)
        assertThat(file).contains("METHOD:CANCEL", "SUMMARY:${organiser.account.displayName}")
        assertThat(file).doesNotContain("CANARY-TITLE", "CANARY-ROOM", LINK)
        assertThat(lastFile(invited)).contains("METHOD:REQUEST", "SUMMARY:CANARY-TITLE", "CANARY-ROOM")
    }

    @Test
    fun `a cancellation goes to nobody who left, also when an item still names them`() {
        val low = person()
        val id = open(people = listOf(invited, second, low))
        val item = draft(id)["sections"].list().flatMap { it["items"].list() }.first()
        val named = mapOf("title" to "Prices", "purpose" to "DISCUSSION", "attendees" to listOf(second.id))
        changeAgenda(id, "items/${item["id"].asString()}", named, HttpMethod.PATCH).ok()
        runJobs(id)
        remove(id, second).ok()
        call(HttpMethod.PATCH, "/api/v1/meetings/$id", organiser, details("Supplier review", rank = 1), versionOf(id)).ok()
        runJobs(id)
        act(id, "cancel", """{"reason":"Not needed"}""").ok()
        runJobs(id)
        listOf(second, low).forEach { assertThat(kindsOf(it)).doesNotContain("MEETING_CANCELLED") }
        assertThat(kindsOf(invited)).contains("MEETING_CANCELLED")
    }

    @Test
    fun `at most a hundred people, also one at a time`() {
        val id = open(people = listOf(invited))
        transactions.inTenant(tenant.id) {
            repeat(OpenMeetingLifecycle.MAX_PEOPLE - 1) { audience.addGuest(UUID.randomUUID(), id, UUID.randomUUID(), null, null) }
        }
        assertThat(call(HttpMethod.POST, "/api/v1/meetings/$id/guests", organiser, """{"userId":"${second.id}"}""").errors())
            .containsExactly("userId:TOO_MANY")
    }

    @Test
    fun `handing it to someone while they are taken off - one of the two happens`() {
        repeat(ROUNDS) {
            val id = open(people = listOf(invited, second))
            val version = versionOf(id)
            val to = """{"userId":"${invited.id}"}"""
            val (given, taken) =
                together(
                    { call(HttpMethod.POST, "/api/v1/meetings/$id/hand-over", organiser, to, version).response.status },
                    { remove(id, invited).response.status },
                )
            assertThat(listOf(given, taken).count { it in 200..299 }).describedAs("hand-over $given, removal $taken").isEqualTo(1)
            assertThat(page(id, invited).response.status).isEqualTo(if (given in 200..299) 200 else 404)
        }
    }

    @Test
    fun `inviting someone while it is handed over leaves the new organiser in charge`() {
        repeat(ROUNDS) {
            val id = open(people = listOf(invited))
            val version = versionOf(id)
            val to = """{"userId":"${invited.id}"}"""
            together(
                { call(HttpMethod.POST, "/api/v1/meetings/$id/hand-over", organiser, to, version).response.status },
                { call(HttpMethod.POST, "/api/v1/meetings/$id/guests", organiser, """{"userId":"${second.id}"}""").response.status },
            )
            val sources = transactions.inTenant(tenant.id) { audience.audience(id) }.associate { it.userId to it.source.name }
            assertThat(sources).containsEntry(invited.id, "ORGANISER").containsEntry(organiser.id, "GUEST")
        }
    }

    @Test
    fun `a paper still arriving when the meeting is handed over is refused`() {
        val id = open()
        val body =
            object : InputStream() {
                private val pdf = ByteArrayInputStream(Samples.pdf())
                private var handed = false

                override fun read(): Int = pdf.read()

                override fun read(
                    b: ByteArray,
                    off: Int,
                    len: Int,
                ): Int {
                    if (!handed) {
                        handed = true
                        elsewhere { handOver(id, invited).ok() }
                    }
                    return pdf.read(b, off, len)
                }
            }
        val request =
            UploadRequest(MeetingPaperPurpose.KEY, id.toString(), null, null, "paper.pdf", null, UUID.randomUUID().toString(), body)
        assertThatThrownBy {
            TenantContext.call(tenant.id) { ActorContext.call(ActorScope(Actor.User(organiser.id), null)) { uploads.upload(request) } }
        }.isInstanceOf(ForbiddenException::class.java)
    }

    @Test
    fun `it takes no place among the committees' meetings the hourly sweep looks at`() {
        val id = open()
        val draft = open(send = false)
        val now = Instant.now()
        val horizon = now.plus(Duration.ofDays(DAYS_AHEAD + 10))
        transactions.inTenant(tenant.id) {
            assertThat(sweeps.agendaDue(now, horizon, LIMIT).map { it.id }).doesNotContain(id, draft)
            assertThat(sweeps.upcoming(now, horizon, LIMIT, open = false)).isEmpty()
            assertThat(sweeps.upcoming(now, horizon, LIMIT, open = true).map { it.id }).containsExactly(id)
            assertThat(sweeps.notHeld(horizon, LIMIT, open = false)).isEmpty()
            assertThat(sweeps.notHeld(horizon, LIMIT, open = true).map { it.id }).containsExactly(id)
        }
    }

    private fun details(
        title: String,
        rank: Int,
    ): String =
        json.writeValueAsString(
            mapOf("title" to title, "mode" to "IN_PERSON", "location" to "CANARY-ROOM", "classificationId" to levels()[rank].id),
        )

    private fun remove(
        id: UUID,
        person: Person,
    ): MvcTestResult = call(HttpMethod.POST, "/api/v1/meetings/$id/guests/${person.id}/remove", organiser)

    private fun resend(
        id: UUID,
        person: Person,
    ): MvcTestResult =
        call(
            HttpMethod.POST,
            "/api/v1/meetings/$id/invitations/resend",
            organiser,
            json.writeValueAsString(
                mapOf("userIds" to listOf(person.id)),
            ),
        )

    private fun invitationsTo(person: Person): Int = mails(person).count { it.template == "MEETING_INVITATION" }

    /** The calendar file of the last mail to [person], its folded lines joined. */
    private fun lastFile(person: Person): String {
        val mail = mails(person).last().id
        val sealed =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.query("select calendar_enc from notification_mail_outbox where id = ?", mail) { it.getBytes(1) }.single()
            }
        val bytes = keys.decrypt(checkNotNull(sealed), Mail.calendarAad(tenant.id.toString(), mail.toString()))
        return String(bytes, Charsets.UTF_8).replace("\r\n ", "")
    }

    private fun <T> elsewhere(action: () -> T): T = Executors.newSingleThreadExecutor().use { it.submit(Callable(action)).get() }

    private fun together(vararg calls: () -> Int): List<Int> =
        Executors.newFixedThreadPool(calls.size).use { pool -> pool.invokeAll(calls.map { Callable(it) }).map { it.get() } }

    private companion object {
        const val ROUNDS = 8
        const val LIMIT = 50

        /** An invitation is sent to a person again after 10 minutes at the earliest. */
        val RESEND_AFTER: Duration = Duration.ofMinutes(10)
    }
}
