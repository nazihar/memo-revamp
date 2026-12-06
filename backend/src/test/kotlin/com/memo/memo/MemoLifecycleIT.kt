package com.memo.memo

import com.memo.audit.AuditLog
import com.memo.identity.UserAccount
import com.memo.memo.internal.AttachmentRules
import com.memo.memo.internal.MemoClosing
import com.memo.memo.internal.MemoClosingStore
import com.memo.memo.internal.MemoTypeChecks
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypeLifecycle
import com.memo.memo.internal.MemoTypeSettings
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.Memos
import com.memo.memo.internal.Retention
import com.memo.memo.internal.RetentionFrom
import com.memo.memo.internal.RoutePolicy
import com.memo.memo.internal.rendition.PartKind
import com.memo.memo.internal.rendition.PlannedPart
import com.memo.memo.internal.rendition.RecordPlanner
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.MutableClock
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.sql.SQLException
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * The memo lifecycle completed (test plan E01, T5; design E01 §1): an approved memo is closed by its initiator, or by the
 * system after its type's days, and stays closed; memos link to each other by number, only to memos the person may
 * open, and a link's removal is recorded; a type keeps its retention and attachment rules.
 */
class MemoLifecycleIT : MemoIntegrationTest() {
    @Autowired lateinit var types: MemoTypes

    @Autowired lateinit var lifecycle: MemoTypeLifecycle

    @Autowired lateinit var checks: MemoTypeChecks

    @Autowired lateinit var memos: Memos

    @Autowired lateinit var closingStore: MemoClosingStore

    @Autowired lateinit var audit: AuditLog

    @Autowired lateinit var records: com.memo.memo.internal.rendition.RecordLifecycle

    @Autowired lateinit var planner: RecordPlanner

    private lateinit var checker: UserAccount

    @BeforeEach
    fun reviewer() {
        checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
    }

    @Test
    fun `the initiator closes an approved memo, which then takes no action or link`() {
        val alice = person()
        val bob = person()
        val id = approved(alice, bob)
        assertThat(get(id, alice.session).json()["allowedActions"].toString()).contains("CLOSE")
        assertThat(post("/api/v1/memos/$id/close", bob.session)).hasStatus(HttpStatus.FORBIDDEN)

        val closed = post("/api/v1/memos/$id/close", alice.session, """{"remark":"Disbursed"}""")
        assertThat(closed).hasStatusOk()
        assertThat(closed.json()["status"].asString()).isEqualTo("CLOSED")
        assertThat(closed.json().absent("closedAt")).isFalse()
        assertThat(closed.json()["canLink"].asBoolean()).isFalse()
        Audit.assertAudited(tenant.id, "memo.closed", id, alice.id.toString())

        assertThat(post("/api/v1/memos/$id/close", alice.session)).hasStatus(HttpStatus.CONFLICT)
        val other = approved(alice, bob)
        val reference = get(other, alice.session).json()["reference"].asString()
        assertThat(post("/api/v1/memos/$id/links", alice.session, """{"targetReference":"$reference"}""")).hasStatus(HttpStatus.CONFLICT)
    }

    @Test
    fun `the close keeps who closed and the trimmed remark, prints them in the record, and audits only that there was one`() {
        val alice = person()
        val bob = person()
        val id = approved(alice, bob)

        val closed = post("/api/v1/memos/$id/close", alice.session, """{"remark":"  Disbursed in full  "}""")
        assertThat(closed).hasStatusOk()
        val closing = closed.json()["closing"]
        assertThat(closing["by"]["id"].asString()).isEqualTo(alice.id.toString())
        assertThat(closing["by"]["name"].asString()).isEqualTo(alice.account.displayName)
        assertThat(closing["automatic"].asBoolean()).isFalse()
        assertThat(closing["remark"].asString()).isEqualTo("Disbursed in full")
        assertThat(closing["at"].asString()).isEqualTo(closed.json()["closedAt"].asString())
        // Every reader sees it, as a return's remark.
        assertThat(get(id, bob.session).json()["closing"]["remark"].asString()).isEqualTo("Disbursed in full")

        val entry = Audit.entries(tenant.id).single { it.action == "memo.closed" && it.objectId == id }
        assertThat(entry.canonical).contains("\"remark\":true").doesNotContain("Disbursed")

        // A record version made after the close says who closed it and what they said (E11 decision 4).
        val plan = asUser(admin) { planner.plan(UUID.fromString(id), 2, "test", Instant.now()) }
        val cover = plan.parts.single { it.kind == PartKind.COVER } as PlannedPart.Pages
        assertThat(cover.document.toString()).contains("Closed by ${alice.account.displayName} on")
        val notes = plan.parts.single { it.kind == PartKind.NOTES } as PlannedPart.Pages
        assertThat(notes.document.toString()).contains("Closing remark", "Disbursed in full")
    }

    @Test
    fun `a blank remark is none, and a remark over 2,000 characters is refused with nothing changed`() {
        val alice = person()
        val bob = person()
        val id = approved(alice, bob)

        assertThat(post("/api/v1/memos/$id/close", alice.session, """{"remark":"${"x".repeat(2001)}"}""").errors())
            .containsExactly("remark:TOO_LONG")
        assertThat(get(id, alice.session).json()["status"].asString()).isEqualTo("APPROVED")
        assertThat(get(id, alice.session).json().absent("closing")).isTrue()

        val closed = post("/api/v1/memos/$id/close", alice.session, """{"remark":"   "}""").json()
        assertThat(closed["closing"]["by"]["id"].asString()).isEqualTo(alice.id.toString())
        assertThat(closed["closing"].absent("remark")).isTrue()
        val entry = Audit.entries(tenant.id).single { it.action == "memo.closed" && it.objectId == id }
        assertThat(entry.canonical).contains("\"remark\":false")
        val plan = asUser(admin) { planner.plan(UUID.fromString(id), 2, "test", Instant.now()) }
        assertThat(plan.parts.single { it.kind == PartKind.NOTES }.toString()).doesNotContain("Closing remark")
    }

    @Test
    fun `what the close recorded never changes, a replayed key answers the same, and of two closes at once one wins`() {
        val alice = person()
        val bob = person()
        val id = approved(alice, bob)
        val key = UUID.randomUUID().toString()
        val first = post("/api/v1/memos/$id/close", alice.session, """{"remark":"Done"}""", key)
        assertThat(first).hasStatusOk()
        val replay = post("/api/v1/memos/$id/close", alice.session, """{"remark":"Done"}""", key)
        assertThat(replay).hasStatusOk()
        assertThat(replay.json()["closing"]).isEqualTo(first.json()["closing"])

        // Every write path of the memo is refused once it is closed.
        val view = get(id, alice.session).json()
        val version = view["version"].asLong()
        val type = view["type"]["id"].asString()
        assertThat(put("/api/v1/memos/$id", alice.session, """{"subject":"Changed","typeId":"$type"}""", version))
            .hasStatus(HttpStatus.CONFLICT)
        assertThat(put("/api/v1/memos/$id/route", alice.session, routeBody(listOf(bob.id)), version)).hasStatus(HttpStatus.CONFLICT)
        assertThat(post("/api/v1/memos/$id/interests", alice.session, """{"userId":"${bob.id}","reason":"x"}"""))
            .hasStatus(HttpStatus.CONFLICT)
        assertThat(post("/api/v1/memos/$id/close", alice.session, """{"remark":"Again"}""")).hasStatus(HttpStatus.CONFLICT)
        // And the database refuses a change of what the close recorded, whoever asks.
        val changed =
            runCatching {
                AppRoleJdbc.inTransaction(tenant.id) { c ->
                    c.update("update memo set closing_remark = 'Something else' where id = ?", UUID.fromString(id))
                }
            }
        assertThat(changed.exceptionOrNull()).isInstanceOf(SQLException::class.java).hasMessageContaining("closed")
        assertThat(get(id, alice.session).json()["closing"]["remark"].asString()).isEqualTo("Done")

        val other = approved(alice, bob)
        val pool = Executors.newFixedThreadPool(2)
        val statuses =
            try {
                val start = CountDownLatch(1)
                val calls =
                    (1..2).map { n ->
                        pool.submit<Int> {
                            start.await()
                            post("/api/v1/memos/$other/close", alice.session, """{"remark":"Close $n"}""").response.status
                        }
                    }
                start.countDown()
                calls.map { it.get(1, TimeUnit.MINUTES) }
            } finally {
                pool.shutdownNow()
            }
        // The loser read the memo before the winner committed (412, the guarded update found it moved) or after it (409, not approved).
        assertThat(statuses.sorted().first()).isEqualTo(HttpStatus.OK.value())
        assertThat(statuses.sorted().last()).isIn(HttpStatus.CONFLICT.value(), HttpStatus.PRECONDITION_FAILED.value())
        assertThat(Audit.entries(tenant.id).count { it.action == "memo.closed" && it.objectId == other }).isEqualTo(1)
    }

    @Test
    fun `only approved memos close`() {
        val alice = person()
        val id = aDraft(alice)
        assertThat(post("/api/v1/memos/$id/close", alice.session).json()["reason"].asString()).isEqualTo("NOT_APPROVED")
    }

    @Test
    fun `a type with auto-close closes approved memos after its days, as the system`() {
        val type = aType(autoCloseDays = 30)
        val alice = person()
        val bob = person()
        val id = approved(alice, bob, type)
        val clock = MutableClock()
        val closing = MemoClosing(memos, closingStore, audit, clock, records)

        clock.advance(Duration.ofDays(29))
        assertThat(asUser(admin) { closing.closeDue() }).isZero()
        clock.advance(Duration.ofDays(2))
        assertThat(asUser(admin) { closing.closeDue() }).isEqualTo(1)
        val closed = get(id, alice.session).json()
        assertThat(closed["status"].asString()).isEqualTo("CLOSED")
        // Closed by the system: no person and no remark (E11 T1).
        assertThat(closed["closing"]["automatic"].asBoolean()).isTrue()
        assertThat(closed["closing"].absent("by")).isTrue()
        assertThat(closed["closing"].absent("remark")).isTrue()
        assertThat(asUser(admin) { closing.closeDue() }).isZero()
        val entry = Audit.entries(tenant.id).single { it.action == "memo.closed" && it.objectId == id }
        assertThat(entry.canonical).contains("auto")
    }

    @Test
    fun `memos link by number to memos the person may open, both ways, and removal is recorded`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val earlier = approved(alice, bob)
        val earlierNumber = get(earlier, alice.session).json()["reference"].asString()
        val hidden = approved(carol, bob)
        val hiddenNumber = get(hidden, carol.session).json()["reference"].asString()
        val draft = aDraft(alice)

        val linked = post("/api/v1/memos/$draft/links", alice.session, """{"targetReference":"$earlierNumber","kind":"FOLLOWS_UP"}""")
        assertThat(linked).hasStatusOk()
        val link = linked.json()["links"][0]
        assertThat(link["reference"].asString()).isEqualTo(earlierNumber)
        assertThat(link["kind"].asString()).isEqualTo("FOLLOWS_UP")
        assertThat(link["removable"].asBoolean()).isTrue()
        Audit.assertAudited(tenant.id, "memo.link.added", draft, alice.id.toString())
        // Seen from the other memo, by someone who may open both.
        assertThat(get(earlier, alice.session).json()["linkedFrom"][0]["memoId"].asString()).isEqualTo(draft)

        assertThat(post("/api/v1/memos/$draft/links", alice.session, """{"targetReference":"$hiddenNumber"}""").errors())
            .containsExactly("targetReference:LINK_TARGET_UNREADABLE")
        assertThat(post("/api/v1/memos/$draft/links", alice.session, """{"targetReference":"NO-SUCH-1"}""").errors())
            .containsExactly("targetReference:LINK_TARGET_UNREADABLE")
        assertThat(post("/api/v1/memos/$draft/links", alice.session, """{"targetReference":"$earlierNumber"}""").errors())
            .containsExactly("targetReference:LINK_EXISTS")

        // Bob approved the earlier memo but does not take part in the draft: he sees no link to it from there.
        assertThat(get(earlier, bob.session).json()["linkedFrom"].size()).isZero()

        val linkId = link["id"].asString()
        val removed =
            mvc.sendJson(
                org.springframework.http.HttpMethod.DELETE,
                tenant,
                "/api/v1/memos/$draft/links/$linkId",
                alice.session,
                "",
                emptyMap(),
            )
        assertThat(removed).hasStatusOk()
        assertThat(removed.json()["links"].size()).isZero()
        Audit.assertAudited(tenant.id, "memo.link.removed", draft, alice.id.toString())
    }

    @Test
    fun `retention, attachment rules and auto-close days are kept and checked`() {
        val type =
            aType(autoCloseDays = 90, retention = Retention(10, RetentionFrom.CLOSURE), rules = AttachmentRules(true, 1, "The appraisal"))
        val version = asUser(admin) { types.published(type) }!!.settings
        assertThat(version.retention).isEqualTo(Retention(10, RetentionFrom.CLOSURE))
        assertThat(version.attachmentRules.min).isEqualTo(1)
        assertThat(version.autoCloseDays).isEqualTo(90)

        val bad = settings("Bad", "BAD", 0, Retention(0), AttachmentRules(true, 0))
        assertThat(asUser(admin) { checks.problems(bad, null) }.map { "${it.field}:${it.code}" })
            .contains("retention/years:RANGE", "autoCloseDays:RANGE", "attachmentRules/min:RANGE")
    }

    private fun approved(
        initiator: Person,
        approver: Person,
        type: UUID? = null,
    ): String {
        val id =
            if (type == null) {
                aDraft(initiator)
            } else {
                create(initiator.session, """{"subject":"Facility","typeId":"$type"}""").json()["id"].asString()
            }
        assertThat(uploadDocument(id, initiator.session)).hasStatus(HttpStatus.CREATED)
        assertThat(route(id, initiator, approver)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        val task = get(id, approver.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/approve", approver.session)).hasStatusOk()
        return id
    }

    private fun aType(
        autoCloseDays: Int? = null,
        retention: Retention? = null,
        rules: AttachmentRules = AttachmentRules(),
    ): UUID {
        val id = asUser(admin) { types.create(MemoTypeFields("Credit ${UUID.randomUUID().toString().take(4)}", null, false, true)) }.id
        val code = asUser(admin) { types.get(id) }.code
        val name = asUser(admin) { types.get(id) }.name
        val draft = asUser(admin) { lifecycle.newDraft(id, settings(name, code, autoCloseDays, retention, rules)) }
        val submitted = asUser(admin) { lifecycle.submit(id, draft.number, draft.revision) }
        asUser(checker) { lifecycle.approve(id, submitted.number, null) }
        return id
    }

    private fun settings(
        name: String,
        code: String,
        autoCloseDays: Int?,
        retention: Retention?,
        rules: AttachmentRules,
    ) = MemoTypeSettings(
        name,
        code,
        null,
        "sequential-approval",
        RoutePolicy.INITIATOR_DEFINED,
        stepUpOnApprove = false,
        retention = retention,
        attachmentRules = rules,
        autoCloseDays = autoCloseDays,
    )
}
