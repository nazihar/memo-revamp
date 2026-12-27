package com.memo.meeting

import com.memo.forum.ForumRole
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/** A memo of someone's with an approver, and meetings without a committee that it is taken to (ADR-0086). */
abstract class MemoOnAgendaFixture : OpenMeetingFixture() {
    lateinit var author: Person
    lateinit var approver: Person

    @BeforeEach
    fun memoPeople() {
        author = person(clearance = 1)
        approver = person(clearance = 1)
    }

    /** A memo of the author's with a document and one attachment, in review with the approver, shared with [readers]. */
    fun memo(
        vararg readers: Person,
        rank: Int = 0,
        subject: String = SUBJECT,
    ): String {
        val level = levels()[rank].id
        val body = """{"subject":"$subject","typeId":"${generalType(author.session)}","classificationId":"$level"}"""
        val id = create(author.session, body).ok()["id"].asString()
        uploadDocument(id, author.session).ok()
        attach(id, "plan.pdf").ok()
        route(id, author, approver).ok()
        post("/api/v1/memos/$id/submit", author.session).ok()
        readers.forEach { share(id, it) }
        return id
    }

    fun share(
        memo: String,
        with: Person,
    ) = post("/api/v1/memos/$memo/shares", author.session, """{"userId":"${with.id}","reason":"To know"}""").ok()

    fun attach(
        memo: String,
        name: String,
        pages: Int = 1,
    ) = upload(author.session, Samples.pdf(pages = pages), "/api/v1/files?purpose=memo.attachment&owner=$memo", name)

    fun take(
        memo: String,
        meeting: UUID,
        by: Person = organiser,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult = call(HttpMethod.POST, "/api/v1/memos/$memo/meetings", by, """{"meetingId":"$meeting"}""", key = key)

    fun meetingsOf(
        memo: String,
        person: Person,
    ): JsonNode = read("/api/v1/memos/$memo/meetings", person.session).ok()

    fun reply(
        memo: String,
        item: String,
        allow: Boolean,
        people: List<Person>,
        by: Person = author,
    ): MvcTestResult {
        val body = json.writeValueAsString(mapOf("allow" to allow, "people" to people.map { it.id }))
        return call(HttpMethod.POST, "/api/v1/memos/$memo/meetings/$item/answer", by, body)
    }

    fun itemMemo(
        meeting: UUID,
        item: String,
        action: String,
        by: Person = organiser,
        version: Long? = null,
    ): MvcTestResult =
        call(HttpMethod.POST, "/api/v1/meetings/$meeting/items/$item/memo/$action", by, version = version ?: version(meeting))

    fun version(meeting: UUID): Long = draft(meeting)["version"].asLong()

    /** The published agenda as [person] reads it. */
    fun agenda(
        meeting: UUID,
        person: Person,
    ): JsonNode = read("/api/v1/meetings/$meeting/agenda", person.session).ok()

    fun JsonNode.items(): List<JsonNode> = this["sections"].list().flatMap { it["items"].list() }

    /** The item with a memo, in a draft or a published agenda. */
    fun JsonNode.memoItem(): JsonNode = items().single { !it.absent("memo") }

    fun paperOf(
        meeting: UUID,
        paper: String,
        person: Person,
    ): MvcTestResult = read("/api/v1/meetings/$meeting/papers/$paper/content", person.session)

    fun ids(people: JsonNode): List<String> = people.list().map { it["id"].asString() }

    fun invite(
        meeting: UUID,
        person: Person,
    ) = call(HttpMethod.POST, "/api/v1/meetings/$meeting/guests", organiser, """{"userId":"${person.id}"}""").ok()

    fun returned(memo: String) {
        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        post("/api/v1/tasks/$task/return", approver.session, """{"remark":"Add the plan"}""").ok()
    }

    companion object {
        const val SUBJECT = "CANARY-SUBJECT New lease"
    }
}
