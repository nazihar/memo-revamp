package com.memo.memo

import com.memo.memo.internal.MemoAttachmentPurpose
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID

/**
 * The visit and the changes since (ADR-0073, design E05 §9, §13; test plan E05 T1, `MemoVisitIT`), in four groups: the
 * first, repeated and new visit; each change listed (a resubmission and its remark, decisions, document versions,
 * attachments, notes, closing, and `mine`); restricted attachments counted only and one's own changes left out; 404 for
 * a non-reader. Visits are not audited.
 */
class MemoVisitIT : MemoIntegrationTest() {
    @Test
    fun `a first visit has no previous visit and makes a row, a repeat changes nothing, a new visit moves the marker`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        val audited = Audit.entries(tenant.id).size

        val visitId = UUID.randomUUID()
        val first = visit(memo, bob, visitId)
        assertThat(first).hasStatusOk()
        assertThat(first.json().absent("previousSeenAt")).isTrue()
        assertThat(first.json().absent("changes")).isTrue()
        val row = seen(memo, bob)!!
        assertThat(row.second).isNull()

        // The same visit again (a double mount, a retry): the same answer, and the marker does not move.
        val repeat = visit(memo, bob, visitId)
        assertThat(repeat.response.contentAsString).isEqualTo(first.response.contentAsString)
        assertThat(seen(memo, bob)).isEqualTo(row)

        // A new visit: the previous one is where the marker was; nothing changed since, so no changes.
        val second = visit(memo, bob).json()
        assertThat(Instant.parse(second["previousSeenAt"].asString())).isEqualTo(row.first)
        assertThat(second.absent("changes")).isTrue()
        assertThat(seen(memo, bob)!!.first).isAfterOrEqualTo(row.first)
        // A visit changes no business record: no audit entry.
        assertThat(Audit.entries(tenant.id)).hasSize(audited)
    }

    @Test
    fun `the changes since a return list the resubmission, the new version, the attachment and the notes, with mine`() {
        val alice = person()
        val bob = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        uploadDocument(memo, alice.session, Samples.docx("<doc>v2</doc>"))
        route(memo, alice, bob)
        assertThat(post("/api/v1/memos/$memo/submit", alice.session)).hasStatusOk()
        visit(memo, bob)
        assertThat(act(memo, bob, "return", "Please attach a collateral valuation")).hasStatusOk()
        val returnedAt = seen(memo, bob)!!.first

        assertThat(uploadDocument(memo, alice.session, Samples.docx("<doc>v3</doc>"))).hasStatus(HttpStatus.CREATED)
        val attachment = attach(memo, alice, "Panel valuation report.pdf")
        note(memo, alice, "Valuation attached.")
        note(memo, alice, "Figures checked again.")
        assertThat(post("/api/v1/memos/$memo/resubmit", alice.session, """{"remark":"Added the revised valuation"}""")).hasStatusOk()

        val answer = visit(memo, bob).json()
        assertThat(Instant.parse(answer["previousSeenAt"].asString())).isEqualTo(returnedAt)
        val changes = answer["changes"]
        assertThat(changes["mine"]["kind"].asString()).isEqualTo("RETURN")
        assertThat(changes["mine"]["remark"].asString()).isEqualTo("Please attach a collateral valuation")
        assertThat(changes["resubmissions"].size()).isEqualTo(1)
        assertThat(changes["resubmissions"][0]["by"]["id"].asString()).isEqualTo(alice.id.toString())
        assertThat(changes["resubmissions"][0]["remark"].asString()).isEqualTo("Added the revised valuation")
        assertThat(changes["decisions"].size()).isZero()
        assertThat(changes["document"]["from"].asInt()).isEqualTo(2)
        assertThat(changes["document"]["to"].asInt()).isEqualTo(3)
        assertThat(changes["attachments"].size()).isEqualTo(1)
        assertThat(changes["attachments"][0]["id"].asString()).isEqualTo(attachment)
        assertThat(changes["attachments"][0]["title"].asString()).isEqualTo("Panel valuation report.pdf")
        assertThat(changes["restrictedAttachments"].asInt()).isZero()
        // The two notes and the resubmission's remark, which is an entry of the note sheet too (it carries "New" there).
        assertThat(changes["notes"]["count"].asInt()).isEqualTo(3)
        assertThat(ids(changes["notes"]["authors"])).containsExactly(alice.id.toString())
        assertThat(changes.absent("closedAt")).isTrue()

        // The approval is news to the initiator; her closing is news to the approver, and not to her.
        assertThat(act(memo, bob, "approve")).hasStatusOk()
        val approved = visit(memo, alice).json()["changes"]
        assertThat(approved["decisions"].items().map { it["kind"].asString() }).containsExactly("APPROVE")
        assertThat(approved["decisions"][0]["by"]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(post("/api/v1/memos/$memo/close", alice.session, "{}")).hasStatusOk()
        val closed = visit(memo, bob).json()["changes"]
        assertThat(closed.absent("closedAt")).isFalse()
        assertThat(closed["mine"]["kind"].asString()).isEqualTo("APPROVE")
        assertThat(closed["decisions"].size()).isZero()
        assertThat(visit(memo, alice).json().absent("changes")).isTrue()
    }

    @Test
    fun `restricted attachments are counted, never named, and a reader's own changes are not news to them`() {
        val alice = person(clearance = 1)
        val bob = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        route(memo, alice, bob)
        assertThat(post("/api/v1/memos/$memo/submit", alice.session)).hasStatusOk()
        visit(memo, bob)
        assertThat(act(memo, bob, "return", "Add the security schedule")).hasStatusOk()

        val secret = attach(memo, alice, "Security schedule, board only.pdf")
        val version = read("/api/v1/memos/$memo/attachments", alice.session).json()[0]["version"].asLong()
        assertThat(
            mvc.sendJson(
                HttpMethod.PATCH,
                tenant,
                "/api/v1/memos/$memo/attachments/$secret",
                alice.session,
                """{"classificationId":"${levels()[1].id}"}""",
                mapOf("If-Match" to "\"$version\""),
            ),
        ).hasStatusOk()
        attach(memo, alice, "Open annex.pdf")

        val answer = visit(memo, bob)
        assertThat(answer.response.contentAsString).doesNotContain("Security schedule").doesNotContain(secret)
        val changes = answer.json()["changes"]
        assertThat(changes["restrictedAttachments"].asInt()).isEqualTo(1)
        assertThat(changes["attachments"].items().map { it["title"].asString() }).containsExactly("Open annex.pdf")

        // Alice's own uploads, attachments, note and resubmission: her row is never behind the memo's news.
        note(memo, alice, "Ready again.")
        assertThat(post("/api/v1/memos/$memo/resubmit", alice.session, """{"remark":"Schedule added"}""")).hasStatusOk()
        assertThat(seen(memo, alice)!!.first).isAfterOrEqualTo(newsAt(memo))
        visit(memo, alice)
        note(memo, alice, "One more thing of mine.")
        assertThat(visit(memo, alice).json().absent("changes")).isTrue()

        // Bob's own decision: not in his changes, and his row keeps up with the news it made.
        visit(memo, bob)
        assertThat(act(memo, bob, "approve")).hasStatusOk()
        assertThat(seen(memo, bob)!!.first).isAfterOrEqualTo(newsAt(memo))
        assertThat(visit(memo, bob).json().absent("changes")).isTrue()
    }

    @Test
    fun `someone who cannot read the memo gets 404, as for the memo, and nothing is written`() {
        val alice = person()
        val bob = person()
        val stranger = person()
        val memo = submitted(alice, bob)

        assertThat(get(memo, stranger.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(visit(memo, stranger)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(visit(UUID.randomUUID().toString(), stranger)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(seen(memo, stranger)).isNull()
        assertThat(visit(memo, stranger, body = "{}")).hasStatus(HttpStatus.BAD_REQUEST)
        // A memo above the reader's clearance is not theirs to visit either.
        val secret = aDraft(person(clearance = 1), rank = 1)
        assertThat(visit(secret, bob)).hasStatus(HttpStatus.NOT_FOUND)
    }

    private fun submitted(
        initiator: Person,
        vararg approvers: Person,
    ): String {
        val id = aDraft(initiator)
        uploadDocument(id, initiator.session)
        route(id, initiator, *approvers)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    private fun visit(
        memo: String,
        who: Person,
        visitId: UUID = UUID.randomUUID(),
        body: String = """{"visitId":"$visitId"}""",
    ): MvcTestResult = mvc.sendJson(HttpMethod.POST, tenant, "/api/v1/memos/$memo/visits", who.session, body)

    private fun act(
        memo: String,
        approver: Person,
        action: String,
        remark: String? = null,
    ): MvcTestResult {
        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        return post("/api/v1/tasks/$task/$action", approver.session, remark?.let { """{"remark":"$it"}""" } ?: "{}")
    }

    private fun attach(
        memo: String,
        who: Person,
        name: String,
    ): String {
        val uploaded = upload(who.session, Samples.pdf(), "/api/v1/files?purpose=${MemoAttachmentPurpose.KEY}&owner=$memo", name)
        assertThat(uploaded).hasStatus(HttpStatus.CREATED)
        val list = read("/api/v1/memos/$memo/attachments", who.session).json()
        return list.items().first { it["title"]?.asString() == name }["id"].asString()
    }

    private fun note(
        memo: String,
        who: Person,
        text: String,
    ) {
        val body = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"$text"}]}]}"""
        assertThat(post("/api/v1/memos/$memo/notes", who.session, """{"body":$body}""")).hasStatus(HttpStatus.CREATED)
    }

    private fun ids(people: JsonNode): List<String> = people.items().map { it["id"].asString() }

    /** The reader's row: `seen_at` and `previous_seen_at`; null when there is none. */
    private fun seen(
        memo: String,
        who: Person,
    ): Pair<Instant, Instant?>? =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select seen_at, previous_seen_at from memo_last_seen where memo_id = ? and user_id = ?").use {
                it.setObject(1, UUID.fromString(memo))
                it.setObject(2, who.id)
                it.executeQuery().use { rs ->
                    if (rs.next()) rs.getTimestamp(1).toInstant() to rs.getTimestamp(2)?.let(Timestamp::toInstant) else null
                }
            }
        }

    private fun newsAt(memo: String): Instant =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select news_at from memo where id = ?").use {
                it.setObject(1, UUID.fromString(memo))
                it.executeQuery().use { rs -> rs.next().let { rs.getTimestamp(1).toInstant() } }
            }
        }
}

private fun JsonNode.items(): List<JsonNode> = (0 until size()).map { get(it) }
