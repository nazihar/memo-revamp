package com.memo.forum

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.identity.UserAccount
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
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

/**
 * Sending a memo to a committee for discussion (ADR-0086): by its author, a co-author or an approver, to any active
 * committee within their clearance, whatever its type planned; the approvals carry on, and nothing the committee does with
 * it moves the memo. Everyone lists the committees' names within their clearance, and nothing more about them.
 */
class SendMemoToForumIT : MemoIntegrationTest() {
    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    @Autowired lateinit var decisions: ForumDecisions

    private lateinit var alice: Person
    private lateinit var bob: Person
    private lateinit var reader: Person
    private lateinit var secretary: Person
    private lateinit var typeId: UUID
    private lateinit var credit: UUID
    private lateinit var risk: UUID

    @BeforeEach
    fun committees() {
        alice = person()
        bob = person()
        reader = person()
        secretary = person()
        typeId =
            asUser(admin) { forumTypes.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }.type.id
        credit = forum("credit", "MCC", "Management Credit Committee")
        risk = forum("risk", "BRC", "Board Risk Committee")
        listOf(credit, risk).forEach { id ->
            asUser(admin) { members.add(id, MemberInput(userId = secretary.id, role = ForumRole.SECRETARY)) }
        }
    }

    private fun forum(
        key: String,
        code: String,
        name: String,
        level: UUID? = null,
    ): UUID = asUser(admin) { forums.create(ForumInput(key, code, name, code, typeId, classificationId = level)) }.id

    /** A memo of alice's in review with bob. */
    private fun submitted(rank: Int = 0): String {
        val id = aDraft(alice, rank)
        uploadDocument(id, alice.session)
        assertThat(route(id, alice, bob)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        return id
    }

    private fun send(
        memo: String,
        by: Person,
        to: UUID = credit,
        message: String? = null,
    ): MvcTestResult {
        val text = message?.let { ""","message":"$it"""" }.orEmpty()
        return post("/api/v1/memos/$memo/forum-submissions", by.session, """{"forumId":"$to"$text}""")
    }

    private fun actions(
        memo: String,
        person: Person,
    ): List<String> = get(memo, person.session).json()["allowedActions"].toList().map { it.asString() }

    private fun queue(forum: UUID = credit): JsonNode = read("/api/v1/forums/$forum/submissions", secretary.session).json()

    private fun triage(
        row: JsonNode,
        verb: String,
        body: String,
        forum: UUID = credit,
    ) = mvc.sendJson(
        HttpMethod.POST,
        tenant,
        "/api/v1/forums/$forum/submissions/${row["id"].asString()}/$verb",
        secretary.session,
        body,
        mapOf("If-Match" to "\"${row["version"].asLong()}\""),
    )

    @Test
    fun `the author sends a memo in review for discussion, the secretary has it, and its approval carries on`() {
        val memo = submitted()
        assertThat(get(memo, secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        val sent = send(memo, alice, message = " Before we sign the lease ")
        assertThat(sent).hasStatus(HttpStatus.CREATED)
        val row = sent.json()
        assertThat(row["purpose"].asString()).isEqualTo("DISCUSSION")
        assertThat(row["waits"].asBoolean()).isFalse()
        assertThat(row["sentBy"]["id"].asString()).isEqualTo(alice.id.toString())
        assertThat(row["message"].asString()).isEqualTo("Before we sign the lease")
        Audit.assertAudited(tenant.id, "forum.submission.created", row["id"].asString(), alice.id.toString())
        assertThat(Audit.entries(tenant.id).last { it.action == "forum.submission.created" }.canonical).doesNotContain("lease")

        assertThat(queue().single()["memo"]["subject"].asString()).isEqualTo("Memo")
        assertThat(get(memo, secretary.session)).hasStatusOk()
        // The author and the approver may send it on; the secretary, who only reads it for the committee, may not.
        assertThat(actions(memo, alice)).contains("SEND_TO_COMMITTEE")
        assertThat(actions(memo, bob)).contains("SEND_TO_COMMITTEE")
        assertThat(actions(memo, secretary)).doesNotContain("SEND_TO_COMMITTEE")
        // The memo doesn't wait: it is still with bob, not "with" the committee, and bob approves it.
        val view = get(memo, bob.session).json()
        assertThat(view.absent("withForum")).isTrue()
        assertThat(post("/api/v1/tasks/${view["myTask"]["id"].asString()}/approve", bob.session)).hasStatusOk()
        assertThat(get(memo, alice.session).json()["status"].asString()).isEqualTo("APPROVED")
        assertThat(queue().single()["status"].asString()).isEqualTo("QUEUED")

        // Declined, it leaves the queue and the secretary's reading; the approved memo stays approved.
        assertThat(triage(queue().single(), "decline", """{"reason":"For the Board Risk Committee"}""")).hasStatusOk()
        assertThat(get(memo, secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(get(memo, alice.session).json()["status"].asString()).isEqualTo("APPROVED")
        // It can be sent again, linked to the first time.
        assertThat(send(memo, bob).json()["previousId"].asString()).isEqualTo(row["id"].asString())
    }

    @Test
    fun `only those who share the memo send it, a stranger gets 404, and a draft or withdrawn memo is refused`() {
        val memo = submitted()
        assertThat(send(memo, reader)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${reader.id}","reason":"To know"}"""))
            .hasStatus(HttpStatus.CREATED)
        assertThat(send(memo, reader)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(queue()).isEmpty()

        val draft = aDraft(alice)
        assertThat(actions(draft, alice)).doesNotContain("SEND_TO_COMMITTEE")
        assertThat(send(draft, alice)).hasStatus(HttpStatus.CONFLICT)
        assertThat(send(draft, alice).json()["reason"].asString()).isEqualTo("NOT_SUBMITTED")

        // An approver sends it too; withdrawing the memo takes it out of the committee's queue.
        assertThat(send(memo, bob)).hasStatus(HttpStatus.CREATED)
        assertThat(post("/api/v1/memos/$memo/withdraw", alice.session, """{"reason":"Not now","remark":"Not now"}""")).hasStatusOk()
        assertThat(queue()).isEmpty()
        assertThat(read("/api/v1/memos/$memo/forum-submissions", alice.session).json().single()["status"].asString()).isEqualTo("WITHDRAWN")
        assertThat(send(memo, alice).json()["reason"].asString()).isEqualTo("NOT_SUBMITTED")
    }

    @Test
    fun `an unknown, dissolved or too confidential committee is refused, the last two like the first`() {
        val memo = submitted()
        val secret = forum("secret", "SEC", "Secret Committee", levels().last().id)
        val old = forum("old", "OLD", "Old Committee")
        asUser(admin) { forums.dissolve(old, forums.get(old).version, null, "Merged") }
        listOf(UUID.randomUUID(), secret, old).forEach { target ->
            val refused = send(memo, alice, to = target)
            assertThat(refused).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
            assertThat(refused.errors()).containsExactly("forumId:unknown")
        }
        assertThat(send(memo, alice, message = "x".repeat(2001)).errors()).containsExactly("message:LENGTH")
    }

    @Test
    fun `sent twice at once, one arrives, and a second committee can have it too`() {
        val memo = submitted()
        val pool = Executors.newFixedThreadPool(2)
        val statuses =
            try {
                pool
                    .invokeAll(listOf(alice, bob).map { by -> Callable { send(memo, by).response.status } })
                    .map { it.get() }
            } finally {
                pool.shutdown()
            }
        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.CREATED.value(), HttpStatus.CONFLICT.value())
        assertThat(send(memo, alice).json()["reason"].asString()).isEqualTo("ALREADY_THERE")
        assertThat(send(memo, alice, to = risk)).hasStatus(HttpStatus.CREATED)
        // Referred to a committee that has it already: refused, and it stays where it is.
        val referred = triage(queue().single(), "refer", """{"forumId":"$risk","reason":"A risk matter"}""")
        assertThat(referred.json()["reason"].asString()).isEqualTo("ALREADY_THERE")
        assertThat(queue().single()["status"].asString()).isEqualTo("QUEUED")
    }

    @Test
    fun `what the committee concludes never moves the memo, and a deferral keeps it in the queue`() {
        val memo = submitted()
        val id = UUID.fromString(send(memo, alice).json()["id"].asString())
        assertThat(triage(queue().single(), "accept", "{}")).hasStatusOk()
        asUser(secretary.account) { decisions.deferAtMeeting(id, "Next month", null) }
        assertThat(queue().single()["status"].asString()).isEqualTo("DEFERRED")
        assertThat(triage(queue().single(), "accept", "{}")).hasStatusOk()
        asUser(secretary.account) { decisions.decide(id, OutcomeKind.NOTED, "Discussed") }
        assertThat(queue()).isEmpty()
        val view = get(memo, bob.session).json()
        assertThat(view["status"].asString()).isEqualTo("IN_REVIEW")
        assertThat(view["myTask"]["id"].asString()).isNotBlank()
    }

    @Test
    fun `referred at a meeting to a committee that has the memo already, it is closed and not sent twice`() {
        val memo = submitted()
        val id = UUID.fromString(send(memo, alice).json()["id"].asString())
        assertThat(send(memo, alice, to = risk)).hasStatus(HttpStatus.CREATED)
        val there = queue(risk).single()["id"].asString()
        val refused = triage(queue().single(), "refer", """{"forumId":"$risk","reason":"For them"}""")
        assertThat(refused.json()["reason"].asString()).isEqualTo("ALREADY_THERE")
        asUser(secretary.account) { decisions.referAtMeeting(id, risk, "For the Board Risk Committee") }
        assertThat(queue()).isEmpty()
        assertThat(queue(risk).single()["id"].asString()).isEqualTo(there)
    }

    @Test
    fun `everyone lists the names of the active committees within their clearance, and only the names`() {
        forum("secret", "SEC", "Secret Committee", levels().last().id)
        val old = forum("old", "OLD", "Old Committee")
        asUser(admin) { forums.dissolve(old, forums.get(old).version, null, "Merged") }
        val listed = read("/api/v1/forums/names", reader.session).json()
        assertThat(listed.toList().map { it["name"].asString() }).containsExactly("Board Risk Committee", "Management Credit Committee")
        assertThat(listed.toList().flatMap { it.propertyNames() }.toSet()).containsExactlyInAnyOrder("id", "name", "code", "key")
        // Not a member: the committee itself stays closed.
        assertThat(read("/api/v1/forums/$credit", reader.session)).hasStatus(HttpStatus.NOT_FOUND)
        clear(reader.id, levels().lastIndex)
        assertThat(read("/api/v1/forums/names", reader.session).json().toList().map { it["code"].asString() }).contains("SEC")
    }

    @Test
    fun `another tenant neither lists the committees nor sends the memo`() {
        val memo = submitted()
        val other = registry.aTestTenant(transactions, settings, "sendmemo-b", mfaRequired = false)
        val password = aPassword()
        val stranger = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, stranger.email, password)
        val names =
            mvc
                .get()
                .uri("/api/v1/forums/names")
                .with(onHost(other.slug))
                .cookie(session)
                .exchange()
        assertThat(names.json()).isEmpty()
        val sent =
            mvc.sendJson(HttpMethod.POST, other, "/api/v1/memos/$memo/forum-submissions", session, """{"forumId":"$credit"}""", emptyMap())
        assertThat(sent).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(queue()).isEmpty()
    }
}
