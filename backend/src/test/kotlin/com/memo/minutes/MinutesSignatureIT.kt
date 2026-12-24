package com.memo.minutes

import com.memo.autograph.Autographs
import com.memo.forum.MinutesApproval
import com.memo.minutes.internal.ExtractMaker
import com.memo.minutes.internal.MinutesApprovalStore
import com.memo.minutes.internal.MinutesConfirmation
import com.memo.minutes.internal.MinutesExtractStore
import com.memo.minutes.internal.MinutesRecordStore
import com.memo.minutes.internal.MinutesRecords
import com.memo.minutes.internal.RecordState
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import com.memo.testsupport.SignaturePngs
import org.apache.pdfbox.Loader
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * Signatures on minutes and certified extracts (ADR-0084; the owner's update 12): the chair's own signature, seen before
 * confirming, goes on the record where the template leaves its place; the approval's hash covers it; the secretary's goes in
 * the certification. The document approved is not touched.
 */
class MinutesSignatureIT : MinutesFixture() {
    @Autowired lateinit var autographs: Autographs

    @Autowired lateinit var records: MinutesRecords

    @Autowired lateinit var recordStore: MinutesRecordStore

    @Autowired lateinit var approvals: MinutesApprovalStore

    @Autowired lateinit var confirmation: MinutesConfirmation

    @Autowired lateinit var extracts: ExtractMaker

    @Autowired lateinit var extractStore: MinutesExtractStore

    private var loan: UUID = UUID.randomUUID()

    /** Minutes of a loan waiting for the chair. */
    private fun awaitingChair(): UUID {
        minutesApproved(MinutesApproval.BY_CIRCULATION)
        val r = drafted("Term loan, Delta Textiles", decisions = { run -> decide(run, run.items.first().item, APPROVED_WITH_CONDITIONS) })
        loan = r.items.first().item
        circulated(r.meeting.id)
        assertThat(step(r.meeting.id, "end-circulation", secretary, """{"reason":"Needed for the drawdown"}""")).hasStatusOk()
        return r.meeting.id
    }

    private fun picturesIn(pdf: ByteArray): Int =
        Loader.loadPDF(pdf).use { doc ->
            doc.pages.sumOf { page -> page.resources.xObjectNames.count { page.resources.getXObject(it) is PDImageXObject } }
        }

    private fun content(
        uri: String,
        by: Person,
    ): ByteArray = read(uri, by.session).also { assertThat(it).hasStatusOk() }.response.contentAsByteArray

    @Test
    fun `the chair's signature goes on the record where the template leaves its place, covered by the approval's hash`() {
        val m = awaitingChair()
        val seen = saveSignature(chair)
        val newer = saveSignature(chair, SignaturePngs.drawn(300, 90))
        val changed = step(m, "confirm", chair, """{"signatureId":"$seen"}""")
        assertThat(changed).hasStatus(HttpStatus.CONFLICT)
        assertThat(changed.json()["reason"].asString()).isEqualTo("SIGNATURE_CHANGED")
        val docx = row(m).fileId
        assertThat(step(m, "confirm", chair, """{"signatureId":"$newer"}""")).hasStatusOk()
        Audit.assertAudited(tenant.id, "autograph.used", m.toString(), chair.id.toString())

        val approval = transactions.readInTenant(tenant.id) { approvals.ofMeeting(m) }.single()
        assertThat(approval.signed?.autographId).isEqualTo(newer)
        assertThat(approval.signed?.position).isEqualTo("Chair")
        assertThat(confirmation.hash(approval)).isEqualTo(approval.recordHash)
        val tampered = approval.copy(signed = approval.signed?.copy(name = "Somebody Else"))
        assertThat(confirmation.hash(tampered)).isNotEqualTo(approval.recordHash)
        // An approval made before signatures hashes as it did then.
        assertThat(confirmation.hash(approval.copy(signed = null))).isNotEqualTo(approval.recordHash)
        assertThat(row(m).fileId).isEqualTo(docx)

        asSystem { records.build(m, 1, last = true) }
        val record = checkNotNull(transactions.readInTenant(tenant.id) { recordStore.find(m, 1) })
        assertThat(record.state to record.compliant).isEqualTo(RecordState.READY to true)
        val pdf = content("/api/v1/meetings/$m/minutes/record", colleague)
        assertThat(picturesIn(pdf)).isEqualTo(1)
        assertThat(textOf(pdf)).contains(chair.account.displayName).doesNotContain("Signatures for")
    }

    @Test
    fun `without a saved signature the chair's name is printed and the approval is not held up`() {
        val m = awaitingChair()
        assertThat(step(m, "confirm", chair)).hasStatusOk()
        asSystem { records.build(m, 1, last = true) }
        val pdf = content("/api/v1/meetings/$m/minutes/record", colleague)
        assertThat(picturesIn(pdf)).isZero()
        assertThat(
            transactions
                .readInTenant(tenant.id) { approvals.ofMeeting(m) }
                .single()
                .signed
                ?.autographId,
        ).isNull()
    }

    @Test
    fun `an extract carries the secretary's signature in its certification`() {
        awaitingChair()
        val rid = checkNotNull(transactions.readInTenant(tenant.id) { decisionsApi.ofItem(loan) }?.resolutionId)
        val seen = saveSignature(secretary)
        val newer = saveSignature(secretary, SignaturePngs.drawn(300, 90))
        val uri = "/api/v1/resolutions/$rid/extracts"
        assertThat(post(uri, secretary.session, """{"signatureId":"$seen"}""").json()["reason"].asString()).isEqualTo("SIGNATURE_CHANGED")
        val issued = post(uri, secretary.session, """{"signatureId":"$newer"}""")
        assertThat(issued).hasStatus(HttpStatus.ACCEPTED)
        val id = UUID.fromString(issued.json()["id"].asString())
        asSystem { extracts.build(id, last = true) }
        val row = checkNotNull(transactions.readInTenant(tenant.id) { extractStore.find(id) })
        assertThat(row.state to row.compliant).isEqualTo(RecordState.READY to true)
        assertThat(row.certification["signed"]["autographId"].asString()).isEqualTo(newer.toString())
        val pdf = content("$uri/$id/content", secretary)
        assertThat(picturesIn(pdf)).isEqualTo(1)
        assertThat(textOf(pdf)).contains(secretary.account.displayName, "Secretary")
    }
}
