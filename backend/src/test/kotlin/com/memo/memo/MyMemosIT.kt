package com.memo.memo

import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.util.UUID

/**
 * The Inbox's memo lists (2026-12-14): Drafts, sent back, Ongoing and Ended list every memo the reader has a part in,
 * whether or not they follow it, with their part, what they last did and the bell; search, "Your part", watching and
 * "ended within" filter, the total counts the same rows, pages go by cursor, and each invalid field is a 422.
 */
class MyMemosIT : MemoIntegrationTest() {
    @Test
    fun `each list holds the memos the reader has a part in, with that part and what they last did`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val dave = person()
        val own = draft(alice, "Branch lease")
        val cowritten = draft(carol, "Treasury limits")
        assertThat(put("/api/v1/memos/$cowritten/coauthors", carol.session, """{"userIds":["${alice.id}"]}""", null)).hasStatusOk()
        val moving = submitted(alice, "Meghna bridge loan", bob)
        val back = submitted(alice, "Padma rate card", bob)
        val approved = submitted(alice, "Office fit-out", bob)
        assertThat(post("/api/v1/tasks/${task(back, bob)}/return", bob.session, """{"remark":"Add the valuation"}""")).hasStatusOk()
        assertThat(post("/api/v1/tasks/${task(approved, bob)}/approve", bob.session)).hasStatusOk()
        post("/api/v1/memos/$moving/shares", alice.session, """{"userId":"${dave.id}","reason":"For the file"}""")

        // Drafts: those the reader writes, started or co-written; the co-writer sees who started it.
        val drafts = list(alice, """{"view":"DRAFTS"}""").json()
        assertThat(ids(drafts)).containsExactlyInAnyOrder(own, cowritten)
        assertThat(drafts["total"].asInt()).isEqualTo(2)
        assertThat(item(drafts, cowritten)["part"].asString()).isEqualTo("COAUTHOR")
        assertThat(item(drafts, cowritten)["initiator"]["id"].asString()).isEqualTo(carol.id.toString())
        assertThat(item(drafts, own)["part"].asString()).isEqualTo("INITIATOR")
        assertThat(ids(list(alice, """{"view":"DRAFTS","parts":["STARTED"]}""").json())).containsExactly(own)
        assertThat(ids(list(alice, """{"view":"DRAFTS","parts":["COAUTHORED"]}""").json())).containsExactly(cowritten)
        assertThat(ids(list(carol, """{"view":"DRAFTS"}""").json())).containsExactly(cowritten)
        assertThat(ids(list(bob, """{"view":"DRAFTS"}""").json())).isEmpty()

        // Sent back: the author's memo returned to them, with who sent it back and why.
        val returned = list(alice, """{"view":"RETURNED"}""").json()
        assertThat(ids(returned)).containsExactly(back)
        assertThat(returned["items"][0]["waiting"].asBoolean()).isTrue()
        assertThat(returned["items"][0]["returned"]["by"]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(returned["items"][0]["returned"]["remark"].asString()).isEqualTo("Add the valuation")
        assertThat(ids(list(bob, """{"view":"RETURNED"}""").json())).isEmpty()

        // Ongoing: still moving, the decider's task waiting on them, the return they made remembered.
        assertThat(ids(list(alice, """{"view":"ONGOING"}""").json())).containsExactlyInAnyOrder(moving, back)
        val bobs = list(bob, """{"view":"ONGOING"}""").json()
        assertThat(ids(bobs)).containsExactlyInAnyOrder(moving, back)
        assertThat(item(bobs, moving)["waiting"].asBoolean()).isTrue()
        assertThat(item(bobs, moving)["part"].asString()).isEqualTo("APPROVER")
        assertThat(item(bobs, moving)["holders"][0]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(item(bobs, moving)["initiator"]["id"].asString()).isEqualTo(alice.id.toString())
        assertThat(item(bobs, back)["waiting"].asBoolean()).isFalse()
        assertThat(item(bobs, back)["lastAction"].asString()).isEqualTo("RETURN")
        assertThat(ids(list(bob, """{"view":"ONGOING","parts":["DECIDED"]}""").json())).containsExactlyInAnyOrder(moving, back)
        assertThat(ids(list(bob, """{"view":"ONGOING","statuses":["RETURNED"]}""").json())).containsExactly(back)
        val daves = list(dave, """{"view":"ONGOING"}""").json()
        assertThat(ids(daves)).containsExactly(moving)
        assertThat(daves["items"][0]["part"].asString()).isEqualTo("SHARED")
        assertThat(ids(list(dave, """{"view":"ONGOING","parts":["COPY"]}""").json())).containsExactly(moving)
        assertThat(ids(list(dave, """{"view":"ONGOING","parts":["DECIDED"]}""").json())).isEmpty()

        // Ended: the decision stays with everyone who had a part in it, with when it ended.
        val ended = list(bob, """{"view":"ENDED"}""").json()
        assertThat(ids(ended)).containsExactly(approved)
        assertThat(ended["items"][0]["lastAction"].asString()).isEqualTo("APPROVE")
        assertThat(ended["items"][0].absent("endedAt")).isFalse()
        assertThat(ids(list(alice, """{"view":"ENDED","endedWithinDays":1}""").json())).containsExactly(approved)
        assertThat(ids(list(alice, """{"view":"ENDED","statuses":["REJECTED"]}""").json())).isEmpty()

        val stranger = person()
        listOf("DRAFTS", "RETURNED", "ONGOING", "ENDED").forEach {
            assertThat(list(stranger, """{"view":"$it"}""").json()["total"].asInt()).isZero()
        }
    }

    @Test
    fun `search, the bell, types and pages, with a total of the same rows`() {
        val alice = person()
        val bob = person()
        val dave = person()
        val meghna = (1..3).map { submitted(alice, "Meghna loan $it", bob) }
        val padma = submitted(alice, "Padma rate card", bob)
        (meghna + padma).forEach {
            post("/api/v1/memos/$it/shares", alice.session, """{"userId":"${dave.id}","reason":"For the file"}""")
        }
        assertThat(put("/api/v1/memos/${meghna[0]}/watch", dave.session, "{}", null)).hasStatusOk()

        // The bell: what the reader follows, and the authors, who always follow and get none.
        assertThat(ids(list(dave, """{"view":"ONGOING","watching":true}""").json())).containsExactly(meghna[0])
        assertThat(ids(list(dave, """{"view":"ONGOING","watching":false}""").json()))
            .containsExactlyInAnyOrder(meghna[1], meghna[2], padma)
        val followed = item(list(dave, """{"view":"ONGOING"}""").json(), meghna[0])
        assertThat(followed["watching"].asBoolean()).isTrue()
        assertThat(followed["authored"].asBoolean()).isFalse()
        val authored = item(list(alice, """{"view":"ONGOING"}""").json(), padma)
        assertThat(authored["watching"].asBoolean()).isTrue()
        assertThat(authored["authored"].asBoolean()).isTrue()

        // Words: in the subject, or the start of the reference.
        assertThat(list(dave, """{"view":"ONGOING","q":"  MEGHNA "}""").json()["total"].asInt()).isEqualTo(3)
        val reference = get(padma, alice.session).json()["reference"].asString()
        assertThat(ids(list(dave, """{"view":"ONGOING","q":"${reference.lowercase()}"}""").json())).containsExactly(padma)
        assertThat(ids(list(dave, """{"view":"ONGOING","types":["${UUID.randomUUID()}"]}""").json())).isEmpty()

        // Newest change first, by cursor; the total on the first page only.
        val first = list(dave, """{"view":"ONGOING","limit":3}""").json()
        assertThat(ids(first)).containsExactly(padma, meghna[2], meghna[1])
        assertThat(first["total"].asInt()).isEqualTo(4)
        val second = list(dave, """{"view":"ONGOING","limit":3,"cursor":"${first["nextCursor"].asString()}"}""").json()
        assertThat(ids(second)).containsExactly(meghna[0])
        assertThat(second.absent("total")).isTrue()
        assertThat(second.absent("nextCursor")).isTrue()
    }

    @Test
    fun `each invalid field is a 422 naming it, and the value is never echoed`() {
        val alice = person()

        fun refused(body: String): List<String> =
            list(alice, body).also { assertThat(it).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT) }.errors()

        assertThat(refused("""{"view":"ONGOING","statuses":["APPROVED"]}""")).containsExactly("statuses:NOT_ALLOWED")
        assertThat(refused("""{"view":"ONGOING","endedWithinDays":30}""")).containsExactly("endedWithinDays:NOT_ALLOWED")
        assertThat(refused("""{"view":"ENDED","endedWithinDays":0}""")).containsExactly("endedWithinDays:RANGE")
        assertThat(refused("""{"view":"DRAFTS","limit":101}""")).containsExactly("limit:RANGE")
        assertThat(refused("""{"view":"DRAFTS","cursor":"nonsense"}""")).containsExactly("cursor:INVALID")
        assertThat(refused("""{"view":"DRAFTS","q":"${"x".repeat(201)}"}""")).containsExactly("q:TOO_LONG")
        val unknown = list(alice, """{"view":"Secret words here"}""")
        assertThat(unknown.errors()).containsExactly("view:INVALID")
        assertThat(unknown.response.contentAsString).doesNotContain("Secret words")
    }

    private fun list(
        who: Person,
        body: String,
    ): MvcTestResult = post("/api/v1/inbox/memos/query", who.session, body)

    private fun ids(page: JsonNode): List<String> = page["items"].toList().map { it["id"].asString() }

    private fun item(
        page: JsonNode,
        id: String,
    ): JsonNode = page["items"].toList().single { it["id"].asString() == id }

    private fun draft(
        initiator: Person,
        subject: String,
    ): String {
        val body = """{"subject":"$subject","typeId":"${generalType(initiator.session)}","classificationId":"${levels()[0].id}"}"""
        return create(initiator.session, body).json()["id"].asString()
    }

    private fun submitted(
        initiator: Person,
        subject: String,
        approver: Person,
    ): String {
        val id = draft(initiator, subject)
        uploadDocument(id, initiator.session)
        route(id, initiator, approver)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    private fun task(
        memo: String,
        holder: Person,
    ): String = get(memo, holder.session).json()["myTask"]["id"].asString()
}
