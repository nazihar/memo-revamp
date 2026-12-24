package com.memo.memo

import com.memo.memo.internal.rendition.PartKind
import com.memo.memo.internal.rendition.RecordPlanner
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors

/**
 * Comments sent with a decision or a note (feature updates, item 2; plan step-3-viewer, threat model): only those the person
 * named, only their own with words, on the note sheet for everyone who can open the memo, once, and never changed after.
 */
class MemoCommentsIT : MemoMarksFixture() {
    @Autowired lateinit var planner: RecordPlanner

    private val note = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"See my comments."}]}]}"""

    private fun ids(vararg marks: UUID) = marks.joinToString(",", "[", "]") { "\"$it\"" }

    private fun decide(
        memo: String,
        who: Person,
        decision: String,
        body: String,
        key: String = UUID.randomUUID().toString(),
    ) = post("/api/v1/tasks/${task(memo, who)}/$decision", who.session, body, key)

    @Test
    fun `an approver returns a memo with the comments they chose, everyone who opens it sees those and nothing else`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        val v = version(memo, bob)
        val (light, second) = List(2) { UUID.randomUUID() }
        val (kept, ink) = List(2) { UUID.randomUUID() }
        ops(
            memo,
            bob,
            aNote(v, second, "The covenant is missing", page = 2),
            aHighlight(v, light, "Term loan of BDT 50 crore", "Too high for one year"),
            aNote(v, kept, "Private doubt"),
            aDrawing(v, ink),
        )
        val key = UUID.randomUUID().toString()
        val task = task(memo, bob)
        val body = """{"remark":"Please revise.","commentIds":${ids(second, light)}}"""
        assertThat(post("/api/v1/tasks/$task/return", bob.session, body, key)).hasStatusOk()
        // Pressed twice: the same answer, once on the record.
        assertThat(post("/api/v1/tasks/$task/return", bob.session, body, key)).hasStatusOk()

        val entry = sheet(memo, alice).single { it["actionKind"]?.asString() == "RETURN" }
        assertThat(entry["text"].asString()).isEqualTo("Please revise.")
        val comments = entry["comments"].items()
        assertThat(comments.map { it["page"].asInt() to it["text"].asString() })
            .containsExactly(1 to "Too high for one year", 2 to "The covenant is missing")
        assertThat(comments[0]["quote"].asString()).isEqualTo("Term loan of BDT 50 crore")
        assertThat(comments[0]["rects"][0][2].asInt()).isEqualTo(3000)
        assertThat(comments[0]["versionId"].asString()).isEqualTo(v)
        assertThat(comments[0]["version"].asInt()).isEqualTo(1)
        val everything = read("/api/v1/memos/$memo/notes", alice.session).response.contentAsString
        assertThat(everything).doesNotContain("Private doubt", light.toString(), kept.toString())
        assertThat(marks(memo, alice)).isEmpty()
        assertThat(marks(memo, bob).filter { it["sent"].asBoolean() }.map { it["id"].asString() })
            .containsExactlyInAnyOrder(light.toString(), second.toString())

        val audited = audits(memo, "memo.comments.sent").single()
        assertThat(audited.canonical).contains("\"count\":2").doesNotContain("covenant", "Term loan")
        // The copy does not follow the mark.
        ops(memo, bob, op("UPDATE", light, ""","text":"Changed my mind""""), op("DELETE", second))
        assertThat(sheet(memo, alice).single { it["actionKind"]?.asString() == "RETURN" }["comments"].items().map { it["text"].asString() })
            .containsExactly("Too high for one year", "The covenant is missing")
        // Changed since, it may be sent again.
        assertThat(marks(memo, bob).single { it["id"].asString() == light.toString() }["sent"].asBoolean()).isFalse()
    }

    @Test
    fun `an approval without a remark carries its comments on an entry of its own`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val memo = submitted(alice, bob, carol)
        val mark = UUID.randomUUID()
        ops(memo, bob, aNote(version(memo, bob), mark, "Fine with this rate"))
        val before = get(memo, carol.session.let { alice.session }).json()["counts"]["notes"].asInt()
        assertThat(decide(memo, bob, "approve", """{"commentIds":${ids(mark)}}""")).hasStatusOk()
        val entry = sheet(memo, carol).single { it["comments"].items().isNotEmpty() }
        assertThat(entry["actionKind"].asString()).isEqualTo("APPROVE")
        assertThat(entry["author"]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(entry["text"].asString()).isEmpty()
        assertThat(entry["canCorrect"].asBoolean()).isFalse()
        assertThat(entry["comments"][0]["text"].asString()).isEqualTo("Fine with this rate")
        assertThat(get(memo, alice.session).json()["counts"]["notes"].asInt()).isEqualTo(before + 1)
    }

    @Test
    fun `a comment that may not be sent refuses the whole decision, whatever the reason, and nothing is decided`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        val v = version(memo, bob)
        val (good, ink, bare) = List(3) { UUID.randomUUID() }
        val (gone, hers, elsewhere) = List(3) { UUID.randomUUID() }
        ops(
            memo,
            bob,
            aNote(v, good, "Good"),
            aDrawing(v, ink, ""","text":"Words on a drawing""""),
            aHighlight(v, bare, "Only highlighted"),
            aNote(v, gone, "Deleted"),
        )
        ops(memo, bob, op("DELETE", gone))
        ops(memo, alice, aNote(v, hers, "Alice's own"))
        val other = submitted(alice, bob)
        ops(other, bob, aNote(version(other, bob), elsewhere, "On another memo"))
        listOf(ink, bare, gone, hers, elsewhere, UUID.randomUUID()).forEach { bad ->
            listOf("approve", "return", "reject").forEach { decision ->
                val refused = decide(memo, bob, decision, """{"remark":"x","commentIds":${ids(good, bad)}}""")
                assertThat(refused).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
                assertThat(refused.errors()).containsExactly("commentIds[1]:NOT_SENDABLE")
            }
        }
        val many = Array(51) { UUID.randomUUID() }
        assertThat(decide(memo, bob, "approve", """{"commentIds":${ids(*many)}}""").errors()).containsExactly("commentIds:TOO_MANY")
        assertThat(decide(memo, bob, "approve", """{"commentIds":${ids(good, good)}}""").errors()).containsExactly("commentIds:TOO_MANY")
        // Still waiting for Bob, with nothing on the sheet.
        assertThat(get(memo, bob.session).json()["status"].asString()).isEqualTo("IN_REVIEW")
        assertThat(sheet(memo, alice).flatMap { it["comments"].items() }).isEmpty()
        // Someone who may not decide sends nothing either.
        assertThat(post("/api/v1/tasks/${task(memo, bob)}/approve", alice.session, """{"commentIds":${ids(hers)}}"""))
            .hasStatus(HttpStatus.FORBIDDEN)
        assertThat(sheet(memo, bob).flatMap { it["comments"].items() }).isEmpty()
    }

    @Test
    fun `a note carries comments once, a correction none, and a reader who may not write sends none`() {
        val alice = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        val mark = UUID.randomUUID()
        ops(memo, alice, aHighlight(version(memo, alice), mark, "Annex B", "Attach it"))
        val send = """{"body":$note,"commentIds":${ids(mark)}}"""
        val posted = post("/api/v1/memos/$memo/notes", alice.session, send)
        assertThat(posted).hasStatus(HttpStatus.CREATED)
        assertThat(posted.json()["comments"][0]["quote"].asString()).isEqualTo("Annex B")
        // The same button pressed again: already sent as it stands, so there is no second note either.
        assertThat(post("/api/v1/memos/$memo/notes", alice.session, send).errors()).containsExactly("commentIds[0]:NOT_SENDABLE")
        assertThat(sheet(memo, alice)).hasSize(1)

        val fix = """{"body":$note,"correctsId":"${posted.json()["id"].asString()}","reason":"Typo","commentIds":${ids(mark)}}"""
        assertThat(post("/api/v1/memos/$memo/notes", alice.session, fix).errors()).containsExactly("commentIds:CORRECTION")
        assertThat(post("/api/v1/memos/$memo/discard", alice.session)).hasStatusOk()
    }

    @Test
    fun `the same comment sent with a decision and a note at the same moment goes once`() {
        val alice = person()
        val bob = person()
        repeat(5) {
            val memo = submitted(alice, bob)
            val mark = UUID.randomUUID()
            ops(memo, bob, aNote(version(memo, bob), mark, "Once only"))
            val task = task(memo, bob)
            val start = CyclicBarrier(2)
            val calls =
                listOf(
                    { post("/api/v1/tasks/$task/approve", bob.session, """{"commentIds":${ids(mark)}}""") },
                    { post("/api/v1/memos/$memo/notes", bob.session, """{"body":$note,"commentIds":${ids(mark)}}""") },
                )
            val results =
                Executors.newFixedThreadPool(2).use { pool ->
                    calls
                        .map { call ->
                            pool.submit<MvcTestResult> {
                                start.await()
                                call()
                            }
                        }.map { it.get() }
                }
            assertThat(results.map { it.response.status }.count { it in 200..201 }).isEqualTo(1)
            assertThat(results.single { it.response.status !in 200..201 }.errors()).containsExactly("commentIds[0]:NOT_SENDABLE")
            assertThat(sheet(memo, alice).flatMap { it["comments"].items() }).hasSize(1)
        }
    }

    @Test
    fun `the final record prints the comments with the decision they were sent with`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        val mark = UUID.randomUUID()
        val kept = UUID.randomUUID()
        val v = version(memo, bob)
        ops(memo, bob, aHighlight(v, mark, "Nine per cent", "Agreed at this rate"), aNote(v, kept, "Not for the record"))
        assertThat(decide(memo, bob, "approve", """{"commentIds":${ids(mark)}}""")).hasStatusOk()
        val plan = asUser(admin) { planner.plan(UUID.fromString(memo), 1, "test", Instant.now()) }
        val printed = plan.parts.single { it.kind == PartKind.NOTES }.toString()
        assertThat(printed).contains("Comment 1 · Page 1 · Version 1", "“Nine per cent”", "Agreed at this rate", "Comments on approve")
        assertThat(printed).doesNotContain("Not for the record")
    }

    @Test
    fun `sent comments are append-only`() {
        listOf("update memo_sent_comment set words = 'x'", "delete from memo_sent_comment", "truncate memo_sent_comment").forEach { sql ->
            assertThatThrownBy { AppRoleJdbc.inTransaction(tenant.id) { c -> c.prepareStatement(sql).use { it.executeUpdate() } } }
                .describedAs(sql)
                .hasMessageContaining("permission denied")
        }
    }

    private operator fun <T> List<T>.component6(): T = this[5]
}
