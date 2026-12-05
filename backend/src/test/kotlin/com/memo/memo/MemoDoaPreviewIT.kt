package com.memo.memo

import com.memo.testsupport.DoaMembersIntegrationTest
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode

/**
 * Who the DoA still needs (design E05 §13, X6; test plan E05 T6, `MemoDoaPreviewIT`): each group of the initiator's
 * preview lists the positions and roles its rule names, with their holders today (none for a vacant position) and
 * whether the route reaches them, by naming the position or reaching someone it resolves to. Only the initiator previews;
 * anyone else, in this tenant or another, gets 404.
 */
class MemoDoaPreviewIT : DoaMembersIntegrationTest() {
    @Test
    fun `a route without the Managing Director shows him missing, with his holder, and the vacant deputy without one`() {
        val id = aDraft(alice)
        assertThat(route(id, alice, dave)).hasStatusOk()

        val answer = preview(id)
        val groups = answer["groups"]
        assertThat(groups[0]["covered"].asInt()).isEqualTo(1)
        // The general type does not check the route against the DoA: the preview only informs (redesign E05 T18).
        assertThat(answer["enforced"].asBoolean()).isFalse()
        val (dmdMember, roleMember) = groups[0]["members"].toList()
        assertThat(dmdMember["kind"].asString()).isEqualTo("POSITION")
        assertThat(dmdMember["id"].asString()).isEqualTo(dmd.toString())
        assertThat(dmdMember["title"].asString()).isEqualTo("DMD")
        assertThat(dmdMember["holder"]["id"].asString()).isEqualTo(dave.id.toString())
        assertThat(dmdMember["holder"]["name"].asString()).isNotBlank()
        assertThat(dmdMember["onRoute"].asBoolean()).isTrue()
        assertThat(roleMember["kind"].asString()).isEqualTo("ROLE")
        assertThat(roleMember["id"].asString()).isEqualTo(role.toString())
        assertThat(roleMember["title"].asString()).isEqualTo(roleName)
        assertThat(roleMember["holder"]["id"].asString()).isEqualTo(erin.id.toString())
        assertThat(roleMember["onRoute"].asBoolean()).isFalse()

        assertThat(groups[1]["covered"].asInt()).isZero()
        val (mdMember, deputyMember) = groups[1]["members"].toList()
        assertThat(mdMember["kind"].asString()).isEqualTo("POSITION")
        assertThat(mdMember["id"].asString()).isEqualTo(md.toString())
        assertThat(mdMember["title"].asString()).isEqualTo("Managing Director")
        assertThat(mdMember["holder"]["id"].asString()).isEqualTo(frank.id.toString())
        assertThat(mdMember["onRoute"].asBoolean()).isFalse()
        assertThat(deputyMember["title"].asString()).isEqualTo("Deputy MD")
        assertThat(deputyMember.absent("holder")).isTrue()
        assertThat(deputyMember["onRoute"].asBoolean()).isFalse()
    }

    @Test
    fun `a member is on the route when an entry names its position or reaches its holder`() {
        val id = aDraft(alice)
        val version = get(id, alice.session).json()["version"].asLong()
        // The MD by position, and Erin, who holds the role, by name.
        val body = """{"entries":[{"positionId":"$md"},{"userId":"${erin.id}"}]}"""
        assertThat(put("/api/v1/memos/$id/route", alice.session, body, version)).hasStatusOk()

        val groups = preview(id)["groups"]
        assertThat(groups[0]["members"].toList().map { it["onRoute"].asBoolean() }).containsExactly(false, true)
        assertThat(groups[1]["members"].toList().map { it["onRoute"].asBoolean() }).containsExactly(true, false)
        assertThat(groups.toList().map { it["covered"].asInt() }).containsExactly(1, 1)
    }

    @Test
    fun `only the initiator previews, and anyone else, in this tenant or another, gets 404`() {
        val id = aDraft(alice)
        assertThat(route(id, alice, dave)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/doa-preview", dave.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(post("/api/v1/memos/$id/doa-preview", person().session)).hasStatus(HttpStatus.NOT_FOUND)

        val other = registry.aTestTenant(transactions, settings, "doapreviewb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, intruder.email, password)
        assertThat(mvc.sendJson(HttpMethod.POST, other, "/api/v1/memos/$id/doa-preview", session, "{}")).hasStatus(HttpStatus.NOT_FOUND)
    }

    private fun preview(id: String): JsonNode {
        val answer = post("/api/v1/memos/$id/doa-preview", alice.session)
        assertThat(answer).hasStatusOk()
        return answer.json().also { assertThat(it["ruleName"].asString()).isEqualTo("Large credit") }
    }
}
