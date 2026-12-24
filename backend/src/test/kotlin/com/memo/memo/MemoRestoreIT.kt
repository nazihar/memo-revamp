package com.memo.memo

import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * Discarded drafts (owner's update 29): listed to their author and co-authors apart from ended memos, and brought back by
 * the author as the draft they were, once, on the record.
 */
class MemoRestoreIT : MemoAuthorFixture() {
    @Test
    fun `a discarded draft is listed on its own and comes back with its document, approvers and co-authors`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        route(memo, alice, bob)
        put("/api/v1/memos/$memo/coauthors", alice.session, """{"userIds":["${carol.id}"]}""", null)
        val kept = aDraft(alice)
        assertThat(discarded(alice)).isEmpty()

        assertThat(post("/api/v1/memos/$memo/discard", alice.session)).hasStatusOk()
        assertThat(actions(memo, alice)).containsExactly("RESTORE")
        assertThat(discarded(alice)).containsExactly(memo)
        assertThat(discarded(carol)).containsExactly(memo)
        assertThat(discarded(bob)).isEmpty()
        assertThat(listed(alice, "DRAFTS")).containsExactly(kept)
        assertThat(listed(alice, "ENDED")).isEmpty()

        val restored = post("/api/v1/memos/$memo/restore", alice.session)
        assertThat(restored).hasStatusOk()
        val view = restored.json()
        assertThat(view["status"].asString()).isEqualTo("DRAFT")
        assertThat(view.absent("document")).isFalse()
        assertThat(view["route"].size()).isEqualTo(1)
        assertThat(view["coauthors"].size()).isEqualTo(1)
        Audit.assertAudited(tenant.id, "memo.restored", memo, alice.id.toString())
        assertThat(discarded(alice)).isEmpty()
        assertThat(listed(alice, "DRAFTS")).containsExactlyInAnyOrder(memo, kept)
        assertThat(post("/api/v1/memos/$memo/submit", alice.session)).hasStatusOk()
    }

    @Test
    fun `restoring twice does it once, and only a discarded draft can be restored`() {
        val alice = person()
        val memo = aDraft(alice)
        assertThat(post("/api/v1/memos/$memo/restore", alice.session)).hasStatus(HttpStatus.CONFLICT)
        post("/api/v1/memos/$memo/discard", alice.session)

        val key = UUID.randomUUID().toString()
        assertThat(post("/api/v1/memos/$memo/restore", alice.session, key = key)).hasStatusOk()
        assertThat(post("/api/v1/memos/$memo/restore", alice.session, key = key)).hasStatusOk()
        assertThat(post("/api/v1/memos/$memo/restore", alice.session)).hasStatus(HttpStatus.CONFLICT)
        assertThat(Audit.entries(tenant.id).count { it.action == "memo.restored" }).isEqualTo(1)
    }

    @Test
    fun `nobody but the author restores it`() {
        val alice = person()
        val bob = person()
        val memo = aDraft(alice)
        put("/api/v1/memos/$memo/coauthors", alice.session, """{"userIds":["${bob.id}"]}""", null)
        post("/api/v1/memos/$memo/discard", alice.session)

        assertThat(actions(memo, bob)).isEmpty()
        assertThat(post("/api/v1/memos/$memo/restore", bob.session)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(post("/api/v1/memos/$memo/restore", person().session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(post("/api/v1/memos/$memo/restore", aStrangerElsewhere().session)).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(get(memo, alice.session).json()["status"].asString()).isEqualTo("DISCARDED")
    }

    private fun discarded(who: Person) = listed(who, "DISCARDED")

    private fun listed(
        who: Person,
        view: String,
    ): List<String> =
        post("/api/v1/inbox/memos/query", who.session, """{"view":"$view"}""").json()["items"].toList().map { it["id"].asString() }
}
