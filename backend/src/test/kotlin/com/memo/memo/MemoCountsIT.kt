package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.memo.internal.MemoAttachmentPurpose
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/**
 * The counts and dates of the memo view (design E05 §13, X7; test plan E05 T4, `MemoCountsIT`): each count equals the
 * length of its list as the same reader sees it (restricted attachments included, links to memos the reader cannot open
 * left out, remarks made before E03 included); `submittedAt` is the first submission and `endedAt` when the memo ended,
 * in every way it can end; attachments carry `addedAt`, restricted ones too.
 */
class MemoCountsIT : MemoIntegrationTest() {
    @Autowired lateinit var tenantDsl: TenantDsl

    @Test
    fun `each count equals the length of its list for the same reader, restricted attachments included`() {
        val alice = person(clearance = 1)
        val bob = person()
        val carol = person()
        val memo = submitted(alice, bob, remark = "For your approval")
        val first = note(memo, alice, "Annex A attached.")
        note(memo, alice, "Annex A and B attached.", correcting = first)
        assertThat(act(memo, bob, "return", "Add the security schedule")).hasStatusOk()
        attach(memo, alice, "Open annex.pdf")
        val secret = attach(memo, alice, "Security schedule, board only.pdf")
        restrict(memo, alice, secret)
        remarkBeforeE03(memo, "A remark from before the note sheet")
        assertThat(post("/api/v1/memos/$memo/resubmit", alice.session, """{"remark":"Schedule added"}""")).hasStatusOk()
        note(memo, bob, "Reading it now.")

        // A link to a memo Bob cannot open, and a link to this one from a memo he can.
        val hidden = submitted(alice, carol)
        link(memo, alice, reference(hidden, alice))
        val follower = aDraft(alice)
        link(follower, alice, reference(memo, alice), "FOLLOWS_UP")
        uploadDocument(follower, alice.session)
        route(follower, alice, bob)
        assertThat(post("/api/v1/memos/$follower/submit", alice.session)).hasStatusOk()

        for (reader in listOf(alice, bob)) {
            val view = get(memo, reader.session).json()
            val counts = view["counts"]
            val entries = read("/api/v1/memos/$memo/notes", reader.session).json()["entries"]
            val attachments = read("/api/v1/memos/$memo/attachments", reader.session).json()
            assertThat(counts["notes"].asInt()).isEqualTo(entries.size())
            assertThat(counts["noteRounds"].asInt()).isEqualTo(
                entries
                    .items()
                    .map { it["round"].asInt() }
                    .toSet()
                    .size,
            )
            assertThat(counts["attachments"].asInt()).isEqualTo(attachments.size())
            assertThat(counts["links"].asInt()).isEqualTo(view["links"].size() + view["linkedFrom"].size())
        }
        val bobs = get(memo, bob.session).json()["counts"]
        // The remark before E03 is an entry of its own; notes span both rounds.
        val entries = read("/api/v1/memos/$memo/notes", bob.session).json()["entries"]
        assertThat(entries.items().map { it["id"].asString() }).anyMatch { it.startsWith("action-") }
        assertThat(bobs["noteRounds"].asInt()).isEqualTo(2)
        assertThat(bobs["attachments"].asInt()).isEqualTo(2)
        assertThat(bobs["links"].asInt()).isEqualTo(1)
        assertThat(get(memo, alice.session).json()["counts"]["links"].asInt()).isEqualTo(2)

        // Attachments carry when they were added; a restricted one too, still without its title.
        val listed = read("/api/v1/memos/$memo/attachments", bob.session)
        assertThat(listed.response.contentAsString).doesNotContain("Security schedule")
        val added = addedAt(memo)
        listed.json().items().forEach { row ->
            assertThat(Instant.parse(row["addedAt"].asString())).isEqualTo(added[UUID.fromString(row["id"].asString())])
        }
        assertThat(
            listed
                .json()
                .items()
                .single { it["restricted"].asBoolean() }["id"]
                .asString(),
        ).isEqualTo(secret)
    }

    @Test
    fun `a draft has no counts and no dates, a memo in review only its submission`() {
        val alice = person()
        val bob = person()
        val draft = aDraft(alice)
        val view = get(draft, alice.session).json()
        assertThat(view["counts"].toString()).isEqualTo("""{"notes":0,"noteRounds":0,"attachments":0,"links":0}""")
        assertThat(view.absent("submittedAt")).isTrue()
        assertThat(view.absent("endedAt")).isTrue()

        val memo = submitted(alice, bob)
        assertThat(act(memo, bob, "return", "Not yet")).hasStatusOk()
        assertThat(post("/api/v1/memos/$memo/resubmit", alice.session)).hasStatusOk()
        val live = get(memo, alice.session).json()
        assertThat(Instant.parse(live["submittedAt"].asString())).isEqualTo(actionAt(memo, "SUBMIT", first = true))
        assertThat(live.absent("endedAt")).isTrue()
    }

    @Test
    fun `an ended memo says when it ended and when it was first submitted`() {
        val alice = person()
        val bob = person()

        val approved = submitted(alice, bob)
        assertThat(act(approved, bob, "approve")).hasStatusOk()
        assertDates(approved, alice, memoColumn(approved, "approved_at"))
        assertThat(post("/api/v1/memos/$approved/close", alice.session, "{}")).hasStatusOk()
        assertDates(approved, alice, memoColumn(approved, "closed_at"))

        val rejected = submitted(alice, bob)
        assertThat(act(rejected, bob, "reject", "Out of budget")).hasStatusOk()
        assertDates(rejected, bob, actionAt(rejected, "REJECT"))

        val withdrawn = submitted(alice, bob)
        assertThat(post("/api/v1/memos/$withdrawn/withdraw", alice.session, """{"remark":"No longer needed"}""")).hasStatusOk()
        assertDates(withdrawn, alice, actionAt(withdrawn, "WITHDRAW"))

        val discarded = aDraft(alice)
        assertThat(post("/api/v1/memos/$discarded/discard", alice.session)).hasStatusOk()
        val view = get(discarded, alice.session).json()
        assertThat(view.absent("submittedAt")).isTrue()
        assertThat(Instant.parse(view["endedAt"].asString())).isEqualTo(memoColumn(discarded, "updated_at"))
    }

    private fun assertDates(
        memo: String,
        reader: Person,
        endedAt: Instant,
    ) {
        val view = get(memo, reader.session).json()
        assertThat(Instant.parse(view["submittedAt"].asString())).isEqualTo(actionAt(memo, "SUBMIT", first = true))
        assertThat(Instant.parse(view["endedAt"].asString())).isEqualTo(endedAt)
    }

    private fun submitted(
        initiator: Person,
        vararg approvers: Person,
        remark: String? = null,
    ): String {
        val id = aDraft(initiator)
        uploadDocument(id, initiator.session)
        route(id, initiator, *approvers)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session, remark?.let { """{"remark":"$it"}""" } ?: "{}")).hasStatusOk()
        return id
    }

    private fun act(
        memo: String,
        approver: Person,
        action: String,
        remark: String? = null,
    ): MvcTestResult {
        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        return post("/api/v1/tasks/$task/$action", approver.session, remark?.let { """{"remark":"$it"}""" } ?: "{}")
    }

    private fun note(
        memo: String,
        who: Person,
        text: String,
        correcting: String? = null,
    ): String {
        val body = """{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"$text"}]}]}"""
        val corrects = correcting?.let { ""","correctsId":"$it","reason":"Annex B was missing"""" }.orEmpty()
        val posted = post("/api/v1/memos/$memo/notes", who.session, """{"body":$body$corrects}""")
        assertThat(posted).hasStatus(HttpStatus.CREATED)
        return posted.json()["id"].asString()
    }

    private fun attach(
        memo: String,
        who: Person,
        name: String,
    ): String {
        val uploaded = upload(who.session, Samples.pdf(), "/api/v1/files?purpose=${MemoAttachmentPurpose.KEY}&owner=$memo", name)
        assertThat(uploaded).hasStatus(HttpStatus.CREATED)
        return read(
            "/api/v1/memos/$memo/attachments",
            who.session,
        ).json().items().first { it["title"]?.asString() == name }["id"].asString()
    }

    /** Raises [attachment] above the memo's level, beyond what a reader cleared at 0 may open. */
    private fun restrict(
        memo: String,
        who: Person,
        attachment: String,
    ) {
        val version = read("/api/v1/memos/$memo/attachments", who.session).json().items().first { it["id"].asString() == attachment }
        assertThat(
            mvc.sendJson(
                HttpMethod.PATCH,
                tenant,
                "/api/v1/memos/$memo/attachments/$attachment",
                who.session,
                """{"classificationId":"${levels()[1].id}"}""",
                mapOf("If-Match" to "\"${version["version"].asLong()}\""),
            ),
        ).hasStatusOk()
    }

    /** An action with a remark and no note entry, as the actions before E03 were (shown on the note sheet on its own). */
    private fun remarkBeforeE03(
        memo: String,
        remark: String,
    ) {
        transactions.inTenant(tenant.id) {
            tenantDsl.current().execute(
                """
                insert into workflow_action (id, tenant_id, instance_id, seq, round, kind, actor_id, remark, occurred_at)
                select gen_random_uuid(), m.tenant_id, m.workflow_instance_id,
                       (select max(seq) + 1 from workflow_action a where a.instance_id = m.workflow_instance_id),
                       m.current_round, 'REASSIGN', m.initiator_id, ?, now()
                from memo m where m.id = ?::uuid
                """,
                remark,
                memo,
            )
        }
    }

    private fun link(
        from: String,
        who: Person,
        reference: String,
        kind: String = "REFERS_TO",
    ) {
        assertThat(post("/api/v1/memos/$from/links", who.session, """{"targetReference":"$reference","kind":"$kind"}""")).hasStatusOk()
    }

    private fun reference(
        memo: String,
        who: Person,
    ): String = get(memo, who.session).json()["reference"].asString()

    private fun addedAt(memo: String): Map<UUID, Instant> =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select id, added_at from memo_attachment where memo_id = ?").use {
                it.setObject(1, UUID.fromString(memo))
                it.executeQuery().use { rs ->
                    generateSequence {
                        if (rs.next()) {
                            rs.getObject(
                                1,
                                UUID::class.java,
                            ) to rs.getTimestamp(2).toInstant()
                        } else {
                            null
                        }
                    }.toMap()
                }
            }
        }

    /** The first or last action of [kind] on [memo]'s instance. */
    private fun actionAt(
        memo: String,
        kind: String,
        first: Boolean = false,
    ): Instant =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            val pick = if (first) "min" else "max"
            c
                .prepareStatement(
                    "select $pick(a.occurred_at) from workflow_action a join memo m on m.workflow_instance_id = a.instance_id " +
                        "where m.id = ? and a.kind = ?",
                ).use {
                    it.setObject(1, UUID.fromString(memo))
                    it.setString(2, kind)
                    it.executeQuery().use { rs -> rs.next().let { rs.getTimestamp(1).toInstant() } }
                }
        }

    private fun memoColumn(
        memo: String,
        column: String,
    ): Instant =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select $column from memo where id = ?").use {
                it.setObject(1, UUID.fromString(memo))
                it.executeQuery().use { rs -> rs.next().let { rs.getTimestamp(1).toInstant() } }
            }
        }
}

private fun JsonNode.items(): List<JsonNode> = (0 until size()).map { get(it) }
