package com.memo.memo

import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.memo.internal.MarkBatch
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * Private marks on a memo (feature updates, item 2; plan step-3-viewer, threat model): each reader has their own and nobody
 * else's, whatever their role; the newest change wins; a deleted mark keeps no words; limits; audit by counts only.
 */
class MemoMarksIT : MemoMarksFixture() {
    @Autowired lateinit var limiter: RateLimiter

    @Test
    fun `a reader makes, changes and deletes their marks, and a batch sent again changes nothing`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        val v = version(memo, bob)
        val (note, light, ink) = List(3) { UUID.randomUUID() }
        val batch = arrayOf(aNote(v, note, "Check the cover"), aHighlight(v, light, "Term loan"), aDrawing(v, ink))
        val made = ops(memo, bob, *batch)
        assertThat(made).hasStatusOk().hasHeader("Cache-Control", "no-store")
        assertThat(outcomes(made)).containsExactly("APPLIED", "APPLIED", "APPLIED")
        assertThat(outcomes(ops(memo, bob, *batch))).containsExactly("DUPLICATE", "DUPLICATE", "DUPLICATE")

        val listed = marks(memo, bob).associateBy { it["id"].asString() }
        assertThat(listed).hasSize(3)
        val shown = listed.getValue(note.toString())
        assertThat(shown["version"].asInt()).isEqualTo(1)
        assertThat(shown["body"]["text"].asString()).isEqualTo("Check the cover")
        assertThat(shown["sent"].asBoolean()).isFalse()
        assertThat(listed.getValue(light.toString())["body"]["quote"].asString()).isEqualTo("Term loan")

        val late = op("UPDATE", note, ""","text":"An older thought"""", at = 0)
        val changed = ops(memo, bob, op("UPDATE", note, ""","text":"Check the cover again","colour":"BLUE""""), late, op("DELETE", ink))
        assertThat(outcomes(changed)).containsExactly("APPLIED", "APPLIED", "APPLIED")
        val now = marks(memo, bob).associateBy { it["id"].asString() }
        assertThat(now.keys).containsExactlyInAnyOrder(note.toString(), light.toString())
        assertThat(now.getValue(note.toString())["body"]["text"].asString()).isEqualTo("Check the cover again")
        assertThat(now.getValue(note.toString())["colour"].asString()).isEqualTo("BLUE")
        // The deleted drawing keeps nothing, and a late change does not bring it back.
        ops(memo, bob, op("UPDATE", ink, ""","colour":"GREEN""""))
        assertThat(marks(memo, bob)).hasSize(2)
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select body from memo_mark where id = ?").use {
                it.setObject(1, ink)
                it.executeQuery().use { rs ->
                    assertThat(rs.next()).isTrue()
                    assertThat(rs.getString(1)).isNull()
                }
            }
        }
        val audited = audits(memo, "memo.marks.changed")
        assertThat(audited).hasSize(2)
        assertThat(audited.joinToString { it.canonical })
            .contains("kind.CREATE", "type.NOTE")
            .doesNotContain("Check the cover", "Term loan", note.toString())
    }

    @Test
    fun `nobody else sees a mark or that there is one, and nobody changes another's`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        val v = version(memo, bob)
        val mark = UUID.randomUUID()
        ops(memo, bob, aNote(v, mark, "Weak collateral, ask Risk"))

        // The initiator, an administrator given the memo, and the next readers: their own empty lists.
        post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${admin.id.value}","reason":"Review"}""")
        val carol = person()
        post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${carol.id}","reason":"Review"}""")
        listOf(alice, carol).forEach { reader -> assertThat(marks(memo, reader)).isEmpty() }
        // Another reader's change to it answers as for an id nobody has, and the same id is free for a mark of their own.
        assertThat(outcomes(ops(memo, carol, op("UPDATE", mark, ""","text":"x""""), op("DELETE", mark), op("DELETE", UUID.randomUUID()))))
            .containsExactly("REJECTED:UNKNOWN_ANNOTATION", "REJECTED:UNKNOWN_ANNOTATION", "REJECTED:UNKNOWN_ANNOTATION")
        assertThat(outcomes(ops(memo, carol, aNote(v, mark, "Mine")))).containsExactly("APPLIED")
        assertThat(marks(memo, bob).single()["body"]["text"].asString()).isEqualTo("Weak collateral, ask Risk")
        // Nothing of it anywhere else on the memo.
        val elsewhere =
            listOf("", "/notes", "/history", "/approvals", "/people")
                .map { read("/api/v1/memos/$memo$it", alice.session).response.contentAsString }
        assertThat(elsewhere).noneMatch { it.contains("Weak collateral") || it.contains(mark.toString()) }
        // Someone who cannot open the memo: 404 for both.
        val stranger = person()
        assertThat(read("/api/v1/memos/$memo/marks", stranger.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(ops(memo, stranger, aNote(v, UUID.randomUUID(), "x"))).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `another organisation reaches nothing, through the API or in the database, and rows are never deleted`() {
        val alice = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        val mark = UUID.randomUUID()
        ops(memo, alice, aNote(version(memo, alice), mark, "Ours"))
        val other = registry.aTestTenant(transactions, settings, "memomarks", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, intruder.email, password)
        val body = """{"ops":[${op("DELETE", mark)}]}"""
        assertThat(mvc.sendJson(HttpMethod.POST, other, "/api/v1/memos/$memo/marks/ops", session, body, emptyMap()))
            .hasStatus(HttpStatus.NOT_FOUND)
        AppRoleJdbc.inTransaction(other.id) { c ->
            c.prepareStatement("update memo_mark set colour = 'RED' where id = '$mark'").use { assertThat(it.executeUpdate()).isZero() }
        }
        assertThatThrownBy {
            AppRoleJdbc.inTransaction(tenant.id) { c -> c.prepareStatement("delete from memo_mark").use { it.executeUpdate() } }
        }.hasMessageContaining("permission denied")
    }

    @Test
    fun `a mark is made on a version of the memo's own document and comes back with access to the memo`() {
        val alice = person()
        val carol = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        val v1 = version(memo, alice)
        uploadDocument(memo, alice.session)
        val v2 = version(memo, alice)
        val other = aDraft(alice)
        uploadDocument(other, alice.session)
        val foreign = version(other, alice)
        val results =
            ops(
                memo,
                alice,
                aNote(v1, UUID.randomUUID(), "On the first"),
                aNote(v2, UUID.randomUUID(), "On the second"),
                aNote(foreign, UUID.randomUUID(), "Elsewhere"),
                aNote(v2, UUID.randomUUID(), "No such page", page = 0),
            )
        assertThat(outcomes(results)).containsExactly("APPLIED", "APPLIED", "REJECTED:VERSION", "REJECTED:PAGE_RANGE")
        assertThat(marks(memo, alice).map { it["version"].asInt() }).containsExactly(1, 2)

        val shared = post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${carol.id}","reason":"Review"}""")
        assertThat(shared).hasStatus2xxSuccessful()
        ops(memo, carol, aNote(v2, UUID.randomUUID(), "Carol's"))
        val share = read("/api/v1/memos/$memo/shares", alice.session).json()[0]["id"].asString()
        val removed = mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/memos/$memo/shares/$share", alice.session, "{}", emptyMap())
        assertThat(removed).hasStatus2xxSuccessful()
        assertThat(read("/api/v1/memos/$memo/marks", carol.session)).hasStatus(HttpStatus.NOT_FOUND)
        post("/api/v1/memos/$memo/shares", alice.session, """{"userId":"${carol.id}","reason":"Again"}""")
        assertThat(marks(memo, carol).single()["body"]["text"].asString()).isEqualTo("Carol's")
    }

    @Test
    fun `malformed and too many changes are refused`() {
        val alice = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        val v = version(memo, alice)
        val note = UUID.randomUUID()
        ops(memo, alice, aNote(v, note, "Kept"))
        val refused =
            ops(
                memo,
                alice,
                aNote(v, UUID.randomUUID(), "x".repeat(4_001)),
                aNote(v, note, "The same id again"),
                op("UPDATE", note),
                op("UPDATE", note, ""","page":2,"text":"Moved""""),
                op("UPDATE", note, ""","rects":[[1,1,1,1]]"""),
                op("DELETE", note, ""","text":"x""""),
                op("UPDATE", note, ""","text":"x"""", at = -1),
            )
        assertThat(outcomes(refused))
            .containsExactly("REJECTED:BODY", "REJECTED:OP_CONFLICT", *Array(5) { "REJECTED:BODY" })
        assertThat(ops(memo, alice).errors()).containsExactly("ops:BATCH")
        assertThat(ops(memo, alice, *Array(101) { op("DELETE", note) }).errors()).containsExactly("ops:BATCH")
        assertThat(ops(memo, alice, """{"kind":"SHARE"}""")).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)

        // The bytes one person may keep: a batch over them is refused whole.
        val points = (1..4_000).joinToString(",") { "9999,9999" }
        val big = {
            op(
                "CREATE",
                UUID.randomUUID(),
                ""","versionId":"$v","page":1,"type":"INK","colour":"RED","strokes":[{"width":20,"points":[$points]}]""",
            )
        }
        val quota = (1..60).map { big() }.chunked(20).map { ops(memo, alice, *it.toTypedArray()) }
        assertThat(quota.last().errors()).containsExactly("ops:QUOTA")

        // 120 batches a minute. The bucket refills a batch every half second, which a slow machine takes for one request:
        // emptied and asked again until the request comes first.
        val subject = "${tenant.id}:${alice.id}"
        val over =
            generateSequence {
                do {
                    val left = runCatching { limiter.consume(RateLimit.MEMO_MARK_OPS_PER_USER, subject) }.isSuccess
                } while (left)
                ops(memo, alice, op("DELETE", note)).response.status
            }.take(10)
        assertThat(over.any { it == HttpStatus.TOO_MANY_REQUESTS.value() }).isTrue()
        assertThat(MarkBatch.MAX_LIVE).isEqualTo(2_000)
    }
}
