package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.RoutePolicy
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.workflow.internal.DefinitionLifecycle
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import java.util.UUID

/**
 * Unread on My tasks and Watching (ADR-0073, design E05 §9.4, NOTES 11; test plan E05 T2, `MemoUnreadIT`): news since the
 * person last looked, on `GET /inbox/tasks`, `POST /inbox/tasks/query` and `GET /inbox/watching`; cleared by a visit;
 * never set by the person's own change; never set on a memo with no news since the release (`news_at` null).
 */
class MemoUnreadIT : MemoIntegrationTest() {
    @Autowired lateinit var lifecycle: DefinitionLifecycle

    @Autowired lateinit var types: MemoTypes

    @Autowired lateinit var tenantDsl: TenantDsl

    @Test
    fun `a task is unread until its holder visits, stays read after their own action and turns unread on someone else's`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val dave = person()
        val memo = submitted(alice, bob, carol, type = consultType())

        // Alice's submission is news to Bob, who never opened the memo: unread on both lists of My tasks.
        assertThat(unread(bob, memo)).containsExactly(true, true)
        visit(memo, bob)
        assertThat(unread(bob, memo)).containsExactly(false, false)

        // Bob's own action (an opinion asked for, which leaves him the task) is not news to him.
        val bobTask = task(bob, memo)["taskId"].asString()
        assertThat(post("/api/v1/tasks/$bobTask/refer", bob.session, """{"to":["${dave.id}"],"remark":"Views?"}""")).hasStatusOk()
        assertThat(unread(bob, memo)).containsExactly(false, false)
        // Dave's opinion is.
        assertThat(unread(dave, memo)).containsExactly(true, true)
        val daveTask = task(dave, memo)["taskId"].asString()
        assertThat(post("/api/v1/tasks/$daveTask/opinion", dave.session, """{"remark":"Fine by me"}""")).hasStatusOk()
        assertThat(unread(bob, memo)).containsExactly(true, true)

        // Bob reads it and approves his step: Carol's task at the next step is unread, Bob's follow stays read.
        visit(memo, bob)
        assertThat(post("/api/v1/tasks/$bobTask/approve", bob.session)).hasStatusOk()
        assertThat(unread(carol, memo)).containsExactly(true, true)
        assertThat(watching(bob, memo)["unread"].asBoolean()).isFalse()
    }

    @Test
    fun `Watching is unread on news from others, read after a visit, and never on the follower's own change`() {
        val alice = person()
        val bob = person()
        val dave = person()
        val memo = submitted(alice, bob)
        post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${dave.id}","reason":"For the file"}""")
        assertThat(put("/api/v1/memos/$memo/watch", dave.session, "{}", null)).hasStatusOk()
        visit(memo, dave)

        // Bob's approval is news to Dave, until he looks.
        assertThat(watching(dave, memo)["unread"].asBoolean()).isFalse()
        assertThat(post("/api/v1/tasks/${task(bob, memo)["taskId"].asString()}/approve", bob.session)).hasStatusOk()
        assertThat(watching(dave, memo)["unread"].asBoolean()).isTrue()
        visit(memo, dave)
        assertThat(watching(dave, memo)["unread"].asBoolean()).isFalse()
        // His own note is not news to him; it is to Bob, who follows it since he acted.
        val note = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Noted."}]}]}"""
        assertThat(post("/api/v1/memos/$memo/notes", dave.session, """{"body":$note}""")).hasStatus(HttpStatus.CREATED)
        assertThat(watching(dave, memo)["unread"].asBoolean()).isFalse()
        assertThat(watching(bob, memo)["unread"].asBoolean()).isTrue()
    }

    @Test
    fun `a memo with no news since the release is not unread, even to someone who never opened it`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        assertThat(put("/api/v1/memos/$memo/watch", bob.session, "{}", null)).hasStatusOk()
        assertThat(unread(bob, memo)).containsExactly(true, true)
        assertThat(watching(bob, memo)["unread"].asBoolean()).isTrue()

        // As a memo last changed before the release: news_at was never set, and Bob has no marker.
        asUser(admin) { tenantDsl.current().execute("update memo set news_at = null where id = ?", UUID.fromString(memo)) }
        assertThat(unread(bob, memo)).containsExactly(false, false)
        assertThat(watching(bob, memo)["unread"].asBoolean()).isFalse()
    }

    private fun submitted(
        initiator: Person,
        vararg approvers: Person,
        type: String? = null,
    ): String {
        val level = levels()[0].id
        val typeId = type ?: generalType(initiator.session)
        val id = create(initiator.session, """{"subject":"Memo","typeId":"$typeId","classificationId":"$level"}""").json()["id"].asString()
        uploadDocument(id, initiator.session)
        route(id, initiator, *approvers)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    /** A memo type whose approvers may also ask others for opinions (REFER), published by a second admin. */
    private fun consultType(): String {
        val step =
            """{"id":"route","type":"route","name":"Approvers","actions":["APPROVE","RETURN","REJECT","REFER"],"next":"end"}"""
        val body = """{"schemaVersion":2,"start":"route","steps":[$step]}"""
        val draft = asUser(admin) { lifecycle.create(KEY, KEY, null, false, json.readTree(body)) }
        asUser(admin) { lifecycle.submit(KEY, 1, draft.version.revision) }
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        asUser(checker) { lifecycle.approve(KEY, 1, null) }
        val fields = MemoTypeFields("Consult", null, false, true, KEY, RoutePolicy.INITIATOR_DEFINED)
        return asUser(admin) { types.create(fields) }.id.toString()
    }

    private fun visit(
        memo: String,
        who: Person,
    ) {
        val body = """{"visitId":"${UUID.randomUUID()}"}"""
        assertThat(mvc.sendJson(HttpMethod.POST, tenant, "/api/v1/memos/$memo/visits", who.session, body)).hasStatusOk()
    }

    /** [person]'s open task on [memo], as `GET /inbox/tasks` lists it. */
    private fun task(
        person: Person,
        memo: String,
    ): JsonNode = row(read("/api/v1/inbox/tasks?limit=100", person.session).json(), memo)

    /** `unread` of [person]'s task on [memo], from `GET /inbox/tasks` and from `POST /inbox/tasks/query`. */
    private fun unread(
        person: Person,
        memo: String,
    ): List<Boolean> {
        val queried = post("/api/v1/inbox/tasks/query", person.session, """{"limit":100}""").json()
        return listOf(task(person, memo), row(queried, memo)).map { it["unread"].asBoolean() }
    }

    private fun watching(
        person: Person,
        memo: String,
    ): JsonNode =
        read("/api/v1/inbox/watching?limit=100", person.session)
            .json()["items"]
            .toList()
            .single { it["memoId"].asString() == memo }

    private fun row(
        page: JsonNode,
        memo: String,
    ): JsonNode = page["items"].toList().single { it["memo"]["id"].asString() == memo }

    private companion object {
        const val KEY = "consult"
    }
}
