package com.memo.signature

import com.memo.forum.SigningPolicy
import com.memo.forum.SigningRole
import com.memo.jooq.tables.references.SIGNATURE
import com.memo.jooq.tables.references.SIGNATURE_REQUEST
import com.memo.signature.internal.CredentialRow
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.ageSessionFactors
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.jooq.JSONB
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import java.security.MessageDigest
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.HexFormat
import java.util.UUID

/**
 * Signature requests (Phase 5 E06 T3; test plan T3 `SignatureRequestsIT`, design E06 §1.2, §2, §3): opened on a READY
 * record version and extract while signing is on and the committee's policy lists roles, with the signers the minutes
 * module names; superseded by a newer record version; opened by hand and cancelled by a secretary; the views, "my
 * signatures" and the notices (ids only).
 */
class SignatureRequestsIT : SignatureRequestsFixture() {
    @Test
    fun `a READY record version opens its request, the confirmer named and a secretary's slot open, and version 2 supersedes it`() {
        signingOn()
        val r = minutes()
        val m = r.meeting.id
        val v1 = record(m)

        // The request: CHAIR named for the chair who confirmed, SECRETARY open to the secretaries; audited.
        val request = requestOf(MINUTES_RECORD, v1)
        val id = request["id"].asString()
        assertThat(request["state"].asString()).isEqualTo("OPEN")
        assertThat(request["subject"]["label"].asString()).startsWith("Minutes record v1, ")
        assertThat(slots(request)).containsExactly("CHAIR" to chair.id.toString(), "SECRETARY" to null)
        assertThat(slotStates(request)).containsOnly("WAITING")
        assertThat(request["head"]["revision"].asInt()).isZero()
        Audit.assertAudited(tenant.id, "signature.request.opened", id)
        assertThat(request.toString()).doesNotContain(*CANARIES.toTypedArray())

        assertTold(id, m)

        // Each viewer's part: a signer without a certificate, a reader who signs nothing.
        assertThat(mine(id, chair)).isEqualTo(Mine(slotOf(request, "CHAIR"), false, "NO_CERTIFICATE"))
        assertThat(mine(id, secretary)).isEqualTo(Mine(slotOf(request, "SECRETARY"), false, "NO_CERTIFICATE"))
        assertThat(mine(id, colleague)).isEqualTo(Mine(null, false, "NOT_A_SIGNER"))

        // My signatures: the named slots only, never a title.
        val chairs = read("/api/v1/me/signatures", chair.session).json()
        assertThat(chairs["items"].only()["slotId"].asString()).isEqualTo(slotOf(request, "CHAIR"))
        assertThat(chairs["items"][0]["meetingId"].asString()).isEqualTo(m.toString())
        assertThat(chairs.toString()).doesNotContain(*CANARIES.toTypedArray())
        assertThat(read("/api/v1/me/signatures", secretary.session).json()["items"].size()).isZero()

        // The recused member, someone outside and another tenant: 404, the same as for nothing.
        assertThat(read("/api/v1/signatures/requests/$id", director.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(requestsOf(MINUTES_RECORD, v1, director)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/signatures/requests/$id", outsider.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/signatures/requests/${UUID.randomUUID()}", secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(fromAnotherTenant("/api/v1/signatures/requests/$id")).hasStatus(HttpStatus.NOT_FOUND)

        // Asked again by hand: already open; the chair reads it but does not manage it.
        assertThat(openByHand(MINUTES_RECORD, v1, secretary).json()["reason"].asString()).isEqualTo("ALREADY_OPEN")
        assertThat(openByHand(MINUTES_RECORD, v1, chair).json()["reason"].asString()).isEqualTo("NOT_A_MANAGER")
        assertThat(openByHand(MINUTES_RECORD, v1, director)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(recordsOf(m).map { it["fullRecordSigned"].asBoolean() }).containsOnly(false)

        // A correction approved by the chair: version 2 opens its own request and supersedes version 1's.
        val v2 = corrected(m, r.items.first().item)
        val next = requestOf(MINUTES_RECORD, v2)
        val earlier = requestOf(MINUTES_RECORD, v1)
        assertThat(earlier["state"].asString()).isEqualTo("SUPERSEDED")
        assertThat(earlier["supersededBy"].asString()).isEqualTo(next["id"].asString())
        assertThat(slotStates(earlier)).containsOnly("VOID")
        assertThat(slots(next)).containsExactly("CHAIR" to chair.id.toString(), "SECRETARY" to null)
        Audit.assertAudited(tenant.id, "signature.request.superseded", id)
        assertThat(mine(id, chair).reason).isEqualTo("NOT_OPEN")
        assertThat(openByHand(MINUTES_RECORD, v1, secretary).json()["reason"].asString()).isEqualTo("NOT_READY")
        assertThat(read("/api/v1/me/signatures", chair.session).json()["items"].only()["requestId"].asString())
            .isEqualTo(next["id"].asString())
    }

    @Test
    fun `with signing off nothing opens, and switched on, a secretary asks by hand once and cancels with a reason`() {
        val m = minutes().meeting.id
        val v1 = record(m)
        assertThat(requestsOf(MINUTES_RECORD, v1, secretary).json().size()).isZero()
        assertThat(openByHand(MINUTES_RECORD, v1, secretary).json()["reason"].asString()).isEqualTo("SIGNING_OFF")

        // On: made before signing was switched on, so a secretary asks for it; a repeat with the same key is the same request.
        signingOn()
        val key = UUID.randomUUID().toString()
        val opened = openByHand(MINUTES_RECORD, v1, secretary, key)
        assertThat(opened).hasStatus(HttpStatus.CREATED)
        val id = opened.json()["id"].asString()
        assertThat(openByHand(MINUTES_RECORD, v1, secretary, key).json()["id"].asString()).isEqualTo(id)
        assertThat(requestsOf(MINUTES_RECORD, v1, secretary).json().size()).isEqualTo(1)
        Audit.assertAudited(tenant.id, "signature.request.opened", id, secretary.id.toString())
        assertThat(notices(secretary, "SIGNATURE_REQUESTED")).describedAs("the actor is not told of their own step").isEmpty()
        assertThat(notices(chair, "SIGNATURE_REQUESTED")).hasSize(1)

        // Cancel: the managers only, at the current version, with a reason of 1 to 500 characters.
        val version = opened.json()["version"].asLong()
        assertThat(cancel(id, chair, version).json()["reason"].asString()).isEqualTo("NOT_A_MANAGER")
        assertThat(cancel(id, director, version)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(cancel(id, secretary, version + 1)).hasStatus(HttpStatus.PRECONDITION_FAILED)
        assertThat(cancel(id, secretary, version, reason = "   ")).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        val cancelled = cancel(id, secretary, version)
        assertThat(cancelled).hasStatusOk()
        assertThat(cancelled.json()["state"].asString()).isEqualTo("CANCELLED")
        assertThat(cancelled.json()["cancelReason"].asString()).isEqualTo(REASON)
        assertThat(slotStates(cancelled.json())).containsOnly("VOID")
        val audited = Audit.assertAudited(tenant.id, "signature.request.cancelled", id, secretary.id.toString())
        assertThat(audited.canonical).contains(sha256(REASON)).doesNotContain(REASON)
        assertThat(cancel(id, secretary, cancelled.json()["version"].asLong()).json()["reason"].asString()).isEqualTo("NOT_OPEN")

        // Asked again after the cancel; the chair with a good certificate can sign, and no cancel while a signature is applied.
        val again = openByHand(MINUTES_RECORD, v1, secretary)
        assertThat(again).hasStatus(HttpStatus.CREATED)
        val second = again.json()["id"].asString()
        val credential = certified(chair)
        assertThat(mine(second, chair)).isEqualTo(Mine(slotOf(again.json(), "CHAIR"), true, null))
        applying(UUID.fromString(slotOf(again.json(), "CHAIR")), chair, credential)
        assertThat(mine(second, chair).reason).isEqualTo("BUSY")
        val busy = cancel(second, secretary, read("/api/v1/signatures/requests/$second", secretary.session).json()["version"].asLong())
        assertThat(busy.json()["reason"].asString()).isEqualTo("BUSY")

        // Once every signature is on, the record's versions say the full record is signed.
        complete(UUID.fromString(second))
        assertThat(recordsOf(m).single()["fullRecordSigned"].asBoolean()).isTrue()
        assertThat(recordsOf(m, director).single()["fullRecordSigned"].asBoolean()).isTrue()
    }

    @Test
    fun `a committee type that lists nobody signs nothing`() {
        signingOn()
        val r = minutes(SigningPolicy(minutes = emptyList(), extracts = emptyList()), approve = false)
        val extract = extract(r.items[1].item)
        assertThat(requestsOf(RESOLUTION_EXTRACT, extract, secretary).json().size()).isZero()
        assertThat(openByHand(RESOLUTION_EXTRACT, extract, secretary).json()["reason"].asString()).isEqualTo("NOTHING_TO_SIGN")
    }

    @Test
    fun `an extract is signed by its issuer and the chair, the vice-chair when the chair is recused from its item`() {
        signingOn()
        val r = minutes(SigningPolicy(extracts = listOf(SigningRole.ISSUER, SigningRole.CHAIR)), chair, approve = false)
        val (loan, renewal) = r.items

        val ofLoan = requestOf(RESOLUTION_EXTRACT, extract(loan.item))
        assertThat(slots(ofLoan)).containsExactly("ISSUER" to secretary.id.toString(), "CHAIR" to vice.id.toString())
        assertThat(ofLoan["subject"]["label"].asString()).startsWith("Extract ")
        assertThat(notices(vice, "SIGNATURE_REQUESTED").single()["params"]["role"].asString()).isEqualTo("CHAIR")
        assertThat(notices(secretary, "SIGNATURE_REQUESTED").single()["params"]["document"].asString()).isEqualTo(RESOLUTION_EXTRACT)
        assertThat(read("/api/v1/signatures/requests/${ofLoan["id"].asString()}", chair.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(notices(chair, "SIGNATURE_REQUESTED")).isEmpty()

        val ofRenewal = requestOf(RESOLUTION_EXTRACT, extract(renewal.item))
        assertThat(slots(ofRenewal)).containsExactly("ISSUER" to secretary.id.toString(), "CHAIR" to chair.id.toString())
        assertThat(mine(ofRenewal["id"].asString(), chair).reason).isEqualTo("NO_CERTIFICATE")
        val vices = read("/api/v1/me/signatures", vice.session).json()["items"]
        assertThat(vices.only()["role"].asString()).isEqualTo("CHAIR")
        assertThat(vices[0]["subject"]["kind"].asString()).isEqualTo(RESOLUTION_EXTRACT)
    }

    /** The chair and the secretary are told of request [id], with ids and codes only; the second line is the meeting's name. */
    private fun assertTold(
        id: String,
        m: UUID,
    ) {
        val told = notices(chair, "SIGNATURE_REQUESTED").single()
        assertThat(told["params"].propertyNames())
            .containsExactlyInAnyOrder("request", "document", "role", "committee", "date", "organisation", "link")
        assertThat(told["params"]["request"].asString()).isEqualTo(id)
        assertThat(told["params"]["role"].asString()).isEqualTo("CHAIR")
        assertThat(told["params"]["document"].asString()).isEqualTo(MINUTES_RECORD)
        assertThat(told["link"].asString()).isEqualTo("/meetings/$m/minutes")
        assertThat(told["context"]["meeting"].isString).isTrue()
        assertThat(told.toString()).doesNotContain(*CANARIES.toTypedArray())
        assertThat(notices(secretary, "SIGNATURE_REQUESTED").single()["params"]["role"].asString()).isEqualTo("SECRETARY")
        assertThat(notices(colleague, "SIGNATURE_REQUESTED")).isEmpty()
        assertThat(notices(director, "SIGNATURE_REQUESTED")).isEmpty()
    }

    private data class Mine(
        val slotId: String?,
        val canSign: Boolean,
        val reason: String?,
    )

    private fun mine(
        id: String,
        by: Person,
    ): Mine {
        val answer = read("/api/v1/signatures/requests/$id", by.session)
        assertThat(answer).hasStatusOk()
        val mine = answer.json()["mine"]
        return Mine(
            mine["slotId"]
                ?.takeUnless {
                    it.isNull
                }?.asString(),
            mine["canSign"].asBoolean(),
            mine["reason"]?.takeUnless { it.isNull }?.asString(),
        )
    }

    private fun slots(request: JsonNode): List<Pair<String, String?>> =
        (0 until request["slots"].size()).map { request["slots"][it] }.map {
            it["role"].asString() to it["signer"]?.takeUnless { s -> s.isNull }?.get("id")?.asString()
        }

    private fun slotStates(request: JsonNode): Set<String> =
        (0 until request["slots"].size())
            .map {
                request["slots"][it]["state"].asString()
            }.toSet()

    private fun slotOf(
        request: JsonNode,
        role: String,
    ): String = (0 until request["slots"].size()).map { request["slots"][it] }.single { it["role"].asString() == role }["id"].asString()

    private fun recordsOf(
        m: UUID,
        by: Person = secretary,
    ): List<JsonNode> = read("/api/v1/meetings/$m/minutes/records", by.session).json().let { all -> (0 until all.size()).map(all::get) }

    /** A correction of [item] proposed by the secretary and approved by the chair; record version 2 made; its id. */
    private fun corrected(
        m: UUID,
        item: UUID,
    ): UUID {
        val proposed =
            post(
                "/api/v1/meetings/$m/minutes/corrections",
                secretary.session,
                """{"itemId":"$item","text":"Corrected.","reason":"Misstated"}""",
            )
        assertThat(proposed).hasStatus(HttpStatus.CREATED)
        ageSessionFactors(chair.session, issuedAt = Instant.now())
        val decided =
            post(
                "/api/v1/meetings/$m/minutes/corrections/${proposed.json()["id"].asString()}/decide",
                chair.session,
                """{"decision":"APPROVE"}""",
            )
        assertThat(decided).hasStatusOk()
        return record(m, 2)
    }

    /** [slot] taken by [signer] with [credential] and being applied, as the signing job (T4) will write it. */
    private fun applying(
        slot: UUID,
        signer: Person,
        credential: CredentialRow,
    ) = transactions.inTenant(tenant.id) {
        val s = SIGNATURE
        tenantDsl
            .current()
            .update(s)
            .set(s.STATE, "APPLYING")
            .set(s.SIGNER_ID, signer.id)
            .set(s.CREDENTIAL_ID, credential.id)
            .set(s.CERTIFICATE_SHA256, credential.sha256)
            .set(s.AUTHORISED_AT, OffsetDateTime.now(ZoneOffset.UTC))
            .set(s.EVIDENCE, JSONB.valueOf("""{"stepUpAgeSeconds":30}"""))
            .set(s.EVIDENCE_SHA256, "b".repeat(64))
            .set(s.VERSION, s.VERSION.plus(1))
            .where(s.ID.eq(slot))
            .execute()
    }

    /** [request] COMPLETE, as the signing job (T4) will close it after the last signature. */
    private fun complete(request: UUID) =
        transactions.inTenant(tenant.id) {
            val q = SIGNATURE_REQUEST
            tenantDsl
                .current()
                .update(q)
                .set(q.STATE, "COMPLETE")
                .set(q.CLOSED_AT, OffsetDateTime.now(ZoneOffset.UTC))
                .set(q.VERSION, q.VERSION.plus(1))
                .where(q.ID.eq(request))
                .execute()
        }

    /** [uri] read by someone signed in to another tenant (on that tenant's host). */
    private fun fromAnotherTenant(uri: String): org.springframework.test.web.servlet.assertj.MvcTestResult {
        val other = registry.aTestTenant(transactions, settings, "other", mfaRequired = false)
        val password = aPassword()
        val account = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, account.email, password)
        return mvc
            .get()
            .uri(uri)
            .with(onHost(other.slug))
            .cookie(session)
            .exchange()
    }

    private fun sha256(text: String): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))
}
