package com.memo.memo

import com.memo.memo.internal.MemoStore
import com.memo.memo.internal.ParticipantKind
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * Declared interests on memos (design E04 §4.4, test plan T4): the initiator lists interested people while the memo is
 * theirs, who then cannot be on the route; an approver stands aside on their task with a reason, and their step waits
 * for an administrator (the initiator chose them). Audited with ids only. The memo view lists them in full
 * (`interestDetails`, redesign E11 T1): when, whether they stood aside, and why for readers who see the memo in full.
 */
class MemoInterestsIT : MemoIntegrationTest() {
    @Autowired lateinit var store: MemoStore

    @Test
    fun `the interests in full give each person's time and who stood aside, and the reason only to full readers`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val officer = person()
        val id = aDraft(alice)
        assertThat(post("/api/v1/memos/$id/interests", alice.session, """{"userId":"${carol.id}","reason":"Beneficiary"}""")).hasStatusOk()
        uploadDocument(id, alice.session)
        route(id, alice, bob)
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        val task = get(id, bob.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/recuse", bob.session, """{"remark":"I am the guarantor"}""")).hasStatusOk()

        val view = get(id, alice.session).json()
        val details = view["interestDetails"].toList().associateBy { it["person"]["id"].asString() }
        assertThat(details.keys).containsExactlyInAnyOrder(bob.id.toString(), carol.id.toString())
        val listed = details.getValue(carol.id.toString())
        assertThat(listed["person"]["name"].asString()).isEqualTo(carol.account.displayName)
        assertThat(listed["stoodAside"].asBoolean()).isFalse()
        assertThat(listed["reason"].asString()).isEqualTo("Beneficiary")
        assertThat(listed.absent("at")).isFalse()
        val stood = details.getValue(bob.id.toString())
        assertThat(stood["stoodAside"].asBoolean()).isTrue()
        assertThat(stood["reason"].asString()).isEqualTo("I am the guarantor")
        // `interests` keeps its shape for old clients: names only.
        assertThat(view["interests"].toList().flatMap { it.propertyNames() }.toSet()).containsExactlyInAnyOrder("id", "name")

        // A committee officer reading the memo in the queue (ADR-0059) sees who and when, not why.
        asUser(admin) { store.addParticipant(UUID.fromString(id), officer.id, ParticipantKind.FORUM, OffsetDateTime.now(ZoneOffset.UTC)) }
        val forum = get(id, officer.session).json()
        assertThat(forum["readingAs"].asString()).isEqualTo("FORUM")
        assertThat(forum["interestDetails"].size()).isEqualTo(2)
        assertThat(forum["interestDetails"].toList().all { it.absent("reason") && !it.absent("at") }).isTrue()
        assertThat(forum["interestDetails"].toList().count { it["stoodAside"].asBoolean() }).isEqualTo(1)
    }

    @Test
    fun `the initiator lists interested people, who cannot be approvers`() {
        val alice = person()
        val bob = person()
        val stranger = person()
        val id = aDraft(alice)

        assertThat(
            post("/api/v1/memos/$id/interests", alice.session, """{"userId":"${bob.id}"}""").errors(),
        ).containsExactly("reason:required")
        val declared = post("/api/v1/memos/$id/interests", alice.session, """{"userId":"${bob.id}","reason":"Beneficiary"}""")
        assertThat(declared).hasStatusOk()
        assertThat(declared.json()["interests"][0]["id"].asString()).isEqualTo(bob.id.toString())
        Audit.assertAudited(tenant.id, "memo.interest.declared", id, alice.id.toString())
        assertThat(
            post("/api/v1/memos/$id/interests", stranger.session, """{"userId":"${bob.id}","reason":"x"}"""),
        ).hasStatus(HttpStatus.NOT_FOUND)

        assertThat(route(id, alice, bob).errors()).containsExactly("route[0]:interested")

        val removed = mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/memos/$id/interests/${bob.id}", alice.session)
        assertThat(removed.json()["interests"].size()).isZero()
        Audit.assertAudited(tenant.id, "memo.interest.removed", id, alice.id.toString())
        assertThat(route(id, alice, bob)).hasStatusOk()
    }

    @Test
    fun `an approver stands aside with a reason, and their step waits for an administrator`() {
        val alice = person()
        val bob = person()
        val id = aDraft(alice)
        uploadDocument(id, alice.session)
        route(id, alice, bob)
        post("/api/v1/memos/$id/submit", alice.session)
        val view = get(id, bob.session).json()
        assertThat((0 until view["allowedActions"].size()).map { view["allowedActions"][it].asString() }).contains("RECUSE")
        val task = view["myTask"]["id"].asString()

        assertThat(post("/api/v1/tasks/$task/recuse", bob.session, """{"remark":" "}""").errors()).containsExactly("reason:required")
        val recused = post("/api/v1/tasks/$task/recuse", bob.session, """{"remark":"I am the guarantor"}""")
        assertThat(recused).hasStatusOk()
        assertThat(recused.json()["interests"][0]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(recused.json()["holders"].size()).isZero()
        Audit.assertAudited(tenant.id, "memo.interest.declared", id, bob.id.toString())
        Audit.assertAudited(tenant.id, "workflow.task.recused", task, bob.id.toString())
    }
}
