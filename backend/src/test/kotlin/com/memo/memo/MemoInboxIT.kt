package com.memo.memo

import com.memo.common.tenant.TenantDsl
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.RoutePolicy
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.workflow.internal.DefinitionLifecycle
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode

/**
 * Inbox, boxes and history (test plan E01, T7): my open tasks newest first with keyset pages and a restricted placeholder
 * once I may no longer see the memo; the initiator's drafts, sent (with who holds each) and closed boxes; the history
 * grouped by round with earlier rounds marked. Redesign E04 T2: each row's action, sender, memo type and watch.
 */
class MemoInboxIT : MemoIntegrationTest() {
    @Autowired lateinit var lifecycle: DefinitionLifecycle

    @Autowired lateinit var types: MemoTypes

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
    fun `each task says what it asks, who handed it on, its memo's type and whether I follow it`() {
        val tanvir = person(clearance = 1)
        val nasrin = person(clearance = 1)
        val reader = person(clearance = 1)
        val dave = person()
        val eve = person()
        val reviewed = typeWith("reviewed", reviewStep(nasrin) + "," + APPROVERS_STEP)
        val consult = typeWith("consult", APPROVERS_STEP)

        // A review step asks for a recommendation; the submitter handed it on.
        val first = submittedAs(tanvir, reviewed, 0, reader)
        val atNasrin = task(nasrin, first)
        assertThat(atNasrin["action"].asString()).isEqualTo("RECOMMEND")
        assertThat(atNasrin["from"]["id"].asString()).isEqualTo(tanvir.id.toString())
        assertThat(atNasrin["memo"]["type"]["id"].asString()).isEqualTo(reviewed)
        assertThat(atNasrin["memo"]["type"]["name"].asString()).isEqualTo("Reviewed")
        assertThat(post("/api/v1/tasks/${atNasrin["taskId"].asString()}/approve", nasrin.session)).hasStatusOk()

        // Submitted by Tanvir, recommended by Nasrin before it reached the reader: it is from Nasrin.
        val atReader = task(reader, first)
        assertThat(atReader["action"].asString()).isEqualTo("APPROVE")
        assertThat(atReader["from"]["id"].asString()).isEqualTo(nasrin.id.toString())
        assertThat(atReader["from"]["name"].asString()).isNotBlank()
        val readerTask = atReader["taskId"].asString()

        // An opinion asked for, and a question: from the reader who asked.
        assertThat(post("/api/v1/tasks/$readerTask/refer", reader.session, """{"to":["${dave.id}"],"remark":"Views?"}""")).hasStatusOk()
        val atDave = task(dave, first)
        assertThat(atDave["action"].asString()).isEqualTo("GIVE_OPINION")
        assertThat(atDave["from"]["id"].asString()).isEqualTo(reader.id.toString())
        assertThat(post("/api/v1/tasks/$readerTask/ask", reader.session, """{"to":"${tanvir.id}","remark":"Which line?"}""")).hasStatusOk()
        val atTanvir = task(tanvir, first)
        assertThat(atTanvir["action"].asString()).isEqualTo("ANSWER")
        assertThat(atTanvir["from"]["id"].asString()).isEqualTo(reader.id.toString())

        // A forward: from the person who forwarded it.
        val forwarded = submittedAs(tanvir, consult, 0, eve)
        val eveTask = task(eve, forwarded)["taskId"].asString()
        assertThat(post("/api/v1/tasks/$eveTask/forward", eve.session, """{"to":"${reader.id}","remark":"Yours"}""")).hasStatusOk()
        val fromEve = task(reader, forwarded)
        assertThat(fromEve["from"]["id"].asString()).isEqualTo(eve.id.toString())
        assertThat(fromEve["watching"].asBoolean()).isFalse()
        assertThat(put("/api/v1/memos/$forwarded/watch", reader.session, "{}", null)).hasStatusOk()
        assertThat(task(reader, forwarded)["watching"].asBoolean()).isTrue()

        // Returned and resubmitted: from the initiator again, not from the reader who returned it.
        val resubmitted = submittedAs(tanvir, consult, 0, reader)
        assertThat(post("/api/v1/tasks/${task(reader, resubmitted)["taskId"].asString()}/return", reader.session, """{"remark":"Annex"}"""))
            .hasStatusOk()
        uploadDocument(resubmitted, tanvir.session, Samples.docx("<doc>v2</doc>"))
        assertThat(post("/api/v1/memos/$resubmitted/resubmit", tanvir.session)).hasStatusOk()
        assertThat(task(reader, resubmitted)["from"]["id"].asString()).isEqualTo(tanvir.id.toString())

        // A task the workflow made alone (an escalation, here recorded as the timer would): no sender.
        val escalated = submittedAs(tanvir, consult, 0, reader)
        escalate(task(reader, escalated)["taskId"].asString())
        assertThat(task(reader, escalated).absent("from")).isTrue()

        // A memo the reader may no longer read: no subject, type or sender, and not watched, though the watch remains.
        val secret = submittedAs(tanvir, consult, 1, reader)
        assertThat(put("/api/v1/memos/$secret/watch", reader.session, "{}", null)).hasStatusOk()
        clear(reader.id, 0)
        val restricted = task(reader, secret)
        assertThat(restricted["memo"]["restricted"].asBoolean()).isTrue()
        assertThat(restricted["memo"].absent("subject")).isTrue()
        assertThat(restricted["memo"].absent("type")).isTrue()
        assertThat(restricted.absent("from")).isTrue()
        assertThat(restricted["watching"].asBoolean()).isFalse()
        assertThat(restricted["action"].asString()).isEqualTo("APPROVE")
    }

    /** A memo type routed by a new definition [key] of [steps] (the first one starts), published by a second admin. */
    private fun typeWith(
        key: String,
        steps: String,
    ): String {
        val start = Regex("\"id\":\"([a-z]+)\"").find(steps)!!.groupValues[1]
        val body = """{"schemaVersion":2,"start":"$start","steps":[$steps]}"""
        val draft = asUser(admin) { lifecycle.create(key, key, null, false, json.readTree(body)) }
        asUser(admin) { lifecycle.submit(key, 1, draft.version.revision) }
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        asUser(checker) { lifecycle.approve(key, 1, null) }
        val name = key.replaceFirstChar { it.uppercase() }
        return asUser(admin) { types.create(MemoTypeFields(name, null, false, true, key, RoutePolicy.INITIATOR_DEFINED)) }.id.toString()
    }

    private fun reviewStep(reviewer: Person) =
        """{"id":"review","type":"review","name":"Review","assignee":{"kind":"person","userId":"${reviewer.id}"},
           "actions":["RECOMMEND","RETURN"],"next":"route"}"""

    private fun submittedAs(
        initiator: Person,
        type: String,
        rank: Int,
        vararg approvers: Person,
    ): String {
        val level = levels()[rank].id
        val id = create(initiator.session, """{"subject":"Memo","typeId":"$type","classificationId":"$level"}""").json()["id"].asString()
        uploadDocument(id, initiator.session)
        route(id, initiator, *approvers)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    /** [person]'s open task on [memo], as their inbox lists it. */
    private fun task(
        person: Person,
        memo: String,
    ): JsonNode =
        read("/api/v1/inbox/tasks?limit=100", person.session)
            .json()["items"]
            .toList()
            .single { it["memo"]["id"].asString() == memo }

    /** The task as if the workflow's timer had escalated it to its holder: an ESCALATE action, and the task made with it. */
    private fun escalate(taskId: String) {
        asUser(admin) {
            val dsl = tenantDsl.current()
            dsl.execute(
                """
                insert into workflow_action (id, tenant_id, instance_id, seq, round, task_id, kind, actor_id, occurred_at)
                select gen_random_uuid(), t.tenant_id, t.instance_id,
                       (select max(a.seq) + 1 from workflow_action a where a.instance_id = t.instance_id),
                       i.current_round, t.id, 'ESCALATE', '${admin.id.value}', now()
                from workflow_task t join workflow_instance i on i.id = t.instance_id
                where t.id = '$taskId'
                """,
            )
            dsl.execute("update workflow_task set created_at = now() where id = '$taskId'")
        }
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

    private companion object {
        const val APPROVERS_STEP =
            """{"id":"route","type":"route","name":"Approvers","actions":["APPROVE","RETURN","REJECT","FORWARD","DELEGATE","ASK","REFER"],
               "next":"end"}"""
    }
}
