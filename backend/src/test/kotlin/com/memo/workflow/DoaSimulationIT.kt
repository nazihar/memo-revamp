package com.memo.workflow

import com.memo.identity.MfaSeeding
import com.memo.testsupport.DoaMembersIntegrationTest
import com.memo.testsupport.adminSession
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus

/**
 * The DoA simulator's members (design E05 §13, X6; test plan E05 T6, `DoaSimulationIT`): each group carries the positions
 * and roles its rule names, as the initiator's preview does, with their holders today and none for a vacant position.
 * The simulator has no route, so no member is on one. Only DoA managers and approvers simulate.
 */
class DoaSimulationIT : DoaMembersIntegrationTest() {
    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Test
    fun `the simulator's groups carry the members the rule names, with their holders`() {
        val session = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val answer = post(SIMULATE, session, """{"subjectType":"memo","initiatorId":"${alice.id}"}""")
        assertThat(answer).hasStatusOk()
        val groups = answer.json()["groups"]
        assertThat(answer.json()["ruleName"].asString()).isEqualTo("Large credit")

        val first = groups[0]["members"]
        assertThat(first.toList().map { it["kind"].asString() }).containsExactly("POSITION", "ROLE")
        assertThat(first.toList().map { it["id"].asString() }).containsExactly(dmd.toString(), role.toString())
        assertThat(first.toList().map { it["title"].asString() }).containsExactly("DMD", roleName)
        assertThat(first.toList().map { it["holder"]["id"].asString() }).containsExactly(dave.id.toString(), erin.id.toString())
        val second = groups[1]["members"]
        assertThat(second.toList().map { it["title"].asString() }).containsExactly("Managing Director", "Deputy MD")
        assertThat(second[0]["holder"]["id"].asString()).isEqualTo(frank.id.toString())
        assertThat(second[0]["holder"]["name"].asString()).isNotBlank()
        assertThat(second[1].absent("holder")).isTrue()
        assertThat((first.toList() + second.toList()).map { it["onRoute"].asBoolean() }).containsOnly(false)
        // The people stay as they were: whom the members resolve to.
        assertThat(groups[1]["people"].toList().map { it["id"].asString() }).containsExactly(frank.id.toString())
    }

    @Test
    fun `someone who neither manages nor approves the DoA cannot simulate it`() {
        assertThat(post(SIMULATE, alice.session, """{"subjectType":"memo","initiatorId":"${alice.id}"}"""))
            .hasStatus(HttpStatus.FORBIDDEN)
    }

    private companion object {
        const val SIMULATE = "/api/v1/admin/workflow/doa/simulate"
    }
}
