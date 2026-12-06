package com.memo.memo

import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.sql.SQLException
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * A correction's reason as a field of its own (E05 T16's follow-up, `V22`): required on a correction, refused on a
 * comment, at most 500 characters; stored with the entry and shown to the memo's readers on `NoteEntryView`; never
 * changed afterwards; and invisible to another tenant. Search finds a correction by its reason (redesign E11 T1).
 */
class NoteReasonIT : MemoIntegrationTest() {
    @Test
    fun `search finds a correction by its reason, with the snippet from it, for readers of the memo only`() {
        val alice = person()
        val bob = person()
        val memo = shared(alice, bob)
        val first = comment(memo, alice, "Annex B attached.")
        assertThat(
            post(memo, alice, doc("Annex B and C attached."), correctsId = first, reason = "wrong limit"),
        ).hasStatus(HttpStatus.CREATED)

        val found = post("/api/v1/search", bob.session, """{"q":"wrong limit"}""").json()["results"]
        assertThat(found.size()).describedAs(found.toString()).isEqualTo(1)
        assertThat(found[0]["memoId"].asString()).isEqualTo(memo)
        assertThat(found[0]["foundIn"]["kind"].asString()).isEqualTo("NOTE")
        val snippet = found[0]["snippet"].toList()
        assertThat(snippet.filter { it["match"].asBoolean() }.map { it["text"].asString().lowercase() }).contains("wrong", "limit")

        assertThat(post("/api/v1/search", person().session, """{"q":"wrong limit"}""").json()["results"].size()).isZero()
    }

    @Test
    fun `a correction carries its reason, apart from its body, and every reader of the memo sees it`() {
        val alice = person()
        val bob = person()
        val memo = shared(alice, bob)
        val first = comment(memo, alice, "Annex B attached.")

        val correction = post(memo, alice, doc("Annex B and C attached."), correctsId = first, reason = "  Annex C was missing  ")
        assertThat(correction).hasStatus(HttpStatus.CREATED)
        val entry = correction.json()
        assertThat(entry["kind"].asString()).isEqualTo("CORRECTION")
        assertThat(entry["reason"].asString()).isEqualTo("Annex C was missing")
        // The body is the corrected note alone: the reason is no longer a paragraph of it.
        assertThat(entry["text"].asString()).isEqualTo("Annex B and C attached.")

        val seen = entries(memo, bob)
        assertThat(seen.single { it["id"].asString() == entry["id"].asString() }["reason"].asString()).isEqualTo("Annex C was missing")
        assertThat(seen.single { it["id"].asString() == first }.absent("reason")).isTrue()
        // Someone who cannot read the memo cannot read its note sheet either.
        assertThat(read("/api/v1/memos/$memo/notes", person().session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `a correction without a reason, a comment with one and a reason too long are refused, and nothing is written`() {
        val alice = person()
        val memo = aDraft(alice)
        val first = comment(memo, alice, "Annex B attached.")

        assertThat(post(memo, alice, doc("Fixed."), correctsId = first).errors()).containsExactly("reason:REQUIRED")
        assertThat(post(memo, alice, doc("Fixed."), correctsId = first, reason = "   ").errors()).containsExactly("reason:REQUIRED")
        assertThat(post(memo, alice, doc("A comment."), reason = "Why").errors()).containsExactly("reason:CORRECTION_ONLY")
        assertThat(post(memo, alice, doc("Fixed."), correctsId = first, reason = "x".repeat(501)).errors())
            .containsExactly("reason:TOO_LONG")
        assertThat(post(memo, alice, doc("Fixed."), correctsId = first, reason = "x".repeat(500))).hasStatus(HttpStatus.CREATED)
        assertThat(entries(memo, alice).map { it["kind"].asString() }).containsExactly("COMMENT", "CORRECTION")
        // A blank reason on a comment counts as none.
        assertThat(post(memo, alice, doc("Another comment."), reason = " ")).hasStatus(HttpStatus.CREATED)
    }

    @Test
    fun `the reason is written once with the entry, and only a correction has one`() {
        val alice = person()
        val memo = aDraft(alice)
        val first = comment(memo, alice, "Annex B attached.")
        val correction = post(memo, alice, doc("Fixed."), correctsId = first, reason = "Typo").json()["id"].asString()

        val changed =
            runCatching {
                AppRoleJdbc.inTransaction(tenant.id) { c ->
                    c.update("update memo_note set reason = 'Something else' where id = ?", UUID.fromString(correction))
                }
            }
        assertThat(changed.exceptionOrNull()).isInstanceOf(SQLException::class.java)
        val onComment =
            runCatching {
                AppRoleJdbc.inTransaction(tenant.id) { c ->
                    c.update(
                        """
                        insert into memo_note
                            (id, tenant_id, memo_id, round, kind, author_id, body, body_schema, body_text, created_at, reason)
                        values (?, ?, ?, 1, 'COMMENT', ?, '{"type":"doc","content":[]}'::jsonb, 1, 'x', ?, 'Why')
                        """,
                        UUID.randomUUID(),
                        tenant.id.value,
                        UUID.fromString(memo),
                        alice.id,
                        OffsetDateTime.now(ZoneOffset.UTC),
                    )
                }
            }
        assertThat(onComment.exceptionOrNull()).isInstanceOf(SQLException::class.java).hasMessageContaining("memo_note_reason_check")
        assertThat(entries(memo, alice).single { it["id"].asString() == correction }["reason"].asString()).isEqualTo("Typo")
    }

    @Test
    fun `another tenant neither reads the reason nor the note sheet`() {
        val alice = person()
        val memo = aDraft(alice)
        val first = comment(memo, alice, "Annex B attached.")
        val correction = post(memo, alice, doc("Fixed."), correctsId = first, reason = "Typo").json()["id"].asString()

        val other = registry.aTestTenant(transactions, settings, "reasonb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, intruder.email, password)
        val sheet =
            mvc
                .get()
                .uri("/api/v1/memos/$memo/notes")
                .with(onHost(other.slug))
                .cookie(session)
                .exchange()
        assertThat(sheet).hasStatus(HttpStatus.NOT_FOUND)
        AppRoleJdbc.inTransaction(other.id) { c ->
            assertThat(c.long("select count(*) from memo_note where id = ?", UUID.fromString(correction))).isZero()
            assertThat(c.long("select count(*) from memo_note where reason is not null and tenant_id = ?", tenant.id.value)).isZero()
        }
    }

    /** A draft of [initiator] shared with [reader], so the reader may read its note sheet. */
    private fun shared(
        initiator: Person,
        reader: Person,
    ): String {
        val memo = aDraft(initiator)
        val share = """{"userId":"${reader.id}","reason":"Review"}"""
        assertThat(post("/api/v1/memos/$memo/shares", initiator.session, share)).hasStatus2xxSuccessful()
        return memo
    }

    private fun comment(
        memo: String,
        who: Person,
        text: String,
    ): String = post(memo, who, doc(text)).also { assertThat(it).hasStatus(HttpStatus.CREATED) }.json()["id"].asString()

    private fun post(
        memo: String,
        who: Person,
        body: String,
        correctsId: String? = null,
        reason: String? = null,
    ): MvcTestResult {
        val corrects = correctsId?.let { ""","correctsId":"$it"""" }.orEmpty()
        val why = reason?.let { ""","reason":"$it"""" }.orEmpty()
        return post("/api/v1/memos/$memo/notes", who.session, """{"body":$body$corrects$why}""")
    }

    private fun entries(
        memo: String,
        who: Person,
    ): List<JsonNode> = read("/api/v1/memos/$memo/notes", who.session).json()["entries"].toList()

    private fun doc(text: String) = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"$text"}]}]}"""
}
