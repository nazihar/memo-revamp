package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode

/**
 * Inbox, boxes and history (test plan E01, T7): my open tasks newest first with keyset pages and a restricted placeholder
 * once I may no longer see the memo; the initiator's drafts, sent (with who holds each) and closed boxes; the history
 * grouped by round with earlier rounds marked.
 */
class MemoInboxIT : MemoIntegrationTest() {
    @Autowired lateinit var tenantDsl: TenantDsl

    private fun submitted(
        initiator: Person,
        rank: Int = 0,
        vararg approvers: Person,
    ): String {
        val id = aDraft(initiator, rank)
        uploadDocument(id, initiator.session)
        route(id, initiator, *approvers)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    @Test
    fun `the inbox lists my open tasks newest first, in pages, and hides memos I may no longer see`() {
        val alice = person(clearance = 1)
        val bob = person(clearance = 1)
        val carol = person(clearance = 1)
        val older = submitted(alice, 0, bob, carol)
        val newer = submitted(alice, 1, bob)

        val all = read("/api/v1/inbox/tasks", bob.session).json()["items"]
        assertThat(all.size()).isEqualTo(2)
        assertThat(all[0]["memo"]["id"].asString()).isEqualTo(newer)
        assertThat(all[1]["memo"]["id"].asString()).isEqualTo(older)
        assertThat(all[1]["memo"]["subject"].asString()).isEqualTo("Memo")
        assertThat(read("/api/v1/inbox/tasks", carol.session).json()["items"].size()).isZero()

        val first = read("/api/v1/inbox/tasks?limit=1", bob.session).json()
        assertThat(first["items"][0]["memo"]["id"].asString()).isEqualTo(newer)
        val second = read("/api/v1/inbox/tasks?limit=1&cursor=${first["nextCursor"].asString()}", bob.session).json()
        assertThat(second["items"][0]["memo"]["id"].asString()).isEqualTo(older)
        assertThat(second.absent("nextCursor")).isTrue()
        assertThat(read("/api/v1/inbox/tasks?cursor=not-a-cursor", bob.session)).hasStatus(HttpStatus.BAD_REQUEST)

        // Bob's clearance drops below the newer memo's classification: its row stays, as a placeholder.
        clear(bob.id, 0)
        val restricted = read("/api/v1/inbox/tasks", bob.session).json()["items"][0]["memo"]
        assertThat(restricted["restricted"].asBoolean()).isTrue()
        assertThat(restricted.absent("subject")).isTrue()
        assertThat(get(newer, bob.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `drafts, sent with holders, and closed boxes list only my memos`() {
        val alice = person()
        val bob = person()
        val draft = aDraft(alice)
        val sent = submitted(alice, 0, bob)
        val discarded = aDraft(alice)
        post("/api/v1/memos/$discarded/discard", alice.session)
        aDraft(bob)

        fun box(name: String) = read("/api/v1/memos?box=$name", alice.session).json()["items"]
        assertThat(box("drafts").let { items -> (0 until items.size()).map { items[it]["id"].asString() } }).containsExactly(draft)
        val sentItems = box("sent")
        assertThat(sentItems.size()).isEqualTo(1)
        assertThat(sentItems[0]["id"].asString()).isEqualTo(sent)
        assertThat(sentItems[0]["holders"][0]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(box("closed")[0]["id"].asString()).isEqualTo(discarded)
        assertThat(read("/api/v1/memos?box=everything", alice.session)).hasStatus(HttpStatus.BAD_REQUEST)

        val firstDraft = read("/api/v1/memos?box=drafts&limit=1", bob.session).json()
        assertThat(firstDraft["items"].size()).isEqualTo(1)
        assertThat(firstDraft.absent("nextCursor")).isTrue()
    }

    @Test
    fun `the history groups actions by round, newest round first, with the document each was bound to`() {
        val alice = person()
        val bob = person()
        val stranger = person()
        val id = submitted(alice, 0, bob)
        val task = get(id, bob.session).json()["myTask"]["id"].asString()
        post("/api/v1/tasks/$task/return", bob.session, """{"remark":"Add the annex"}""")
        uploadDocument(id, alice.session, Samples.docx("<doc>v2</doc>"))
        post("/api/v1/memos/$id/resubmit", alice.session)

        val history = read("/api/v1/memos/$id/history", bob.session)
        assertThat(history).hasStatusOk()
        val rounds = history.json()
        assertThat(rounds.size()).isEqualTo(2)
        assertThat(rounds[0]["round"].asInt()).isEqualTo(2)
        assertThat(rounds[0]["current"].asBoolean()).isTrue()
        assertThat(rounds[0]["actions"][0]["kind"].asString()).isEqualTo("RESUBMIT")
        assertThat(rounds[0]["actions"][0]["documentNumber"].asInt()).isEqualTo(2)
        assertThat(rounds[1]["current"].asBoolean()).isFalse()
        val round1 = rounds[1]["actions"]
        assertThat(round1[0]["kind"].asString()).isEqualTo("SUBMIT")
        assertThat(round1[1]["kind"].asString()).isEqualTo("RETURN")
        assertThat(round1[1]["remark"].asString()).isEqualTo("Add the annex")
        assertThat(round1[1]["actor"]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(round1[1]["documentNumber"].asInt()).isEqualTo(1)
        assertThat(read("/api/v1/memos/$id/history", stranger.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/memos/${aDraft(alice)}/history", alice.session).json().size()).isZero()
    }

    @Test
    fun `the sent box filters by status, and a returned memo carries its latest return with the remark`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val inReview = submitted(alice, 0, bob)
        val returned = submitted(alice, 0, bob)
        val twice = submitted(alice, 0, carol)
        aDraft(alice)

        fun task(
            memo: String,
            who: Person,
        ) = get(memo, who.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/${task(returned, bob)}/return", bob.session, """{"remark":"Add the annex"}""")).hasStatusOk()
        // Returned, resubmitted and returned again: the second return is the one shown, from its own round.
        assertThat(post("/api/v1/tasks/${task(twice, carol)}/return", carol.session, """{"remark":"Recheck with 4.2"}""")).hasStatusOk()
        uploadDocument(twice, alice.session, Samples.docx("<doc>v2</doc>"))
        assertThat(post("/api/v1/memos/$twice/resubmit", alice.session)).hasStatusOk()
        assertThat(post("/api/v1/tasks/${task(twice, carol)}/return", carol.session, """{"remark":"Second thoughts"}""")).hasStatusOk()
        inOtherTenant { other -> other.execute("update memo set initiator_id = '${alice.id}'") }

        fun sent(query: String) = read("/api/v1/memos?box=sent$query", alice.session).json()["items"]

        fun ids(items: JsonNode) = (0 until items.size()).map { items[it]["id"].asString() }

        assertThat(ids(sent(""))).containsExactlyInAnyOrder(inReview, returned, twice)
        val inReviewOnly = sent("&status=IN_REVIEW")
        assertThat(ids(inReviewOnly)).containsExactly(inReview)
        assertThat(inReviewOnly[0]["holders"][0]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(inReviewOnly[0].absent("returned")).isTrue()

        val returnedOnly = sent("&status=RETURNED")
        assertThat(ids(returnedOnly)).containsExactly(twice, returned)
        val byRemark = (0 until returnedOnly.size()).associate { returnedOnly[it]["id"].asString() to returnedOnly[it]["returned"] }
        assertThat(byRemark.getValue(returned)["remark"].asString()).isEqualTo("Add the annex")
        assertThat(byRemark.getValue(returned)["by"]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(byRemark.getValue(twice)["remark"].asString()).isEqualTo("Second thoughts")
        assertThat(byRemark.getValue(twice)["by"]["id"].asString()).isEqualTo(carol.id.toString())
        assertThat(byRemark.values.map { it["by"]["name"].asString() }).doesNotContain("")
        assertThat(byRemark.values.map { it["at"].asString() }).doesNotContainNull()
        assertThat((0 until returnedOnly.size()).map { returnedOnly[it]["holders"].size() }).containsOnly(0)

        val firstReturned = read("/api/v1/memos?box=sent&status=RETURNED&limit=1", alice.session).json()
        val nextReturned = "/api/v1/memos?box=sent&status=RETURNED&limit=1&cursor=${firstReturned["nextCursor"].asString()}"
        assertThat(ids(read(nextReturned, alice.session).json()["items"])).containsExactly(returned)

        val drafts = read("/api/v1/memos?box=drafts&status=RETURNED", alice.session)
        assertThat(drafts).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(drafts.errors()).containsExactly("status:NOT_ALLOWED")
        assertThat(read("/api/v1/memos?box=closed&status=IN_REVIEW", alice.session)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(read("/api/v1/memos?box=sent&status=DRAFT", alice.session)).hasStatus(HttpStatus.BAD_REQUEST)
    }

    /**
     * A second tenant with a memo returned there (by its own people); [block] then runs as that tenant's administrator
     * with its tenant DSL, so it can move rows onto this tenant's user ids. This tenant comes back afterwards.
     */
    private fun inOtherTenant(block: (DSLContext) -> Unit) {
        val (home, homeAdmin) = tenant to admin
        tenant = registry.aTestTenant(transactions, settings, "other", mfaRequired = false)
        admin = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        try {
            val initiator = person()
            val approver = person()
            val memo = submitted(initiator, 0, approver)
            val task = get(memo, approver.session).json()["myTask"]["id"].asString()
            assertThat(post("/api/v1/tasks/$task/return", approver.session, """{"remark":"Elsewhere"}""")).hasStatusOk()
            asUser(admin) { block(tenantDsl.current()) }
        } finally {
            tenant = home
            admin = homeAdmin
        }
    }
}
