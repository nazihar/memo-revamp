package com.memo.signature

import com.memo.forum.ForumRole
import com.memo.forum.SigningPolicy
import com.memo.forum.SigningRole
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * A signer reads the exact document they sign (the lead's rule on T3's question, design E06 §1.2): a chair recused from any
 * item leaves the record's chair slot to the vice-chair; with nobody eligible left the slot stays open and a secretary names
 * someone who reads it; and readability is checked again when signing, since a late declaration can take it away (and then
 * the secretary names someone else for the waiting slot, E06 T5).
 */
class SignatureReadingIT : SigningFlowFixture() {
    @Test
    fun `a chair recused from an item does not sign the full record, the vice-chair who confirmed it does`() {
        signingOn()
        certified(vice)
        val r = minutes(SigningPolicy(), chair, approve = false)
        val m = r.meeting.id
        circulated(m)
        assertThat(step(m, "end-circulation", secretary, """{"reason":"Needed for the drawdown"}""")).hasStatusOk()
        assertThat(step(m, "confirm", vice)).hasStatusOk()
        val id = requestOf(MINUTES_RECORD, record(m))["id"].asString()

        val request = view(id, secretary)
        assertThat(slotNode(request, "CHAIR")["signer"]["id"].asString()).isEqualTo(vice.id.toString())
        assertThat(read("/api/v1/signatures/requests/$id", chair.session)).hasStatus(HttpStatus.NOT_FOUND)
        signed(id, "CHAIR", vice)
        assertThat(slotNode(view(id, vice), "CHAIR")["state"].asString()).isEqualTo("SIGNED")
    }

    @Test
    fun `a late declaration stops the named chair signing, and the secretary names the vice-chair instead`() {
        signingOn()
        certified(chair)
        certified(vice)
        val r = minutes(SigningPolicy(extracts = listOf(SigningRole.ISSUER, SigningRole.CHAIR)), director, approve = false)
        val loan = r.items.first().item
        val extract = extract(loan)
        val id = requestOf(RESOLUTION_EXTRACT, extract)["id"].asString()
        val chairSlot = slotOf(view(id, chair), "CHAIR")
        assertThat(view(id, chair)["mine"]["canSign"].asBoolean()).isTrue()
        steppedUp(chair)

        fun rename(who: UUID) = post("/api/v1/signatures/requests/$id/slots/$chairSlot/signer", secretary.session, """{"userId":"$who"}""")

        // While the chair still reads the extract, the slot stays theirs.
        assertThat(reason(rename(vice.id))).isEqualTo("SLOT_TAKEN")
        assertThat(audited("signature.slot.named", id)).isEmpty()

        // The secretary records, as a correction, that the chair declared an interest in the loan in the room.
        record(secretary, r.meeting, loan, chair, reason = "Declared in the room, not entered")
        val stuck = view(id, chair)
        assertThat(stuck["mine"]["canSign"].asBoolean()).isFalse()
        assertThat(stuck["mine"]["reason"].asString()).isEqualTo("CANNOT_READ")
        val refused = sign(id, chairSlot, chair)
        assertThat(refused).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(reason(refused)).isEqualTo("CANNOT_READ")
        assertThat(read("/api/v1/signatures/requests/$id/document", chair.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(audited("signature.sign.authorised", id)).isEmpty()

        // The secretary names the vice-chair for the slot (the chair is no longer eligible), audited with both signers.
        assertThat(rename(chair.id)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        val renamed = rename(vice.id)
        assertThat(renamed).describedAs(renamed.response.contentAsString).hasStatusOk()
        assertThat(slotNode(renamed.json(), "CHAIR")["signer"]["id"].asString()).isEqualTo(vice.id.toString())
        val entry = audited("signature.slot.named", id).single()
        assertThat(entry.canonical).contains(chair.id.toString()).contains(vice.id.toString())
        assertThat(notices(vice, "SIGNATURE_REQUESTED")).hasSize(1)
        assertThat(sign(id, chairSlot, chair)).hasStatus(HttpStatus.NOT_FOUND)

        // The vice-chair signs; a SIGNED slot is never named again.
        signed(id, "CHAIR", vice)
        assertThat(slotNode(view(id, vice), "CHAIR")["state"].asString()).isEqualTo("SIGNED")
        assertThat(reason(rename(director.id))).isEqualTo("SLOT_TAKEN")
        assertThat(audited("signature.slot.named", id)).hasSize(1)
    }

    @Test
    fun `with nobody eligible the chair slot stays open, and the secretary names a second secretary who reads it`() {
        signingOn()
        val second = person()
        seat(second, ForumRole.SECRETARY)
        certified(second)
        val r = minutes(SigningPolicy(extracts = listOf(SigningRole.ISSUER, SigningRole.CHAIR)), director, approve = false)
        val loan = r.items.first().item
        // The chair and the vice-chair declared an interest in the loan in the room (recorded as corrections: a recusal of
        // both before the vote would have left the item without its quorum).
        listOf(chair, vice).forEach { record(secretary, r.meeting, loan, it, reason = "Declared in the room, not entered") }
        val id = requestOf(RESOLUTION_EXTRACT, extract(loan))["id"].asString()
        val open = slotNode(view(id, secretary), "CHAIR")
        assertThat(open["signer"]?.takeUnless { it.isNull }).isNull()
        assertThat(open["state"].asString()).isEqualTo("WAITING")
        val slot = open["id"].asString()

        fun name(
            who: UUID,
            by: com.memo.testsupport.Person = secretary,
        ) = post("/api/v1/signatures/requests/$id/slots/$slot/signer", by.session, """{"userId":"$who"}""")

        // Someone recused, or a member who is not an officer (an extract's signers are its officers), is not eligible; the
        // issuer already signs; a member who reads the extract does not manage it.
        listOf(chair, vice, director, colleague).forEach {
            val refused = name(it.id)
            assertThat(refused).describedAs(it.toString()).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        }
        assertThat(reason(name(secretary.id))).isEqualTo("ALREADY_SIGNER")
        val notManager = name(second.id, by = colleague)
        assertThat(notManager).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(reason(notManager)).isEqualTo("NOT_A_MANAGER")
        assertThat(name(second.id, by = director)).hasStatus(HttpStatus.NOT_FOUND)

        val named = name(second.id)
        assertThat(named).hasStatusOk()
        assertThat(slotNode(named.json(), "CHAIR")["signer"]["id"].asString()).isEqualTo(second.id.toString())
        assertThat(notices(second, "SIGNATURE_REQUESTED")).hasSize(1)
        com.memo.testsupport.Audit
            .assertAudited(tenant.id, "signature.slot.named", id)
        assertThat(reason(name(colleague.id))).isEqualTo("SLOT_TAKEN")

        signed(id, "CHAIR", second)
        assertThat(slotNode(view(id, second), "CHAIR")["state"].asString()).isEqualTo("SIGNED")
    }

    @Test
    fun `a signer who can no longer read the document still sees its signatures cancelled, but not why`() {
        signingOn()
        certified(chair)
        val r = minutes(SigningPolicy(extracts = listOf(SigningRole.ISSUER, SigningRole.CHAIR)), director, approve = false)
        val loan = r.items.first().item
        val id = requestOf(RESOLUTION_EXTRACT, extract(loan))["id"].asString()
        assertThat(slotNode(view(id, chair), "CHAIR")["signer"]["id"].asString()).isEqualTo(chair.id.toString())
        record(secretary, r.meeting, loan, chair, reason = "Declared in the room, not entered")

        assertThat(cancel(id, secretary, view(id, secretary)["version"].asLong())).hasStatusOk()
        assertThat(view(id, secretary)["cancelReason"].asString()).isEqualTo(REASON)
        val theirs = view(id, chair)
        assertThat(theirs["state"].asString()).isEqualTo("CANCELLED")
        assertThat(theirs["cancelReason"]?.takeUnless { it.isNull }).isNull()
        assertThat(theirs.toString()).doesNotContain(REASON)
    }
}
