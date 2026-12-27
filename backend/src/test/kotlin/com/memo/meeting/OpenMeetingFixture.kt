package com.memo.meeting

import com.memo.common.authz.AccessAdministration
import com.memo.common.authz.Permission
import com.memo.common.context.ActorContext
import com.memo.common.crypto.DataKeys
import com.memo.common.tenant.TenantContext
import com.memo.identity.UserAccounts
import com.memo.identity.UserLifecycle
import com.memo.meeting.internal.AgendaNoticeScheduler
import com.memo.meeting.internal.AgendaNotices
import com.memo.meeting.internal.MeetingPaperPurpose
import com.memo.meeting.internal.invite.InvitationReconciler
import com.memo.meeting.internal.invite.InvitationScheduler
import com.memo.testsupport.MailOutbox
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.QueuedMail
import com.memo.testsupport.Samples
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.util.UUID

/**
 * Meetings without a committee over HTTP (ADR-0085): an organiser, two people invited and someone who is not, all cleared for
 * the confidential level, and every call of such a meeting's life as one line. Each test works in its own tenant.
 */
abstract class OpenMeetingFixture : MemoIntegrationTest() {
    @Autowired lateinit var access: AccessAdministration

    @Autowired lateinit var lifecycleOfUsers: UserLifecycle

    @Autowired lateinit var notices: AgendaNotices

    @Autowired lateinit var noticeJobs: AgendaNoticeScheduler

    @Autowired lateinit var invitationJobs: InvitationScheduler

    @Autowired lateinit var reconciler: InvitationReconciler

    @Autowired lateinit var userAccounts: UserAccounts

    @Autowired lateinit var keys: DataKeys

    lateinit var organiser: Person
    lateinit var invited: Person
    lateinit var second: Person
    lateinit var outsider: Person

    @BeforeEach
    fun people() {
        noticeJobs.jobs = false
        invitationJobs.jobs = false
        organiser = person(clearance = 1)
        invited = person(clearance = 1)
        second = person(clearance = 1)
        outsider = person(clearance = 1)
    }

    @AfterEach
    fun jobsBack() {
        noticeJobs.jobs = true
        invitationJobs.jobs = true
    }

    fun call(
        method: HttpMethod,
        uri: String,
        person: Person,
        body: String = "{}",
        version: Long? = null,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult =
        mvc.sendJson(
            method,
            tenant,
            uri,
            person.session,
            body,
            mapOf("Idempotency-Key" to key) + version?.let { mapOf("If-Match" to "\"$it\"") }.orEmpty(),
        )

    fun MvcTestResult.ok(): JsonNode {
        assertThat(response.status).describedAs(response.contentAsString).isBetween(200, 299)
        return json()
    }

    /** The `reason` of a refusal. */
    fun MvcTestResult.reason(): String? = json()["reason"]?.asString()

    fun body(
        people: List<Person> = listOf(invited, second),
        send: Boolean = true,
        rank: Int = 0,
        items: List<String> = listOf("Prices", "Next steps"),
        title: String = "Supplier review",
    ): String {
        val day = LocalDate.now().plusDays(DAYS_AHEAD)
        val at = { hour: Int -> day.atTime(LocalTime.of(hour, 0)).toString() + ":00" }
        return json.writeValueAsString(
            mapOf(
                "title" to title,
                "startsAt" to at(10),
                "endsAt" to at(11),
                "timeZone" to "Asia/Dhaka",
                "mode" to "HYBRID",
                "location" to PLACE,
                "joinUrl" to LINK,
                "classificationId" to levels()[rank].id,
                "people" to people.map { it.id },
                "items" to items.map { mapOf("title" to it) },
                "send" to send,
            ),
        )
    }

    /** A meeting [organiser] makes and, by default, sends at once. */
    fun open(
        people: List<Person> = listOf(invited, second),
        send: Boolean = true,
        rank: Int = 0,
        items: List<String> = listOf("Prices", "Next steps"),
        title: String = "Supplier review",
        by: Person = organiser,
    ): UUID = UUID.fromString(call(HttpMethod.POST, "/api/v1/meetings", by, body(people, send, rank, items, title)).ok()["id"].asString())

    fun page(
        id: UUID,
        person: Person = organiser,
    ): MvcTestResult = read("/api/v1/meetings/$id", person.session)

    fun versionOf(
        id: UUID,
        person: Person = organiser,
    ): Long = page(id, person).ok()["version"].asLong()

    fun act(
        id: UUID,
        action: String,
        body: String = "{}",
        by: Person = organiser,
    ): MvcTestResult = call(HttpMethod.POST, "/api/v1/meetings/$id/$action", by, body, versionOf(id, by))

    /** Starts the meeting [id] and, by default, ends it. */
    fun hold(
        id: UUID,
        end: Boolean = true,
        by: Person = organiser,
    ) {
        act(id, "start", by = by).ok()
        if (end) act(id, "end", by = by).ok()
    }

    fun draft(
        id: UUID,
        by: Person = organiser,
    ): JsonNode = read("/api/v1/meetings/$id/agenda/draft", by.session).ok()

    /** The ids of the agenda's items as it stands, by title. */
    fun items(
        id: UUID,
        by: Person = organiser,
    ): Map<String, UUID> =
        draft(id, by)["sections"]
            .list()
            .flatMap { it["items"].list() }
            .associate { it["title"].asString() to UUID.fromString(it["id"].asString()) }

    fun changeAgenda(
        id: UUID,
        path: String,
        body: Map<String, Any?>,
        method: HttpMethod = HttpMethod.POST,
        by: Person = organiser,
    ): MvcTestResult =
        call(method, "/api/v1/meetings/$id/agenda/$path", by, json.writeValueAsString(body), draft(id, by)["version"].asLong())

    fun uploadPaper(
        id: UUID,
        by: Person = organiser,
        name: String = "paper.pdf",
    ): MvcTestResult = upload(by.session, Samples.pdf(), "/api/v1/files?purpose=${MeetingPaperPurpose.KEY}&owner=$id", name)

    /** A paper on [item], at classification [rank]; its id. */
    fun paper(
        id: UUID,
        item: UUID,
        title: String,
        rank: Int = 0,
    ): UUID {
        val file = uploadPaper(id).ok()["fileId"].asString()
        val draft =
            changeAgenda(id, "items/$item/papers", mapOf("fileId" to file, "title" to title, "classificationId" to levels()[rank].id)).ok()
        return draft["sections"]
            .list()
            .flatMap { it["items"].list() }
            .flatMap { it["papers"].list() }
            .single { it["title"].asString() == title }
            .let { UUID.fromString(it["id"].asString()) }
    }

    /** Sends the agenda's changes to everyone invited. */
    fun sendChanges(
        id: UUID,
        note: String = "Changed",
    ): MvcTestResult = changeAgenda(id, "publish", mapOf("note" to note, "notify" to true))

    fun agreed(
        id: UUID,
        person: Person = organiser,
    ): JsonNode = read("/api/v1/meetings/$id/agreed", person.session).ok()

    fun writeAgreed(
        id: UUID,
        item: UUID,
        text: String?,
        version: Long? = null,
        by: Person = organiser,
    ): MvcTestResult =
        call(HttpMethod.PUT, "/api/v1/meetings/$id/items/$item/agreed", by, json.writeValueAsString(mapOf("text" to text)), version)

    fun answer(
        id: UUID,
        person: Person,
        answer: String = "IN_PERSON",
        note: String? = null,
    ): MvcTestResult =
        call(
            HttpMethod.PUT,
            "/api/v1/meetings/$id/rsvp/mine",
            person,
            json.writeValueAsString(mapOf("answer" to answer, "note" to note)),
        )

    fun handOver(
        id: UUID,
        to: Person,
        by: Person = organiser,
    ): MvcTestResult = act(id, "hand-over", """{"userId":"${to.id}"}""", by)

    fun grant(
        person: Person,
        vararg permissions: Permission,
    ) = asUser(admin) { access.grantCustom(person.id, "Role ${person.id}", permissions.toSet()) }

    fun close(person: Person) =
        asUser(admin) {
            val now = checkNotNull(userAccounts.find(person.account.id))
            lifecycleOfUsers.deactivate(now.id, now.version, admin.id)
        }

    /** Runs the invitation and agenda notice jobs of [id] in place. */
    fun runJobs(
        id: UUID,
        revision: Int? = null,
    ) = TenantContext.call(tenant.id) {
        ActorContext.asSystem("test") {
            reconciler.run(id, Instant.now().plus(AFTER_THE_WAIT))
            revision?.let { transactions.inTenant(tenant.id) { notices.send(id, it) } }
        }
    }

    fun mails(person: Person): List<QueuedMail> = MailOutbox(keys, json).all(tenant).filter { it.to == person.account.email }

    fun kindsOf(person: Person): List<String> =
        read("/api/v1/me/notifications", person.session).ok()["items"].list().map { it["kind"].asString() }

    fun JsonNode?.list(): List<JsonNode> = this?.let { n -> (0 until n.size()).map { n[it] } }.orEmpty()

    companion object {
        const val DAYS_AHEAD = 30L

        /** An invitation waits two minutes for further changes before it goes out (ADR-0063). */
        val AFTER_THE_WAIT: Duration = Duration.ofMinutes(3)
        const val PLACE = "CANARY-PLACE Harbour room"
        const val LINK = "https://meet.example/canary-link"
    }
}
