package com.memo.memo

import com.memo.memo.internal.AttachmentRules
import com.memo.memo.internal.FieldType
import com.memo.memo.internal.MemoAttachmentPurpose
import com.memo.memo.internal.MemoField
import com.memo.memo.internal.NumberCountPer
import com.memo.memo.internal.NumberPart
import com.memo.memo.internal.NumberPartKind
import com.memo.memo.internal.NumberReset
import com.memo.memo.internal.Numbering
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult

/**
 * What is missing, before the submit form opens (owner's update 13): `GET /memos/{id}/submit-check` names exactly what
 * submitting and resubmitting would refuse, changes nothing, and answers the memo's author only.
 */
class MemoSubmitCheckIT : MemoAuthorFixture() {
    @Test
    fun `an empty draft hears everything at once, exactly as submitting would refuse it`() {
        val alice = person()
        val type =
            aType {
                it.copy(
                    fields = listOf(MemoField("vendor", "Vendor", type = FieldType.TEXT, required = true)),
                    attachmentRules = AttachmentRules(required = true, min = 2, note = "The quotations"),
                )
            }
        val memo = aDraftOf(type, alice)

        val checked = check(memo, alice)
        assertThat(checked.json()["ready"].asBoolean()).isFalse()
        assertThat(checked.problems()).contains("document:required", "attachments:ATTACHMENTS_REQUIRED", "route:empty").hasSize(4)
        assertThat(checked.problems()).isEqualTo(post("/api/v1/memos/$memo/submit", alice.session).errors())
        val rules = get(memo, alice.session).json()["attachmentRules"]
        assertThat(rules["min"].asInt()).isEqualTo(2)
        assertThat(rules["note"].asString()).isEqualTo("The quotations")
        assertThat(Audit.entries(tenant.id).map { it.action }).doesNotContain("memo.submitted")
    }

    @Test
    fun `an approver who left, a copy recipient who may not see it and a type switched off are named before the form`() {
        val alice = person(clearance = 1)
        val bob = person(clearance = 1)
        val carol = person(clearance = 1)
        val dave = person(clearance = 1)
        val type = aType()
        val memo = aDraftOf(type, alice, rank = 1)
        uploadDocument(memo, alice.session)
        assertThat(route(memo, alice, bob, carol)).hasStatusOk()
        val version = get(memo, alice.session).json()["version"].asLong()
        val copies = """{"copies":[{"kind":"USER","id":"${dave.id}","sendWhen":"AT_SUBMIT"}]}"""
        assertThat(put("/api/v1/memos/$memo/copies", alice.session, copies, version)).hasStatusOk()
        assertThat(check(memo, alice).json()["ready"].asBoolean()).isTrue()

        leaves(carol)
        clear(dave.id, 0)
        switchOff(type)
        val problems = check(memo, alice).problems()
        assertThat(problems).contains("typeId:inactive", "route[1]:approver-inactive").anyMatch { it.startsWith("copies") }
        assertThat(problems).isEqualTo(post("/api/v1/memos/$memo/submit", alice.session).errors())
    }

    @Test
    fun `a type numbered by unit needs the author to hold a position`() {
        val alice = person()
        val bob = person()
        val type =
            aType {
                it.copy(
                    numbering =
                        Numbering(
                            series = "units",
                            parts = listOf(NumberPart(NumberPartKind.UNIT_CODE), NumberPart(NumberPartKind.SEQUENCE, digits = 5)),
                            reset = NumberReset.NEVER,
                            countPer = NumberCountPer.UNIT,
                        ),
                )
            }
        val memo = aDraftOf(type, alice)
        uploadDocument(memo, alice.session)
        route(memo, alice, bob)
        assertThat(check(memo, alice).problems()).containsExactly("originUnit:NO_ORIGIN_UNIT")
    }

    @Test
    fun `a returned memo is checked as resubmitting would be, and a memo in review has nothing to check`() {
        val alice = person()
        val bob = person()
        val type = aType { it.copy(attachmentRules = AttachmentRules(required = true, min = 1)) }
        val memo = aDraftOf(type, alice)
        attach(memo, alice)
        send(memo, alice, bob)
        assertThat(check(memo, alice)).hasStatus(HttpStatus.CONFLICT)

        post("/api/v1/tasks/${task(memo, bob)}/return", bob.session, """{"remark":"Attach the other quotation"}""")
        assertThat(check(memo, alice).json()["ready"].asBoolean()).isTrue()
        leaves(bob)
        val problems = check(memo, alice).problems()
        assertThat(problems).containsExactly("route[0]:approver-inactive")
        assertThat(problems).isEqualTo(post("/api/v1/memos/$memo/resubmit", alice.session).errors())
    }

    @Test
    fun `only the author asks, and other organisations find nothing`() {
        val alice = person()
        val bob = person()
        val memo = aDraft(alice)
        assertThat(check(memo, bob)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(put("/api/v1/memos/$memo/coauthors", alice.session, """{"userIds":["${bob.id}"]}""", null)).hasStatusOk()
        assertThat(check(memo, bob)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(check(memo, aStrangerElsewhere())).hasStatus(HttpStatus.UNAUTHORIZED)
    }

    private fun check(
        memo: String,
        who: Person,
    ): MvcTestResult = read("/api/v1/memos/$memo/submit-check", who.session)

    private fun MvcTestResult.problems(): List<String> =
        json()["problems"].toList().map { "${it["field"].asString()}:${it["code"].asString()}" }

    private fun attach(
        memo: String,
        who: Person,
    ) = upload(who.session, Samples.pdf(), "/api/v1/files?purpose=${MemoAttachmentPurpose.KEY}&owner=$memo", "quotation.pdf")
}
