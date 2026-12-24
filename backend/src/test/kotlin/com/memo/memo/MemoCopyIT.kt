package com.memo.memo

import com.memo.memo.internal.FieldType
import com.memo.memo.internal.MemoField
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.util.UUID

/**
 * "Use as a starting point" (owner's update 26): a new draft with an earlier memo's subject, details and approvers, and its
 * document when asked; who and what cannot come along is named, attachments never do, and only a readable memo that was
 * submitted can be started from.
 */
class MemoCopyIT : MemoAuthorFixture() {
    @Test
    fun `a new draft takes the subject, details, approvers and, when asked, the document`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val type = aType { it.copy(fields = listOf(text("vendor", "Vendor"))) }
        val source = send(aDraftOf(type, alice, "Office chairs", """{"vendor":"Acme"}"""), alice, bob, carol)
        assertThat(get(source, alice.session).json()["canCopy"].asBoolean()).isTrue()

        val plain = copy(source, alice)
        assertThat(plain).hasStatus(HttpStatus.CREATED)
        assertThat(plain.json()["documentCopied"].asBoolean()).isFalse()
        assertThat(plain.json()["approversLeftOut"].size() + plain.json()["detailsLeftOut"].size()).isZero()
        val draft = get(plain.json()["memoId"].asString(), alice.session).json()
        assertThat(draft["status"].asString()).isEqualTo("DRAFT")
        assertThat(draft["subject"].asString()).isEqualTo("Office chairs")
        assertThat(details(draft)).containsExactly("vendor" to "Acme")
        assertThat(draft["route"].size()).isEqualTo(2)
        assertThat(draft.absent("document")).isTrue()
        assertThat(draft["canCopy"].asBoolean()).isFalse()
        Audit.assertAudited(tenant.id, "memo.copied", draft["id"].asString(), alice.id.toString())

        val whole = copy(source, alice, """{"copyDocument":true}""").json()
        assertThat(whole["documentCopied"].asBoolean()).isTrue()
        val second = get(whole["memoId"].asString(), alice.session).json()
        assertThat(second["document"]["fileId"].asString())
            .isNotEqualTo(get(source, alice.session).json()["document"]["fileId"].asString())
        Audit.assertAudited(tenant.id, "memo.document.copied", source, alice.id.toString())
        assertThat(post("/api/v1/memos/${second["id"].asString()}/submit", alice.session)).hasStatusOk()
    }

    @Test
    fun `an approver starts from a memo too, and does not become an approver of their own`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val source = submitted(alice, bob, carol)
        val made = copy(source, bob).json()
        assertThat(names(made["approversLeftOut"])).isEmpty()
        val route = get(made["memoId"].asString(), bob.session).json()["route"]
        assertThat(route.size()).isEqualTo(1)
        assertThat(route[0].toString()).contains(carol.id.toString())
    }

    @Test
    fun `an approver who left and details the type no longer has are left out and named`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val type = aType { it.copy(fields = listOf(text("vendor", "Vendor"), text("branch", "Branch"))) }
        val source = send(aDraftOf(type, alice, "Chairs", """{"vendor":"Acme","branch":"Gulshan"}"""), alice, bob, carol)
        leaves(bob)
        publish(type) { it.copy(fields = listOf(text("vendor", "Vendor"))) }

        val made = copy(source, alice).json()
        assertThat(names(made["approversLeftOut"])).containsExactly(bob.account.displayName)
        assertThat(names(made["detailsLeftOut"])).containsExactly("Branch")
        val draft = get(made["memoId"].asString(), alice.session).json()
        assertThat(draft["route"].size()).isEqualTo(1)
        assertThat(details(draft)).containsExactly("vendor" to "Acme")
    }

    @Test
    fun `a type switched off is refused until another is chosen`() {
        val alice = person()
        val bob = person()
        val type = aType()
        val source = send(aDraftOf(type, alice), alice, bob)
        switchOff(type)

        val before = memos()
        val refused = copy(source, alice)
        assertThat(refused).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(refused.errors()).anyMatch { it.startsWith("typeId:") }
        assertThat(memos()).isEqualTo(before)
        val made = copy(source, alice, """{"typeId":"${generalType(alice.session)}"}""")
        assertThat(made).hasStatus(HttpStatus.CREATED)
        assertThat(get(made.json()["memoId"].asString(), alice.session).json()["route"].size()).isEqualTo(1)
    }

    @Test
    fun `a double click makes one draft, with one document`() {
        val alice = person()
        val source = submitted(alice, person())
        val before = memos()
        val key = UUID.randomUUID().toString()
        val first = copy(source, alice, """{"copyDocument":true}""", key).json()
        val again = copy(source, alice, """{"copyDocument":true}""", key).json()
        assertThat(again).isEqualTo(first)
        assertThat(memos()).isEqualTo(before + 1)
        assertThat(copy(source, alice, "{}", key).response.status).isIn(409, 422)
    }

    @Test
    fun `the new memo is never less confidential than the one it came from`() {
        val alice = person(clearance = 1)
        val source = submitted(alice, person(clearance = 1), rank = 1)
        val made = copy(source, alice).json()["memoId"].asString()
        assertThat(
            get(made, alice.session).json()["classification"]["id"].asString(),
        ).isEqualTo(levels()[1].id.toString())
    }

    @Test
    fun `a draft, a discarded memo, someone else's memo and another organisation's are not starting points`() {
        val alice = person()
        val draft = aDraft(alice)
        assertThat(copy(draft, alice)).hasStatus(HttpStatus.CONFLICT)
        post("/api/v1/memos/$draft/discard", alice.session)
        assertThat(copy(draft, alice)).hasStatus(HttpStatus.CONFLICT)
        val source = submitted(alice, person())
        assertThat(copy(source, person())).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(copy(source, aStrangerElsewhere())).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(copy(UUID.randomUUID().toString(), alice)).hasStatus(HttpStatus.NOT_FOUND)
    }

    private fun copy(
        source: String,
        who: Person,
        body: String = "{}",
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult = post("/api/v1/memos/$source/copy", who.session, body, key)

    private fun details(memo: JsonNode): List<Pair<String, String>> =
        memo["details"].toList().map { it["key"].asString() to it["value"].asString() }

    private fun text(
        key: String,
        label: String,
    ) = MemoField(key, label, type = FieldType.TEXT)

    private fun names(list: JsonNode): List<String> = list.toList().map { it.asString() }

    private fun memos(): Long = AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from memo") }
}
