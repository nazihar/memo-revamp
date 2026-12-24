package com.memo.memo

import com.memo.autograph.SignedAs
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.files.RenditionKind
import com.memo.files.internal.RenditionScheduler
import com.memo.files.internal.RenditionWorker
import com.memo.identity.MfaSeeding
import com.memo.memo.internal.MemoApprovalStore
import com.memo.memo.internal.MemoApprovals
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypeLifecycle
import com.memo.memo.internal.MemoTypeSettings
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.RoutePolicy
import com.memo.memo.internal.rendition.MemoRenditionPurpose
import com.memo.memo.internal.rendition.MemoRenditionStore
import com.memo.memo.internal.rendition.MemoRenditions
import com.memo.memo.internal.rendition.PartKind
import com.memo.memo.internal.rendition.PdfaValidator
import com.memo.memo.internal.rendition.RecordBuilder
import com.memo.memo.internal.rendition.RenditionState
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.SignaturePngs
import com.memo.testsupport.aPassword
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.workflow.internal.DefinitionLifecycle
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.util.UUID

/**
 * Signatures on a memo (ADR-0084; the owner's update 11): the initiator alone chooses the places, only while they hold the
 * memo; approving places the approver's own signature or printed name; the memo type may require one; what was signed stays
 * as it was; an approval of an earlier version shows no picture; and the final record carries them, still PDF/A.
 */
class MemoSignaturesIT : MemoIntegrationTest() {
    @Autowired lateinit var renditions: MemoRenditions

    @Autowired internal lateinit var worker: RenditionWorker

    @Autowired internal lateinit var scheduling: RenditionScheduler

    @Autowired lateinit var renditionStore: MemoRenditionStore

    @Autowired lateinit var builder: RecordBuilder

    @Autowired lateinit var validator: PdfaValidator

    @Autowired lateinit var approvals: MemoApprovalStore

    @Autowired lateinit var types: MemoTypes

    @Autowired lateinit var lifecycle: MemoTypeLifecycle

    @Autowired lateinit var definitions: DefinitionLifecycle

    @Autowired lateinit var records: MemoApprovals

    @Autowired lateinit var mfaSeeding: MfaSeeding

    @BeforeEach
    fun jobsByHand() {
        renditions.jobs = false
        scheduling.jobs = false
    }

    @AfterEach
    fun jobsBack() {
        renditions.jobs = true
        scheduling.jobs = true
    }

    private fun rename(
        person: Person,
        name: String,
    ) = OwnerJdbc.connect { c ->
        c.autoCommit = false
        c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
            it.setString(1, tenant.id.value.toString())
            it.execute()
        }
        c.prepareStatement("update identity_user set display_name = ? where id = ?").use {
            it.setString(1, name)
            it.setObject(2, person.id)
            assertThat(it.executeUpdate()).isEqualTo(1)
        }
        c.commit()
    }

    private fun draft(
        alice: Person,
        vararg approvers: Person,
        type: UUID? = null,
    ): String {
        val id =
            if (type == null) {
                aDraft(alice)
            } else {
                create(alice.session, """{"subject":"Facility","typeId":"$type"}""").json()["id"].asString()
            }
        assertThat(uploadDocument(id, alice.session)).hasStatus(HttpStatus.CREATED)
        assertThat(route(id, alice, *approvers)).hasStatusOk()
        return id
    }

    /** The memo's signatures, its document's pages made here: a job could run in another test's context. */
    private fun signatures(
        id: String,
        by: Person,
    ): JsonNode {
        val view = read("/api/v1/memos/$id/signatures", by.session).json()
        if (view["ready"].asBoolean()) return view
        val version = UUID.fromString(view["documentVersionId"].asString())
        ActorContext.asSystem("files-rendition") { TenantContext.call(tenant.id) { worker.run(version, RenditionKind.PDF) } }
        return read("/api/v1/memos/$id/signatures", by.session).json().also { assertThat(it["ready"].asBoolean()).isTrue() }
    }

    private fun place(
        id: String,
        by: Person,
        vararg places: Triple<String, Double, Double>,
        version: String? = null,
        page: Int = 0,
    ): MvcTestResult {
        val on = version ?: signatures(id, by)["documentVersionId"].asString()
        val body = places.joinToString(",") { (slot, x, y) -> """{"slot":"$slot","page":$page,"x":$x,"y":$y}""" }
        return mvc.sendJson(
            HttpMethod.PUT,
            tenant,
            "/api/v1/memos/$id/signature-places",
            by.session,
            """{"documentVersionId":"$on","places":[$body]}""",
            emptyMap(),
        )
    }

    private fun act(
        id: String,
        by: Person,
        verb: String = "approve",
        body: String = "{}",
    ): MvcTestResult = post("/api/v1/tasks/${get(id, by.session).json()["myTask"]["id"].asString()}/$verb", by.session, body)

    /** Approves with the signature [by] is shown, or none. */
    private fun sign(
        id: String,
        by: Person,
    ): MvcTestResult {
        val shown = read("/api/v1/memos/$id/signing-preview", by.session).json()["signatureId"]
        return act(id, by, body = """{"signatureId":${shown ?: "null"}}""")
    }

    private fun submit(
        id: String,
        by: Person,
        verb: String = "submit",
    ) = assertThat(post("/api/v1/memos/$id/$verb", by.session)).hasStatusOk()

    private fun states(view: JsonNode) = view["signatures"].toList().map { it["state"].asString() }

    @Test
    fun `the initiator chooses each approver's place while they hold the memo, nobody else ever, and it is audited`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val id = draft(alice, bob, carol)
        val before = signatures(id, alice)
        assertThat(states(before)).containsExactly("PLANNED", "PLANNED")
        assertThat(before["signatures"].toList().map { it["slot"].asString() }).containsExactly("route:0", "route:1")
        assertThat(before["signatures"][0]["holders"][0]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(before["signatures"][0].absent("spot")).isTrue()

        val placed = place(id, alice, Triple("route:0", 0.1, 0.5), Triple("route:1", 0.6, 0.5))
        assertThat(placed).hasStatusOk()
        val spot = placed.json()["signatures"][1]["spot"]
        assertThat(spot["x"].asDouble()).isBetween(0.59, 0.61)
        assertThat(spot["width"].asDouble()).isPositive()
        Audit.assertAudited(tenant.id, "memo.signature_places.updated", id, alice.id.toString())
        val audited = Audit.entries(tenant.id).count { it.action == "memo.signature_places.updated" }
        assertThat(place(id, alice, Triple("route:0", 0.1, 0.5), Triple("route:1", 0.6, 0.5))).describedAs("again").hasStatusOk()
        assertThat(Audit.entries(tenant.id).count { it.action == "memo.signature_places.updated" }).isEqualTo(audited)

        // Refused: a signature the route has not, twice the same, off the document, another version, somebody else.
        assertThat(place(id, alice, Triple("route:7", 0.1, 0.5)).errors()).containsExactly("places[0].slot:unknown")
        val many = place(id, alice, Triple("route:0", 0.1, 0.5), Triple("route:1", 0.2, 0.5), Triple("route:0", 0.3, 0.5))
        assertThat(many.errors()).containsExactly("places:too_many")
        val twice = place(id, alice, Triple("route:0", 0.1, 0.5), Triple("route:0", 0.2, 0.5))
        assertThat(twice.errors()).containsExactly("places[1].slot:duplicate")
        assertThat(place(id, alice, Triple("route:0", 0.1, 0.5), page = 9).errors()).containsExactly("places[0].page:range")
        assertThat(place(id, alice, Triple("route:0", 1.5, 0.5)).errors()).containsExactly("places[0]:range")
        assertThat(place(id, alice, version = UUID.randomUUID().toString()).json()["reason"].asString()).isEqualTo("DOCUMENT_CHANGED")
        val version = before["documentVersionId"].asString()
        assertThat(place(id, bob, Triple("route:0", 0.3, 0.3), version = version)).hasStatus4xxClientError()

        submit(id, alice)
        assertThat(place(id, alice, Triple("route:0", 0.3, 0.3), version = version).json()["reason"].asString()).isEqualTo("WRONG_STATE")
        val byApprover = place(id, bob, Triple("route:0", 0.3, 0.3), version = version)
        assertThat(byApprover).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(states(signatures(id, bob))).containsExactly("WAITING", "WAITING")
    }

    @Test
    fun `a place stays with its step when the route is reordered, and an edge place is kept inside the page`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val id = draft(alice, bob, carol)
        assertThat(place(id, alice, Triple("route:0", 0.99, 0.99))).hasStatusOk()
        val changes = { Audit.entries(tenant.id).count { it.action == "memo.signature_places.updated" } }
        val before = changes()
        assertThat(route(id, alice, carol, bob)).hasStatusOk()
        assertThat(changes()).describedAs("the place moved with its step").isEqualTo(before + 1)
        val rows = signatures(id, alice)["signatures"]
        assertThat(rows[0].absent("spot")).isTrue()
        assertThat(rows[1]["holders"][0]["id"].asString()).isEqualTo(bob.id.toString())
        val spot = rows[1]["spot"]
        assertThat(spot["x"].asDouble() + spot["width"].asDouble()).isLessThanOrEqualTo(1.0001)
        assertThat(spot["y"].asDouble() + spot["height"].asDouble()).isLessThanOrEqualTo(1.0001)
    }

    @Test
    fun `approving places the approver's own signature, which stays when they change or remove it`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val stranger = person()
        val ink = SignaturePngs.drawn()
        val saved = saveSignature(bob, ink)
        val id = draft(alice, bob, carol)
        assertThat(place(id, alice, Triple("route:0", 0.1, 0.5))).hasStatusOk()
        submit(id, alice)

        val preview = read("/api/v1/memos/$id/signing-preview", bob.session)
        assertThat(preview).hasStatusOk()
        assertThat(preview.json()["signatureId"].asString()).isEqualTo(saved.toString())
        assertThat(preview.json()["name"].asString()).isEqualTo(bob.account.displayName)
        assertThat(preview.json()["required"].asBoolean()).isFalse()
        assertThat(read("/api/v1/memos/$id/signing-preview", carol.session)).describedAs("not their turn").hasStatus(HttpStatus.NOT_FOUND)

        // The signature they saw is the one placed: another saved since is said, and nothing is approved.
        val newer = saveSignature(bob, SignaturePngs.drawn(300, 90))
        assertThat(act(id, bob, body = """{"signatureId":"$saved"}""").json()["reason"].asString()).isEqualTo("SIGNATURE_CHANGED")
        assertThat(get(id, alice.session).json()["status"].asString()).isEqualTo("IN_REVIEW")
        assertThat(act(id, bob, body = """{"signatureId":"$newer"}""")).hasStatusOk()
        Audit.assertAudited(tenant.id, "autograph.used", id, bob.id.toString())
        // Carol has none: her name is printed, and she is not held up.
        assertThat(act(id, carol)).hasStatusOk()

        val rows = signatures(id, alice)["signatures"]
        assertThat(rows.toList().map { it["state"].asString() to it["hasPicture"].asBoolean() })
            .containsExactly("SIGNED" to true, "SIGNED" to false)
        assertThat(rows[1]["name"].asString()).isEqualTo(carol.account.displayName)
        val picture = "/api/v1/memos/$id/signatures/${rows[0]["approvalId"].asString()}/picture"
        val shown = read(picture, alice.session).response.contentAsByteArray
        assertThat(shown).isEqualTo(SignaturePngs.drawn(300, 90))
        assertThat(read(picture, stranger.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/memos/$id/signatures", stranger.session)).hasStatus(HttpStatus.NOT_FOUND)
        val printedOnly = "/api/v1/memos/$id/signatures/${rows[1]["approvalId"].asString()}/picture"
        assertThat(read(printedOnly, alice.session)).hasStatus(HttpStatus.NOT_FOUND)

        // Changed, then removed: the memo keeps what it was signed with, and its approval records verify.
        saveSignature(bob, ink)
        mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/me/signature", bob.session, "", emptyMap())
        assertThat(read(picture, alice.session).response.contentAsByteArray).isEqualTo(shown)
        val recorded = transactions.readInTenant(tenant.id) { approvals.of(UUID.fromString(id)) }
        assertThat(recorded.map { SignedAs.of(it.content["signed"])?.autographId }).containsExactly(newer, null)
    }

    @Test
    fun `a corrected name does not change a memo already approved`() {
        val alice = person()
        val bob = person()
        rename(bob, "Bob Before")
        val id = draft(alice, bob)
        submit(id, alice)
        assertThat(act(id, bob)).hasStatusOk()
        rename(bob, "Corrected Name")
        assertThat(signatures(id, alice)["signatures"][0]["name"].asString()).isEqualTo("Bob Before")
    }

    @Test
    fun `returning never signs, and an earlier approval of a changed document shows no picture`() {
        val alice = person()
        val bob = person()
        val carol = person()
        saveSignature(bob)
        saveSignature(carol)
        val id = draft(alice, bob, carol)
        submit(id, alice)
        assertThat(act(id, bob).json()["reason"].asString()).describedAs("saw none").isEqualTo("SIGNATURE_CHANGED")
        assertThat(sign(id, bob)).hasStatusOk()
        assertThat(states(signatures(id, alice))).containsExactly("SIGNED", "WAITING")
        assertThat(act(id, carol, "return", """{"remark":"Please correct the amount"}""")).hasStatusOk()
        assertThat(Audit.entries(tenant.id).count { it.action == "autograph.used" }).describedAs("Bob's approval alone").isEqualTo(1)
        assertThat(states(signatures(id, alice))).describedAs("back with its author").containsExactly("PLANNED", "PLANNED")

        assertThat(uploadDocument(id, alice.session, Samples.docx("<doc>changed</doc>"))).hasStatus2xxSuccessful()
        submit(id, alice, "resubmit")
        val rows = signatures(id, alice)["signatures"].toList()
        val first = rows[0]
        // The type decides whether Bob is asked again; either way his old signature is off the changed document.
        assertThat(first["state"].asString()).isIn("WAITING", "EARLIER")
        assertThat(first["hasPicture"].asBoolean()).isFalse()
        val old = transactions.readInTenant(tenant.id) { approvals.of(UUID.fromString(id)) }.first { it.decision == "APPROVE" }
        assertThat(read("/api/v1/memos/$id/signatures/${old.id}/picture", alice.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `an approval carried into a new round stays where its approver saw it, whatever the initiator moves`() {
        val (alice, bob, carol) = List(3) { person() }
        saveSignature(bob)
        val id = draft(alice, bob, carol, type = aType(required = false, definition = aWorkflow("skip-unchanged")))
        assertThat(place(id, alice, Triple("route:0", 0.1, 0.5))).hasStatusOk()
        submit(id, alice)
        assertThat(sign(id, bob)).hasStatusOk()
        val signed = signatures(id, alice)["signatures"][0]
        assertThat(act(id, carol, "return", """{"remark":"Not today"}""")).hasStatusOk()
        assertThat(place(id, alice, Triple("route:0", 0.6, 0.1), Triple("route:1", 0.6, 0.5))).hasStatusOk()
        submit(id, alice, "resubmit")

        val rows = signatures(id, alice)["signatures"]
        assertThat(rows.toList().map { it["state"].asString() }).containsExactly("SIGNED", "WAITING")
        assertThat(rows[0]["spot"]).isEqualTo(signed["spot"])
        assertThat(rows[0]["approvalId"]).isEqualTo(signed["approvalId"])
        assertThat(sign(id, carol)).hasStatusOk()
        assertThat(get(id, alice.session).json()["status"].asString()).isEqualTo("APPROVED")
        assertThat(signatures(id, alice)["signatures"][0]["spot"]).isEqualTo(signed["spot"])
        assertThat(asUser(alice.account) { records.check(UUID.fromString(id)) }).describedAs("the records' hashes hold").isEmpty()
    }

    @Test
    fun `an approval given by a delegate is still the delegate's when it is carried, once or twice`() {
        val (alice, bob, carol) = List(3) { person() }
        val dave = person()
        saveSignature(bob)
        val davids = saveSignature(dave, SignaturePngs.drawn(300, 90))
        val id = draft(alice, bob, carol, type = aType(required = false, definition = aWorkflow("skip-unchanged")))
        submit(id, alice)
        val task = get(id, bob.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/delegate", bob.session, """{"to":"${dave.id}","remark":"Please"}""")).hasStatusOk()
        assertThat(act(id, dave, body = """{"signatureId":"$davids"}""")).hasStatusOk()
        repeat(2) {
            assertThat(act(id, carol, "return", """{"remark":"Not today"}""")).hasStatusOk()
            submit(id, alice, "resubmit")
            val row = signatures(id, alice)["signatures"][0]
            assertThat(row["state"].asString()).isEqualTo("SIGNED")
            assertThat(row["name"].asString()).isEqualTo(dave.account.displayName)
            assertThat(row["actingFor"].asString()).isEqualTo(bob.account.displayName)
            val picture = read("/api/v1/memos/$id/signatures/${row["approvalId"].asString()}/picture", alice.session)
            assertThat(picture.response.contentAsByteArray).isEqualTo(SignaturePngs.drawn(300, 90))
        }
    }

    @Test
    fun `where a returned memo goes on at the step that returned it, the approvals before it keep their signatures`() {
        val (alice, bob, carol) = List(3) { person() }
        saveSignature(bob)
        val id = draft(alice, bob, carol, type = aType(required = false, definition = aWorkflow("resume")))
        submit(id, alice)
        assertThat(sign(id, bob)).hasStatusOk()
        assertThat(act(id, carol, "return", """{"remark":"Not today"}""")).hasStatusOk()
        submit(id, alice, "resubmit")
        assertThat(states(signatures(id, alice))).containsExactly("SIGNED", "WAITING")
        assertThat(act(id, carol, "return", """{"remark":"The amount"}""")).hasStatusOk()
        assertThat(uploadDocument(id, alice.session, Samples.docx("<doc>changed</doc>"))).hasStatus2xxSuccessful()
        submit(id, alice, "resubmit")
        assertThat(sign(id, carol)).hasStatusOk()
        val rows = signatures(id, alice)["signatures"].toList()
        assertThat(rows.map { it["state"].asString() to it["hasPicture"].asBoolean() })
            .describedAs("Bob approved the earlier version")
            .containsExactly("EARLIER" to false, "SIGNED" to false)
    }

    @Test
    fun `a memo type may require a saved signature`() {
        val alice = person()
        val bob = person()
        val id = draft(alice, bob, type = aType(required = true))
        submit(id, alice)
        assertThat(read("/api/v1/memos/$id/signing-preview", bob.session).json()["required"].asBoolean()).isTrue()
        val refused = act(id, bob, body = """{"remark":"Fine"}""")
        assertThat(refused).hasStatus(HttpStatus.CONFLICT)
        assertThat(refused.json()["reason"].asString()).isEqualTo("SIGNATURE_REQUIRED")
        val saved = saveSignature(bob)
        assertThat(act(id, bob, body = """{"remark":"Fine","signatureId":"$saved"}""")).hasStatusOk()
        assertThat(get(id, alice.session).json()["status"].asString()).isEqualTo("APPROVED")
    }

    @Test
    fun `the final record shows the signatures on the document and on an added page, is valid PDF-A, and leaves the document alone`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val dave = person()
        listOf(bob to "Bob Approver", carol to "Carol Approver", dave to "Dave Approver").forEach { (who, name) -> rename(who, name) }
        saveSignature(bob)
        saveSignature(carol)
        val id = draft(alice, bob, carol, dave)
        assertThat(place(id, alice, Triple("route:0", 0.1, 0.5))).hasStatusOk()
        val document = get(id, alice.session).json()["document"]["sha256"]?.asString()
        submit(id, alice)
        listOf(bob, carol, dave).forEach { assertThat(sign(id, it)).hasStatusOk() }
        val number = get(id, alice.session).json()["reference"].asString()

        val memo = UUID.fromString(id)
        val pending = transactions.readInTenant(tenant.id) { renditionStore.of(memo) }.single()
        TenantContext.call(tenant.id) { ActorContext.asSystem(MemoRenditionPurpose.JOB) { builder.build(pending.id) } }
        val record = transactions.readInTenant(tenant.id) { renditionStore.of(memo) }.single()
        assertThat(record.state to record.compliant).isEqualTo(RenditionState.READY to true)
        val parts = transactions.readInTenant(tenant.id) { renditions.parts(record.id) }
        assertThat(parts.map { it.kind }).startsWith(PartKind.COVER, PartKind.DOCUMENT, PartKind.SIGNATURES, PartKind.APPROVALS)

        val current = read("/api/v1/memos/$id/rendition", alice.session).json()["current"]
        val content = "/api/v1/files/${current["fileId"].asString()}/versions/${current["versionId"].asString()}/content"
        Loader.loadPDF(read(content, alice.session).response.contentAsByteArray).use { pdf ->
            val signedPage = parts[1].firstPage
            assertThat(pictures(pdf, signedPage)).describedAs("Bob's on the document").isEqualTo(1)
            assertThat(text(pdf, signedPage)).contains("Bob Approver").doesNotContain("Carol Approver")
            val added = parts[2].firstPage
            assertThat(pictures(pdf, added)).describedAs("Carol's; Dave's name is printed").isEqualTo(1)
            assertThat(text(pdf, added)).contains("Signatures for $number", "Carol Approver", "Dave Approver")
        }
        assertThat(get(id, alice.session).json()["document"]["sha256"]?.asString()).isEqualTo(document)
    }

    @Test
    fun `an administrator who is not on the memo neither places nor signs`() {
        val alice = person()
        val bob = person()
        val id = draft(alice, bob)
        val boss = Person(person().account, mvc.adminSession(tenant, accounts, transactions, mfaSeeding))
        val version = signatures(id, alice)["documentVersionId"].asString()
        assertThat(place(id, boss, Triple("route:0", 0.1, 0.1), version = version)).hasStatus(HttpStatus.NOT_FOUND)
        submit(id, alice)
        val task = get(id, bob.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/approve", boss.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/memos/$id/signing-preview", boss.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    private fun pictures(
        pdf: PDDocument,
        page: Int,
    ): Int {
        val resources = pdf.getPage(page).resources
        return resources.xObjectNames.count { resources.getXObject(it) is PDImageXObject }
    }

    private fun text(
        pdf: PDDocument,
        page: Int,
    ): String =
        PDFTextStripper()
            .apply {
                startPage = page + 1
                endPage = page + 1
            }.getText(pdf)

    /** A workflow over the initiator's route with the resubmission [policy]. */
    private fun aWorkflow(policy: String): String {
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        val steps = """[{"id":"route","type":"route","actions":["APPROVE","RETURN","REJECT","DELEGATE"],"next":"end"}]"""
        val body = """{"schemaVersion":2,"resubmit":"$policy","start":"route","steps":$steps}"""
        val draft = asUser(admin) { definitions.create(policy, policy, null, false, json.readTree(body)) }
        asUser(admin) { definitions.submit(policy, 1, draft.version.revision) }
        asUser(checker) { definitions.approve(policy, 1, null) }
        return policy
    }

    private fun aType(
        required: Boolean,
        definition: String = "sequential-approval",
    ): UUID {
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        val type = asUser(admin) { types.create(MemoTypeFields("Credit ${UUID.randomUUID().toString().take(4)}", null, false, true)) }
        val settings =
            MemoTypeSettings(
                type.name,
                type.code,
                null,
                definition,
                RoutePolicy.INITIATOR_DEFINED,
                stepUpOnApprove = false,
                signatureRequired = required,
            )
        val draft = asUser(admin) { lifecycle.newDraft(type.id, settings) }
        val submitted = asUser(admin) { lifecycle.submit(type.id, draft.number, draft.revision) }
        asUser(checker) { lifecycle.approve(type.id, submitted.number, null) }
        return type.id
    }
}
