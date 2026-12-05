package com.memo.memo

import com.memo.memo.internal.MemoFields
import com.memo.memo.internal.MemoLinks
import com.memo.memo.internal.Memos
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.sql.SQLException
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * A follow-up memo on create (design E05 §13, X5; test plan E05 T5, `MemoFollowUpIT`): the draft and its FOLLOWS_UP link
 * are made in one transaction with `memo.created` and `memo.link.added`; a draft, a discarded memo, an unreadable one and
 * one that does not exist are refused (the last two alike) and nothing is created; another tenant's memo is never found,
 * and the links table keeps tenants apart.
 */
class MemoFollowUpIT : MemoIntegrationTest() {
    @Autowired lateinit var memos: Memos

    @Autowired lateinit var links: MemoLinks

    @Test
    fun `a draft that follows up a rejected memo is created with its link, both audited in the create's transaction`() {
        val alice = person()
        val bob = person()
        val rejected = decided(alice, bob, "reject")
        val reference = get(rejected, alice.session).json()["reference"].asString()

        val key = UUID.randomUUID().toString()
        val created = followUp(alice, rejected, key)
        assertThat(created).hasStatus(HttpStatus.CREATED)
        val draft = created.json()
        val id = draft["id"].asString()
        assertThat(draft["status"].asString()).isEqualTo("DRAFT")
        val link = draft["links"].single()
        assertThat(link["kind"].asString()).isEqualTo("FOLLOWS_UP")
        assertThat(link["memoId"].asString()).isEqualTo(rejected)
        assertThat(link["reference"].asString()).isEqualTo(reference)
        // Seen from the rejected memo, by its initiator, who may read both.
        assertThat(get(rejected, alice.session).json()["linkedFrom"].toList().map { it["memoId"].asString() }).containsExactly(id)

        val createdEntry = Audit.assertAudited(tenant.id, "memo.created", id, alice.id.toString())
        val linkEntry = Audit.assertAudited(tenant.id, "memo.link.added", id, alice.id.toString())
        assertThat(linkEntry.canonical).contains(rejected).contains("FOLLOWS_UP")
        // One request, one transaction: the same correlation, one entry after the other in the chain.
        assertThat(linkEntry.correlationId).isEqualTo(createdEntry.correlationId)
        assertThat(linkEntry.seq).isEqualTo(createdEntry.seq + 1)
        Audit.assertChainValid(tenant.id)

        // The same key again: the same draft, and still one link.
        val replay = followUp(alice, rejected, key)
        assertThat(replay.json()["id"].asString()).isEqualTo(id)
        assertThat(linkRows(id)).isEqualTo(1)
    }

    @Test
    fun `an approved memo the creator only approved can be followed up too`() {
        val alice = person()
        val bob = person()
        val approved = decided(alice, bob, "approve")
        val created = followUp(bob, approved)
        assertThat(created).hasStatus(HttpStatus.CREATED)
        assertThat(created.json()["links"][0]["memoId"].asString()).isEqualTo(approved)
    }

    @Test
    fun `a draft, a discarded, an unreadable or a missing target is refused, the last two alike, and nothing is created`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val ownDraft = aDraft(alice)
        val discarded = aDraft(alice)
        assertThat(post("/api/v1/memos/$discarded/discard", alice.session)).hasStatusOk()
        val othersDraft = aDraft(carol)
        val othersApproved = decided(carol, bob, "approve")
        val secret = decided(person(clearance = 1), person(clearance = 1), "approve", rank = 1)
        val before = memoRows()
        val audited = userEntries().size

        assertThat(followUp(alice, ownDraft).errors()).containsExactly("followsUpId:FOLLOW_UP_TARGET_STATE")
        assertThat(followUp(alice, discarded).errors()).containsExactly("followsUpId:FOLLOW_UP_TARGET_STATE")
        listOf(othersDraft, othersApproved, secret, UUID.randomUUID().toString()).forEach { target ->
            val refused = followUp(alice, target)
            assertThat(refused).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
            assertThat(refused.errors()).describedAs(target).containsExactly("followsUpId:LINK_TARGET_UNREADABLE")
            // One answer for "cannot read" and "does not exist": nothing in the body tells them apart.
            assertThat(refused.response.contentAsString).doesNotContain(target)
        }
        assertThat(memoRows()).isEqualTo(before)
        assertThat(userEntries()).hasSize(audited)
    }

    @Test
    fun `the draft and its link are written together or not at all`() {
        val alice = person()
        val bob = person()
        val rejected = decided(alice, bob, "reject")
        val type = UUID.fromString(generalType(alice.session))
        val before = memoRows()
        val audited = userEntries().size

        // Everything the create does, then a failure before commit: neither the draft, the link nor an audit entry stays.
        val failed =
            runCatching {
                asUser(alice.account) {
                    val target = links.followUpTarget(UUID.fromString(rejected))
                    val memo = memos.create(MemoFields("Follow-up", type, null))
                    links.followUp(memo.id, target)
                    error("roll back after the link")
                }
            }
        assertThat(failed.exceptionOrNull()).hasMessage("roll back after the link")
        assertThat(memoRows()).isEqualTo(before)
        assertThat(userEntries()).hasSize(audited)
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            assertThat(c.long("select count(*) from memo_link where target_memo_id = ?", UUID.fromString(rejected))).isZero()
        }
        Audit.assertChainValid(tenant.id)
    }

    @Test
    fun `an edit cannot set a follow-up`() {
        val alice = person()
        val bob = person()
        val rejected = decided(alice, bob, "reject")
        val draft = aDraft(alice)
        val version = get(draft, alice.session).json()["version"].asLong()
        val body = """{"subject":"Memo","typeId":"${generalType(alice.session)}","followsUpId":"$rejected"}"""
        assertThat(put("/api/v1/memos/$draft", alice.session, body, version).errors()).containsExactly("followsUpId:CREATE_ONLY")
        assertThat(linkRows(draft)).isZero()
    }

    @Test
    fun `another tenant's memo is never found, and the links table keeps tenants apart`() {
        val alice = person()
        val bob = person()
        val rejected = decided(alice, bob, "reject")
        val followUp = followUp(alice, rejected).json()["id"].asString()

        val other = registry.aTestTenant(transactions, settings, "followb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, intruder.email, password)
        val type =
            mvc
                .get()
                .uri("/api/v1/memo-types")
                .with(onHost(other.slug))
                .cookie(session)
                .exchange()
                .json()
                .first { it["name"].asString() == "General memo" }["id"]
                .asString()
        val refused =
            mvc.sendJson(
                HttpMethod.POST,
                other,
                "/api/v1/memos",
                session,
                """{"subject":"Memo","typeId":"$type","followsUpId":"$rejected"}""",
                mapOf("Idempotency-Key" to UUID.randomUUID().toString()),
            )
        assertThat(refused.errors()).containsExactly("followsUpId:LINK_TARGET_UNREADABLE")

        val followUpId = UUID.fromString(followUp)
        AppRoleJdbc.inTransaction(other.id) { c ->
            assertThat(c.long("select count(*) from memo_link where memo_id = ?", followUpId)).isZero()
            assertThat(c.long("select count(*) from memo where initiator_id = ?", intruder.id.value)).isZero()
            assertThat(c.update("update memo_link set removed_at = now() where memo_id = ?", followUpId)).isZero()
        }
        val written =
            runCatching {
                AppRoleJdbc.inTransaction(other.id) { c ->
                    c.update(
                        """
                        insert into memo_link (id, tenant_id, memo_id, target_memo_id, kind, created_by, created_at)
                        values (?, ?, ?, ?, 'FOLLOWS_UP', ?, ?)
                        """,
                        UUID.randomUUID(),
                        tenant.id.value,
                        followUpId,
                        UUID.fromString(rejected),
                        intruder.id.value,
                        OffsetDateTime.now(ZoneOffset.UTC),
                    )
                }
            }
        assertThat(written.exceptionOrNull()).isInstanceOf(SQLException::class.java)
    }

    private fun followUp(
        who: Person,
        target: String,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult =
        create(who.session, """{"subject":"Follow-up","typeId":"${generalType(who.session)}","followsUpId":"$target"}""", key)

    /** A memo of [initiator] that [approver] decided with [action] (`approve` or `reject`), so it is numbered. */
    private fun decided(
        initiator: Person,
        approver: Person,
        action: String,
        rank: Int = 0,
    ): String {
        val id = aDraft(initiator, rank)
        assertThat(uploadDocument(id, initiator.session)).hasStatus(HttpStatus.CREATED)
        assertThat(route(id, initiator, approver)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        val task = get(id, approver.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/$action", approver.session, """{"remark":"Decided"}""")).hasStatusOk()
        return id
    }

    /**
     * The audit entries of people: a memo approved earlier in a test has its final record rendered in the background, and
     * that SYSTEM entry (`memo.rendition.created`) may land at any time, so a refusal is checked against these only.
     */
    private fun userEntries() = Audit.entries(tenant.id).filter { it.actorType != "SYSTEM" }

    private fun memoRows(): Long = AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from memo") }

    private fun linkRows(memo: String): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from memo_link where memo_id = ?", UUID.fromString(memo)) }
}
