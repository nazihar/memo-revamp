package com.memo.signature

import com.memo.forum.ForumRole
import com.memo.forum.SigningPolicy
import com.memo.forum.SigningRole
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import com.memo.signature.internal.SignatureNotificationContexts
import com.memo.testsupport.Person
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.util.UUID

/**
 * The recusal leak suite's signature surfaces (ADR-0062, ADR-0077; test plan T3 "Leak suite"; registered in
 * `PaperSurfaceRegistry.signatures`): the request view, a document's requests, "my signatures", the signature notices'
 * second line, and (T4) the signed document and its check. A secretary and a member recused from the loan read
 * neither the full record nor the loan's extract: every surface is 404 (the same as for nothing) or empty for them, with no
 * canary of the loan anywhere; asking for, cancelling, signing, naming a signer or checking is 404 too.
 */
class SignatureLeakIT : SignatureRequestsFixture() {
    @Autowired lateinit var contexts: SignatureNotificationContexts

    @Test
    fun `no signature surface answers a recused secretary or a recused member, and none shows a canary`() {
        signingOn()
        val second = person()
        seat(second, ForumRole.SECRETARY)
        val r = minutes(SigningPolicy(extracts = listOf(SigningRole.ISSUER, SigningRole.CHAIR)), director, second)
        val m = r.meeting.id
        val subjects = listOf(MINUTES_RECORD to record(m), RESOLUTION_EXTRACT to extract(r.items.first().item))
        val requests = subjects.map { (kind, id) -> requestOf(kind, id)["id"].asString() }

        // Those who may read them see the requests (the probes below are not empty by accident).
        subjects.forEach { (kind, id) -> assertThat(requestsOf(kind, id, chair)).hasStatusOk() }
        assertThat(notices(chair, "SIGNATURE_REQUESTED")).isNotEmpty()
        requests.forEach { assertThat(head("/api/v1/signatures/requests/$it/document", chair)).hasStatusOk() }

        listOf(second, director).forEach { recused ->
            subjects.zip(requests).forEach { (subject, request) ->
                val (kind, id) = subject
                assertThat(read("/api/v1/signatures/requests/$request", recused.session)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(requestsOf(kind, id, recused)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(openByHand(kind, id, recused)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(cancel(request, recused, 0)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(read("/api/v1/signatures/requests/$request/document", recused.session)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(head("/api/v1/signatures/requests/$request/document", recused)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(post("/api/v1/signatures/requests/$request/check", recused.session)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(signAs(request, recused)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(nameAs(request, recused)).hasStatus(HttpStatus.NOT_FOUND)
                assertThat(secondLine(recused, request)).describedAs("the notices' second line").isEmpty()
            }
            val mine = read("/api/v1/me/signatures", recused.session)
            assertThat(mine).hasStatusOk()
            assertThat(mine.json()["items"].size()).isZero()
            val notices = read("/api/v1/me/notifications", recused.session).response.contentAsString
            assertThat(notices).doesNotContain("SIGNATURE_REQUESTED", *CANARIES.toTypedArray())
        }

        // The signers' own reads carry no canary either: ids, roles, labels and the meeting's name only.
        listOf(chair, secretary, vice).forEach { signer ->
            requests.forEach {
                assertThat(
                    read("/api/v1/signatures/requests/$it", signer.session).response.contentAsString,
                ).doesNotContain(*CANARIES.toTypedArray())
            }
            assertThat(read("/api/v1/me/signatures", signer.session).response.contentAsString).doesNotContain(*CANARIES.toTypedArray())
            assertThat(read("/api/v1/me/notifications", signer.session).response.contentAsString).doesNotContain(*CANARIES.toTypedArray())
        }
    }

    private fun head(
        uri: String,
        by: Person,
    ) = mvc
        .head()
        .uri(uri)
        .with(com.memo.testsupport.onHost(tenant.slug))
        .cookie(by.session)
        .exchange()

    /** `POST …/sign` by [by] for the request's first slot, at its version and head as the chair reads them. */
    private fun signAs(
        request: String,
        by: Person,
    ): MvcTestResult {
        val seen = read("/api/v1/signatures/requests/$request", chair.session).json()
        return mvc.sendJson(
            HttpMethod.POST,
            tenant,
            "/api/v1/signatures/requests/$request/sign",
            by.session,
            """{"slotId":"${seen["slots"][0]["id"].asString()}","expectedHeadSha256":"${seen["head"]["sha256"].asString()}"}""",
            mapOf("Idempotency-Key" to UUID.randomUUID().toString(), "If-Match" to "\"${seen["version"].asLong()}\""),
        )
    }

    /** `POST …/slots/{slotId}/signer` by [by], naming themself for the request's first slot. */
    private fun nameAs(
        request: String,
        by: Person,
    ): MvcTestResult {
        val slot = read("/api/v1/signatures/requests/$request", chair.session).json()["slots"][0]["id"].asString()
        return post("/api/v1/signatures/requests/$request/slots/$slot/signer", by.session, """{"userId":"${by.id}"}""")
    }

    /** The second line [person] would read on a signature notice of [request] (as if they had been told). */
    private fun secondLine(
        person: Person,
        request: String,
    ) = NotificationKind.entries.filter { it in contexts.kinds }.flatMap { kind ->
        val ref = NotificationRef(UUID.randomUUID(), kind, mapOf("request" to request), "/meetings")
        asUser(person.account) { contexts.contexts(person.id, listOf(ref)) }.values
    }
}
