package com.memo.memo

import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode

/**
 * "Changed since the return" (redesign E11 T1, design §3.1 item 15): while a memo is returned, `changedSinceReturn` says
 * whether its initiator changed the details, the approvers or the interests after the latest return. Copies and uploads
 * do not count (the page tells them by their own times), an edit before the return does not count, and the field is
 * absent unless the memo is RETURNED. Another tenant reads none of it.
 */
class MemoReturnEditsIT : MemoIntegrationTest() {
    @Test
    fun `copies and a new upload leave it false, and editing the details makes it true`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val id = returned(alice, bob)
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isFalse()

        val copies =
            mvc.sendJson(
                HttpMethod.PUT,
                tenant,
                "/api/v1/memos/$id/copies",
                alice.session,
                """{"copies":[{"kind":"USER","id":"${carol.id}"}]}""",
                mapOf("If-Match" to "\"${view(id, alice)["version"].asLong()}\""),
            )
        assertThat(copies).hasStatusOk()
        assertThat(uploadDocument(id, alice.session)).hasStatus(HttpStatus.CREATED)
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isFalse()

        val before = view(id, alice)
        val type = before["type"]["id"].asString()
        val edit = """{"subject":"Facility, revised","typeId":"$type"}"""
        assertThat(put("/api/v1/memos/$id", alice.session, edit, before["version"].asLong())).hasStatusOk()
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isTrue()
        // Every reader of the memo sees the same.
        assertThat(view(id, bob)["changedSinceReturn"].asBoolean()).isTrue()
    }

    @Test
    fun `adding or moving an approver after the return makes it true`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val id = returned(alice, bob)
        assertThat(route(id, alice, carol, bob)).hasStatusOk()
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isTrue()
    }

    @Test
    fun `listing an interested person after the return makes it true`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val id = returned(alice, bob)
        assertThat(post("/api/v1/memos/$id/interests", alice.session, """{"userId":"${carol.id}","reason":"Beneficiary"}"""))
            .hasStatusOk()
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isTrue()
    }

    @Test
    fun `it is absent unless the memo is returned, an edit before the return does not count, and each return starts again`() {
        val alice = person()
        val bob = person()
        val id = aDraft(alice)
        val draft = view(id, alice)
        val edit = """{"subject":"Edited draft","typeId":"${draft["type"]["id"].asString()}"}"""
        assertThat(put("/api/v1/memos/$id", alice.session, edit, draft["version"].asLong())).hasStatusOk()
        assertThat(view(id, alice).has("changedSinceReturn")).isFalse()

        uploadDocument(id, alice.session)
        route(id, alice, bob)
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        assertThat(view(id, alice).has("changedSinceReturn")).isFalse()
        sendBack(id, bob)
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isFalse()

        val carol = person()
        assertThat(route(id, alice, carol)).hasStatusOk()
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isTrue()
        assertThat(post("/api/v1/memos/$id/resubmit", alice.session)).hasStatusOk()
        assertThat(view(id, alice).has("changedSinceReturn")).isFalse()
        sendBack(id, carol)
        assertThat(view(id, alice)["changedSinceReturn"].asBoolean()).isFalse()
    }

    @Test
    fun `another tenant reads none of a returned memo`() {
        val alice = person()
        val bob = person()
        val id = returned(alice, bob)
        val other = registry.aTestTenant(transactions, settings, "returnb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, intruder.email, password)
        val read =
            mvc
                .get()
                .uri("/api/v1/memos/$id")
                .with(onHost(other.slug))
                .cookie(session)
                .exchange()
        assertThat(read).hasStatus(HttpStatus.NOT_FOUND)
    }

    private fun view(
        id: String,
        who: Person,
    ): JsonNode = get(id, who.session).json()

    /** A memo of [initiator], submitted to [approver] and returned by them. */
    private fun returned(
        initiator: Person,
        approver: Person,
    ): String {
        val id = aDraft(initiator)
        assertThat(uploadDocument(id, initiator.session)).hasStatus(HttpStatus.CREATED)
        assertThat(route(id, initiator, approver)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        sendBack(id, approver)
        return id
    }

    private fun sendBack(
        id: String,
        approver: Person,
    ) {
        val task = view(id, approver)["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/return", approver.session, """{"remark":"Add the valuation"}""")).hasStatusOk()
        assertThat(view(id, approver)["status"].asString()).isEqualTo("RETURNED")
    }
}
