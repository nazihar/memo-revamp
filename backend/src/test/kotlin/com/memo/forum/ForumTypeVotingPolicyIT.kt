package com.memo.forum

import com.memo.common.review.ReviewState
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumRejectedException
import com.memo.forum.internal.ForumTypeLifecycle
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.identity.MfaSeeding
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMode
import com.memo.meeting.internal.MeetingInput
import com.memo.meeting.internal.MeetingLifecycle
import com.memo.meeting.internal.MeetingPlace
import com.memo.meeting.internal.TimesInput
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.aPassword
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.time.LocalDate
import java.time.LocalTime
import java.util.UUID

/**
 * A committee type's voting policy (ADR-0076, design E05 §1.3, §6; test plan T1 `ForumTypeVotingPolicyIT`): the presets,
 * and null reading as the defaults; the checks with their fields at save and, over HTTP, as 422 at submit; the
 * maker-checker path with its audit; a meeting keeping the version it pinned when a later one is published; and the
 * pass rule's worked example.
 */
class ForumTypeVotingPolicyIT : MemoIntegrationTest() {
    @Autowired lateinit var types: ForumTypes

    @Autowired lateinit var lifecycle: ForumTypeLifecycle

    @Autowired lateinit var policies: ForumPolicies

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var meetings: MeetingLifecycle

    @Autowired lateinit var mfaSeeding: MfaSeeding

    private fun type(
        code: String,
        preset: ForumTypePreset = ForumTypePreset.BOARD_COMMITTEE,
    ): UUID = asUser(admin) { types.create(code, "$code committee", preset) }.type.id

    @Test
    fun `the presets set the policy, and a version stored before it reads as the defaults`() {
        val created = ForumTypePreset.entries.associateWith { asUser(admin) { types.create("V${it.ordinal}", it.displayName, it) } }
        assertThat(
            created.mapValues {
                it.value.open!!
                    .settings.voting
            },
        ).containsEntry(ForumTypePreset.BOARD, VotingPolicy(writtenConsent = true))
            .containsEntry(ForumTypePreset.BOARD_COMMITTEE, VotingPolicy())
            .containsEntry(ForumTypePreset.BOARD_AUDIT_COMMITTEE, VotingPolicy())
            .containsEntry(ForumTypePreset.MANAGEMENT_COMMITTEE, VotingPolicy())

        val old = type("OLD")
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("update forum_type_version set voting = null where forum_type_id = ?").use {
                it.setObject(1, old)
                it.executeUpdate()
            }
        }
        val read = asUser(admin) { lifecycle.get(old, 1) }.settings.voting
        assertThat(read).isEqualTo(VotingPolicy())
        assertThat(read.secretBallot).isEqualTo(SecretBallot.NEVER)
    }

    @Test
    fun `the checks name their fields at save`() {
        val id = type("CHK")
        val draft = asUser(admin) { lifecycle.get(id, 1) }

        fun save(policy: VotingPolicy) = problems { lifecycle.replace(id, 1, draft.revision, draft.settings.copy(voting = policy)) }

        val zeroThirds = PassRule(PassThreshold(PassThresholdKind.FRACTION, numerator = 0, denominator = 3))
        assertThat(save(VotingPolicy(meeting = zeroThirds))).isEqualTo("voting/meeting/threshold:RANGE")
        val present = VotingPolicy(circular = PassRule(base = PassBase.ELIGIBLE_PRESENT))
        assertThat(save(present)).isEqualTo("voting/circular/base:NOT_FOR_CIRCULARS")
        assertThat(save(VotingPolicy(quorumOfVotes = QuorumOfVotes(minimum = 0)))).isEqualTo("voting/quorumOfVotes/minimum:RANGE")
        assertThat(save(VotingPolicy(deadlineDays = 20, maxDeadlineDays = 10))).isEqualTo("voting/deadlineDays:RANGE")
        val fine = VotingPolicy(meeting = PassRule(tie = TieRule.CHAIR_CASTING), secretBallot = SecretBallot.ALLOWED, reminderHours = 0)
        assertThat(asUser(admin) { lifecycle.replace(id, 1, draft.revision, draft.settings.copy(voting = fine)) }.settings.voting)
            .isEqualTo(fine)
    }

    @Test
    fun `a draft with a fraction of 0 over 3 is refused at submit with 422 at its field`() {
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val id = type("SUB")
        val revision = asUser(admin) { lifecycle.get(id, 1) }.revision
        // A draft stored with a value the save checks refuse (written past them), committed for the request to read.
        AppRoleJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            val bad = """{"meeting":{"threshold":{"kind":"FRACTION","numerator":0,"denominator":3}}}"""
            c.prepareStatement("update forum_type_version set voting = ?::jsonb where forum_type_id = ?").use {
                it.setString(1, bad)
                it.setObject(2, id)
                it.executeUpdate()
            }
            c.commit()
        }
        val submitted =
            mvc.sendJson(
                HttpMethod.POST,
                tenant,
                "/api/v1/admin/forum-types/$id/versions/1/submit",
                session,
                "{}",
                mapOf("If-Match" to "\"$revision\""),
            )
        assertThat(submitted).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(submitted.errors()).containsExactly("voting/meeting/threshold:RANGE")
        assertThat(asUser(admin) { lifecycle.get(id, 1) }.state).isEqualTo(ReviewState.DRAFT)

        // The same over PUT, with the policy in the body; the response carries the policy back.
        val put =
            mvc.sendJson(
                HttpMethod.PUT,
                tenant,
                "/api/v1/admin/forum-types/$id/versions/1",
                session,
                """{"name":"SUB committee","outcomes":[{"kind":"APPROVED","label":"Approved","resolution":true}],
                   "voting":{"meeting":{"threshold":{"kind":"COUNT","count":0}}}}""",
                mapOf("If-Match" to "\"$revision\""),
            )
        assertThat(put).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(put.errors()).containsExactly("voting/meeting/threshold/count:RANGE")
        val read = read("/api/v1/admin/forum-types/$id/versions/1", session)
        assertThat(read.json()["voting"]["secretBallot"].asString()).isEqualTo("NEVER")
        assertThat(read.json()["voting"]["meeting"]["threshold"]["kind"].asString()).isEqualTo("FRACTION")
    }

    @Test
    fun `a change is reviewed by a second administrator and audited, and a meeting keeps the version it pinned`() {
        val id = type("BRC")
        val draft = asUser(admin) { lifecycle.get(id, 1) }
        val first =
            VotingPolicy(
                meeting = PassRule(PassThreshold(PassThresholdKind.TWO_THIRDS), PassBase.ELIGIBLE_PRESENT, tie = TieRule.CHAIR_CASTING),
                secretBallot = SecretBallot.ALLOWED,
                writtenConsent = true,
            )
        val saved = asUser(admin) { lifecycle.replace(id, 1, draft.revision, draft.settings.copy(voting = first)) }
        val row = Audit.assertAudited(tenant.id, "forum.type.version.saved", id.toString(), admin.id.value.toString())
        assertThat(row.canonical).contains("TWO_THIRDS", "ELIGIBLE_PRESENT", "CHAIR_CASTING", "secretBallot=ALLOWED", "writtenConsent=true")
        asUser(admin) { lifecycle.submit(id, 1, saved.revision) }
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        // The submitter cannot publish it.
        assertThatThrownBy { asUser(admin) { lifecycle.approve(id, 1, null) } }.isInstanceOf(RuntimeException::class.java)
        assertThat(asUser(checker) { lifecycle.approve(id, 1, null) }.state).isEqualTo(ReviewState.PUBLISHED)
        Audit.assertAudited(tenant.id, "forum.type.version.published", id.toString(), checker.id.value.toString())

        val forum = asUser(admin) { forums.create(ForumInput("brc-voting", "BRCV", "Board Risk Committee", "Risk", id)) }
        val at = LocalDate.now().plusDays(14).atTime(LocalTime.of(10, 0))
        val meeting =
            asUser(admin) {
                meetings.create(
                    forum.id,
                    MeetingInput(MeetingKind.ORDINARY, MeetingPlace(null, MeetingMode.IN_PERSON, "Board room", null, null), null),
                    TimesInput(at, at.plusHours(2), "Asia/Dhaka"),
                )
            }
        assertThat(meeting.typeVersion).isEqualTo(1)

        val next = asUser(admin) { lifecycle.newDraft(id) }
        assertThat(next.settings.voting).describedAs("a new draft copies the published policy").isEqualTo(first)
        val second = VotingPolicy(secretBallot = SecretBallot.NEVER)
        val changed = asUser(admin) { lifecycle.replace(id, 2, next.revision, next.settings.copy(voting = second)) }
        assertThat(asUser(admin) { policies.published(id) }?.voting).describedAs("a draft is not in force").isEqualTo(first)
        asUser(admin) { lifecycle.submit(id, 2, changed.revision) }
        asUser(checker) { lifecycle.approve(id, 2, null) }

        assertThat(asUser(admin) { policies.published(id) }?.voting).isEqualTo(second)
        assertThat(asUser(admin) { policies.version(id, checkNotNull(meeting.typeVersion)) }?.voting)
            .describedAs("the meeting's pinned version keeps its rule")
            .isEqualTo(first)
    }

    @Test
    fun `the pass rule's worked example evaluates a sample and checks the rule`() {
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)

        fun preview(body: String) = mvc.sendJson(HttpMethod.POST, tenant, "/api/v1/forums/voting-preview", session, body)

        val carried = preview("""{"rule":{},"tally":{"votesFor":4,"votesAgainst":2,"votesAbstain":1},"eligible":7}""")
        assertThat(carried).hasStatusOk()
        assertThat(carried.json()["outcome"].asString()).isEqualTo("CARRIED")
        assertThat(carried.json()["base"].asInt()).isEqualTo(6)
        assertThat(carried.json()["needed"].asInt()).isEqualTo(4)
        assertThat(carried.json()["carried"].asBoolean()).isTrue()

        val tied = preview("""{"rule":{"tie":"CHAIR_CASTING"},"tally":{"votesFor":3,"votesAgainst":3,"votesAbstain":1},"eligible":7}""")
        assertThat(tied.json()["outcome"].asString()).isEqualTo("NOT_CARRIED")
        assertThat(tied.json()["tie"].asBoolean()).isTrue()

        val circular =
            preview(
                """{"rule":{"base":"ELIGIBLE_IN_OFFICE"},"tally":{"votesFor":2},"eligible":7,"quorumOfVotes":{"minimum":1}}""",
            )
        assertThat(circular.json()["outcome"].asString()).isEqualTo("NO_QUORUM")
        assertThat(circular.json()["quorumOfVotes"].asInt()).isEqualTo(4)

        val zeroThirds = """{"kind":"FRACTION","numerator":0,"denominator":3}"""
        val wrong = preview("""{"rule":{"threshold":$zeroThirds},"tally":{"votesFor":8},"eligible":7}""")
        assertThat(wrong).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(wrong.errors()).containsExactly("rule/threshold:RANGE", "tally:RANGE")
        val negative = preview("""{"rule":{},"tally":{"votesFor":-1},"eligible":101}""")
        assertThat(negative.errors()).containsExactly("eligible:RANGE", "tally:RANGE")
    }

    private fun problems(block: () -> Any): String {
        val rejected = runCatching { asUser(admin, block) }.exceptionOrNull() as? ForumRejectedException ?: error("expected a rejection")
        return rejected.problems.joinToString { "${it.field}:${it.code}" }
    }
}
