package com.memo.forum

import com.memo.book.api.BookPolicies
import com.memo.book.api.MyBookPolicyResponse
import com.memo.common.review.ReviewState
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumRejectedException
import com.memo.forum.internal.ForumTypeLifecycle
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.identity.MfaSeeding
import com.memo.identity.SecurityLimit
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMode
import com.memo.meeting.internal.MeetingInput
import com.memo.meeting.internal.MeetingLifecycle
import com.memo.meeting.internal.MeetingPlace
import com.memo.meeting.internal.TimesInput
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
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
 * A committee type's book policy (Phase 5 E03 T2, design E03 §1.1, §3; test plan T2 `ForumTypeBookPolicyIT`): the
 * presets and null reading as the defaults; the checks with their fields at save, against the organisation's sign-out
 * after inactivity, and over HTTP as 422 at submit; the round trip through PUT and GET; the maker-checker path with its
 * audit; a meeting reading the policy of the version it pinned, whatever is published later; and another tenant reading
 * or writing none of it.
 */
class ForumTypeBookPolicyIT : MemoIntegrationTest() {
    @Autowired lateinit var types: ForumTypes

    @Autowired lateinit var lifecycle: ForumTypeLifecycle

    @Autowired lateinit var policies: ForumPolicies

    @Autowired lateinit var books: BookPolicies

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var meetings: MeetingLifecycle

    @Autowired lateinit var mfaSeeding: MfaSeeding

    private fun type(
        code: String,
        preset: ForumTypePreset = ForumTypePreset.BOARD_COMMITTEE,
    ): UUID = asUser(admin) { types.create(code, "$code committee", preset) }.type.id

    @Test
    fun `the presets set the defaults, and a version stored before the policy reads as print and 15 minutes`() {
        ForumTypePreset.entries.forEach {
            val created = asUser(admin) { types.create("B${it.ordinal}", it.displayName, it) }
            assertThat(created.open!!.settings.book).describedAs(it.name).isEqualTo(BookPolicy(MemberBookUse.PRINT, 15))
        }

        val old = type("OLD")
        AppRoleJdbc.connect { c ->
            c.autoCommit = false
            tenantOf(c)
            c.update("update forum_type_version set book = null where forum_type_id = ?", old)
            c.commit()
        }
        assertThat(asUser(admin) { lifecycle.get(old, 1) }.settings.book).isEqualTo(BookPolicy())
    }

    @Test
    fun `the checks name their field at save, the sign-out after inactivity included, and a new type starts within it`() {
        val id = type("CHK")
        val draft = asUser(admin) { lifecycle.get(id, 1) }

        fun save(policy: BookPolicy) = problems { lifecycle.replace(id, 1, draft.revision, draft.settings.copy(book = policy)) }

        assertThat(save(BookPolicy(idleMinutes = 3))).isEqualTo("book/idleMinutes:RANGE")
        assertThat(save(BookPolicy(idleMinutes = 61))).isEqualTo("book/idleMinutes:RANGE")
        // The organisation signs people out after 30 minutes by default: the book may not stay open longer.
        assertThat(save(BookPolicy(idleMinutes = 45))).isEqualTo("book/idleMinutes:ABOVE_SESSION_IDLE")
        asUser(admin) { settings.put(SecurityLimit.IDLE_MINUTES.key, "10") }
        assertThat(save(BookPolicy(idleMinutes = 15))).isEqualTo("book/idleMinutes:ABOVE_SESSION_IDLE")
        // A type created now starts within it: the preset's 15 minutes become the organisation's 10 (PR #409 review N1).
        assertThat(asUser(admin) { types.create("SHT", "Short committee", ForumTypePreset.BOARD_COMMITTEE) }.open!!.settings.book)
            .isEqualTo(BookPolicy(MemberBookUse.PRINT, 10))
        val fine = BookPolicy(MemberBookUse.PRINT_AND_DOWNLOAD, 10)
        assertThat(asUser(admin) { lifecycle.replace(id, 1, draft.revision, draft.settings.copy(book = fine)) }.settings.book)
            .isEqualTo(fine)
    }

    @Test
    fun `a draft with 3 idle minutes is refused at submit with 422 at its field, and the policy round-trips over HTTP`() {
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val id = type("SUB")
        val revision = asUser(admin) { lifecycle.get(id, 1) }.revision
        // A draft stored with a value the save checks refuse (written past them), committed for the request to read.
        AppRoleJdbc.connect { c ->
            c.autoCommit = false
            tenantOf(c)
            c.update("""update forum_type_version set book = '{"members":"PRINT","idleMinutes":3}'::jsonb where forum_type_id = ?""", id)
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
        assertThat(submitted.errors()).containsExactly("book/idleMinutes:RANGE")
        assertThat(asUser(admin) { lifecycle.get(id, 1) }.state).isEqualTo(ReviewState.DRAFT)

        // PUT with the policy in the body: refused out of range, kept when right, and read back.
        val body = { book: String ->
            """{"name":"SUB committee","outcomes":[{"kind":"APPROVED","label":"Approved","resolution":true}],"book":$book}"""
        }
        val wrong =
            mvc.sendJson(
                HttpMethod.PUT,
                tenant,
                "/api/v1/admin/forum-types/$id/versions/1",
                session,
                body("""{"members":"READ_ONLY","idleMinutes":61}"""),
                mapOf("If-Match" to "\"$revision\""),
            )
        assertThat(wrong).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(wrong.errors()).containsExactly("book/idleMinutes:RANGE")
        val saved =
            mvc.sendJson(
                HttpMethod.PUT,
                tenant,
                "/api/v1/admin/forum-types/$id/versions/1",
                session,
                body("""{"members":"READ_ONLY","idleMinutes":20}"""),
                mapOf("If-Match" to "\"$revision\""),
            )
        assertThat(saved).hasStatusOk()
        val read = read("/api/v1/admin/forum-types/$id/versions/1", session)
        assertThat(read.json()["book"]["members"].asString()).isEqualTo("READ_ONLY")
        assertThat(read.json()["book"]["idleMinutes"].asInt()).isEqualTo(20)
    }

    @Test
    fun `a change is reviewed by a second administrator and audited, and a meeting reads the version it pinned`() {
        val id = type("BRC")
        val draft = asUser(admin) { lifecycle.get(id, 1) }
        val first = BookPolicy(MemberBookUse.PRINT_AND_DOWNLOAD, 10)
        val saved = asUser(admin) { lifecycle.replace(id, 1, draft.revision, draft.settings.copy(book = first)) }
        val row = Audit.assertAudited(tenant.id, "forum.type.version.saved", id.toString(), admin.id.value.toString())
        assertThat(row.canonical).contains("PRINT_AND_DOWNLOAD", "idleMinutes=10")
        asUser(admin) { lifecycle.submit(id, 1, saved.revision) }
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        // The submitter cannot publish it.
        assertThatThrownBy { asUser(admin) { lifecycle.approve(id, 1, null) } }.isInstanceOf(RuntimeException::class.java)
        assertThat(asUser(checker) { lifecycle.approve(id, 1, null) }.state).isEqualTo(ReviewState.PUBLISHED)
        Audit.assertAudited(tenant.id, "forum.type.version.published", id.toString(), checker.id.value.toString())

        val forum = asUser(admin) { forums.create(ForumInput("brc-book", "BRCB", "Board Risk Committee", "Risk", id)) }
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
        assertThat(asUser(admin) { books.of(meeting.id) }).isEqualTo(MyBookPolicyResponse(MemberBookUse.PRINT_AND_DOWNLOAD, 10))

        val next = asUser(admin) { lifecycle.newDraft(id) }
        assertThat(next.settings.book).describedAs("a new draft copies the published policy").isEqualTo(first)
        val second = BookPolicy(MemberBookUse.READ_ONLY, 5)
        val changed = asUser(admin) { lifecycle.replace(id, 2, next.revision, next.settings.copy(book = second)) }
        assertThat(asUser(admin) { policies.published(id) }?.book).describedAs("a draft is not in force").isEqualTo(first)
        asUser(admin) { lifecycle.submit(id, 2, changed.revision) }
        asUser(checker) { lifecycle.approve(id, 2, null) }

        assertThat(asUser(admin) { policies.published(id) }?.book).isEqualTo(second)
        assertThat(asUser(admin) { books.of(meeting.id) })
            .describedAs("the meeting keeps its pinned version's policy")
            .isEqualTo(MyBookPolicyResponse(MemberBookUse.PRINT_AND_DOWNLOAD, 10))
        val later =
            asUser(admin) {
                meetings.create(
                    forum.id,
                    MeetingInput(MeetingKind.ORDINARY, MeetingPlace(null, MeetingMode.IN_PERSON, "Board room", null, null), null),
                    TimesInput(at.plusDays(7), at.plusDays(7).plusHours(2), "Asia/Dhaka"),
                )
            }
        assertThat(asUser(admin) { books.of(later.id) })
            .describedAs("the next meeting created")
            .isEqualTo(MyBookPolicyResponse(MemberBookUse.READ_ONLY, 5))
        assertThat(asUser(admin) { books.of(UUID.randomUUID()) })
            .describedAs("no such meeting: read only (fails closed, PR #409 security review L5)")
            .isEqualTo(MyBookPolicyResponse(MemberBookUse.READ_ONLY, 15))
    }

    @Test
    fun `another tenant neither reads nor writes a type's book policy`() {
        val id = type("XT")
        val draft = asUser(admin) { lifecycle.get(id, 1) }
        val mine = BookPolicy(MemberBookUse.READ_ONLY, 10)
        asUser(admin) { lifecycle.replace(id, 1, draft.revision, draft.settings.copy(book = mine)) }

        val other = registry.aTestTenant(transactions, settings, "bookother", mfaRequired = false)
        AppRoleJdbc.inTransaction(other.id) { c ->
            assertThat(c.long("select count(*) from forum_type_version where forum_type_id = ? and book is not null", id)).isZero()
            assertThat(c.update("update forum_type_version set book = '{}'::jsonb where forum_type_id = ?", id)).isZero()
        }
        val otherSession = mvc.adminSession(other, accounts, transactions, mfaSeeding)
        val answer =
            mvc
                .get()
                .uri("/api/v1/admin/forum-types/$id/versions/1")
                .with(onHost(other.slug))
                .cookie(otherSession)
                .exchange()
        assertThat(answer).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(answer.response.contentAsString).doesNotContain("READ_ONLY")
        assertThat(asUser(admin) { lifecycle.get(id, 1) }.settings.book).isEqualTo(mine)
    }

    private fun tenantOf(c: java.sql.Connection) {
        c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
            it.setString(1, tenant.id.value.toString())
            it.execute()
        }
    }

    private fun problems(block: () -> Any): String {
        val rejected = runCatching { asUser(admin, block) }.exceptionOrNull() as? ForumRejectedException ?: error("expected a rejection")
        return rejected.problems.joinToString { "${it.field}:${it.code}" }
    }
}
