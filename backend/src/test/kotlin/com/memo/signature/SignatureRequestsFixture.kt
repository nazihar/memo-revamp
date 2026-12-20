package com.memo.signature

import com.memo.forum.MinutesApproval
import com.memo.forum.SigningPolicy
import com.memo.minutes.MinutesFixture
import com.memo.minutes.internal.ExtractMaker
import com.memo.minutes.internal.MinutesRecordStore
import com.memo.minutes.internal.MinutesRecords
import com.memo.signature.internal.CredentialImport
import com.memo.signature.internal.CredentialRow
import com.memo.signature.internal.CredentialStore
import com.memo.signature.internal.SigningKeys
import com.memo.signature.internal.SoftwareCredentials
import com.memo.signature.internal.TrustAnchors
import com.memo.testsupport.Person
import com.memo.testsupport.SwitchableSignerCredentials
import com.memo.testsupport.ageSessionFactors
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/**
 * Signature requests on the Board Risk Committee's approved minutes and extracts (Phase 5 E06 T3): the committee type's
 * signing policy, signing switched on for one test ([SwitchableSignerCredentials], back to `none` after it), the minutes
 * approved with a recused member, the record and extracts made as their jobs would, and the request endpoints over HTTP.
 */
abstract class SignatureRequestsFixture : MinutesFixture() {
    @Autowired lateinit var switchable: SwitchableSignerCredentials

    @Autowired lateinit var credentialStore: CredentialStore

    @Autowired lateinit var signingKeys: SigningKeys

    @Autowired lateinit var trustAnchors: TrustAnchors

    @Autowired lateinit var credentialImport: CredentialImport

    @Autowired lateinit var records: MinutesRecords

    @Autowired lateinit var recordStore: MinutesRecordStore

    @Autowired lateinit var extracts: ExtractMaker

    /** Signing on: the `software` provider over this context's beans. */
    fun signingOn() = switchable.use(SoftwareCredentials(credentialStore, signingKeys, tenantDsl, transactions))

    @AfterEach
    fun signingBack() = switchable.reset()

    /** Publishes a version of the committee's type with [signing], the minutes approved by circulation. */
    fun committeeType(signing: SigningPolicy) {
        val type = asUser(admin) { forums.get(brc) }.typeId
        val draft = asUser(admin) { typeVersions.newDraft(type) }
        val minutes = draft.settings.minutes.copy(approval = MinutesApproval.BY_CIRCULATION, signing = signing)
        val saved = asUser(admin) { typeVersions.replace(type, draft.number, draft.revision, draft.settings.copy(minutes = minutes)) }
        asUser(admin) { typeVersions.submit(type, draft.number, saved.revision) }
        asUser(checker) { typeVersions.approve(type, draft.number, null) }
    }

    /**
     * A held meeting under [signing] whose first item (the loan, with canaries in its subject and notes) [recused] people
     * are recused from, both items approved; its minutes approved by circulation and confirmed by the chair when [approve].
     */
    fun minutes(
        signing: SigningPolicy = SigningPolicy(),
        vararg recused: Person = arrayOf(director),
        approve: Boolean = true,
    ): Running {
        committeeType(signing)
        val r =
            drafted(
                LOAN,
                "Facility renewal, Acme",
                before = { run -> recused.forEach { declare(it, run.meeting, run.items.first().item) } },
                decisions = { run ->
                    run.items.forEach { decide(run, it.item, APPROVED) }
                    notesOn(run, run.items.first().item, CANARY_NOTES)
                },
            )
        if (approve) {
            val m = r.meeting.id
            circulated(m)
            assertThat(step(m, "end-circulation", secretary, """{"reason":"Needed for the drawdown"}""")).hasStatusOk()
            assertThat(step(m, "confirm", chair)).hasStatusOk()
        }
        return r
    }

    /** Makes record [version] of [meetingId] as the job would; its id. */
    fun record(
        meetingId: UUID,
        version: Int = 1,
    ): UUID {
        asSystem { records.build(meetingId, version, last = true) }
        return checkNotNull(transactions.readInTenant(tenant.id) { recordStore.find(meetingId, version) }).id
    }

    /** The secretary issues an extract of [item]'s resolution (with a fresh step-up) and the job makes it; its id. */
    fun extract(
        item: UUID,
        by: Person = secretary,
    ): UUID {
        val rid = checkNotNull(transactions.readInTenant(tenant.id) { decisionsApi.ofItem(item) }?.resolutionId)
        ageSessionFactors(by.session, issuedAt = Instant.now())
        val issued = post("/api/v1/resolutions/$rid/extracts", by.session)
        assertThat(issued).describedAs(issued.response.contentAsString).hasStatus(HttpStatus.ACCEPTED)
        val id = UUID.fromString(issued.json()["id"].asString())
        asSystem { extracts.build(id, last = true) }
        return id
    }

    /** [subject]'s requests as [by] reads them. */
    fun requestsOf(
        kind: String,
        subject: UUID,
        by: Person,
    ): MvcTestResult = read("/api/v1/signatures/requests?subjectKind=$kind&subjectId=$subject", by.session)

    /** The single request of [subject], as the secretary reads it. */
    fun requestOf(
        kind: String,
        subject: UUID,
    ): JsonNode {
        val answer = requestsOf(kind, subject, secretary)
        assertThat(answer).hasStatusOk()
        return answer.json().only()
    }

    fun openByHand(
        kind: String,
        subject: UUID,
        by: Person,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult = post("/api/v1/signatures/requests", by.session, """{"subjectKind":"$kind","subjectId":"$subject"}""", key)

    fun cancel(
        id: String,
        by: Person,
        version: Long,
        reason: String = REASON,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult =
        mvc.sendJson(
            HttpMethod.POST,
            tenant,
            "/api/v1/signatures/requests/$id/cancel",
            by.session,
            """{"reason":"$reason"}""",
            mapOf("Idempotency-Key" to key, "If-Match" to "\"$version\""),
        )

    /** A certificate for [person] under a CA the tenant trusts (TEST), imported as their credential. */
    fun certified(person: Person): CredentialRow {
        val ca = LeafCa()
        val issued = ca.issue(person.account.email)
        return transactions.inTenant(tenant.id) {
            trustAnchors.add(ca.certificate, AnchorKind.TEST)
            credentialImport.import(person.id, issued.chain, issued.privateKey)
        }
    }

    /** The notices of [kind] [person] reads, newest first. */
    fun notices(
        person: Person,
        kind: String,
    ): List<JsonNode> =
        read("/api/v1/me/notifications", person.session)
            .json()["items"]
            .let { all -> (0 until all.size()).map(all::get) }
            .filter { it["kind"].asString() == kind }

    fun JsonNode.only(): JsonNode {
        assertThat(size()).describedAs(toString()).isEqualTo(1)
        return get(0)
    }

    companion object {
        const val MINUTES_RECORD = "MINUTES_RECORD"
        const val RESOLUTION_EXTRACT = "RESOLUTION_EXTRACT"
        const val LOAN = "CANARY-SUBJ Term loan, Delta Textiles"
        const val CANARY_NOTES = "CANARY-NT members challenged the borrower's sector outlook at length"
        const val REASON = "Sent to the wrong committee"
        val CANARIES = listOf("CANARY-SUBJ", "CANARY-NT", "Delta Textiles")
    }
}
