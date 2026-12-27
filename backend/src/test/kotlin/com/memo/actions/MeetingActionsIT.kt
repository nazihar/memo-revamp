package com.memo.actions

import com.memo.common.authz.Permission
import com.memo.meeting.OpenMeetingFixture
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/**
 * Actions given at a meeting without a committee: by its organiser, on an item, from its start on; seen by each action's own
 * people only; and with a new organiser once the meeting is handed over.
 */
class MeetingActionsIT : OpenMeetingFixture() {
    private val due: LocalDate = LocalDate.now(ZoneOffset.UTC).plusDays(30)

    private fun give(
        meeting: UUID,
        item: UUID,
        owner: Person,
        by: Person = organiser,
        title: String = "CANARY-ACTION ask for a quote",
        contributors: List<Person> = emptyList(),
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult {
        val body = mapOf("ownerId" to owner.id, "title" to title, "dueDate" to "$due", "contributors" to contributors.map { it.id })
        return call(HttpMethod.POST, "/api/v1/meetings/$meeting/items/$item/given-actions", by, json.writeValueAsString(body), key = key)
    }

    private fun given(
        meeting: UUID,
        owner: Person,
        contributors: List<Person> = emptyList(),
    ): String = give(meeting, items(meeting).getValue("Prices"), owner, contributors = contributors).ok()["id"].asString()

    private fun action(
        id: String,
        viewer: Person,
    ) = read("/api/v1/actions/$id", viewer.session)

    private fun ofMeeting(
        id: UUID,
        viewer: Person,
    ): JsonNode = read("/api/v1/meetings/$id/given-actions", viewer.session).ok()

    private fun actOn(
        id: String,
        what: String,
        who: Person,
        body: String,
    ): MvcTestResult = call(HttpMethod.POST, "/api/v1/actions/$id/$what", who, body, action(id, who).ok()["version"].asLong())

    private fun running(): UUID = open().also { act(it, "start").ok() }

    @Test
    fun `the organiser gives an action on an item, its owner does it and the organiser closes it`() {
        val meeting = running()
        val id = given(meeting, invited)
        val seen = action(id, invited).ok()
        assertThat(seen["reference"].asString()).startsWith("A1/")
        assertThat(seen["organiser"]["id"].asString()).isEqualTo(organiser.id.toString())
        assertThat(seen["source"]["label"].asString()).isEqualTo("Supplier review")
        assertThat(seen["source"]["meetingId"].asString()).isEqualTo(meeting.toString())
        assertThat(seen["source"]["itemTitle"].asString()).isEqualTo("Prices")
        Audit.assertAudited(tenant.id, "actions.action.issued", id, organiser.id.toString())

        actOn(id, "done", invited, """{"note":"Asked"}""").ok()
        actOn(id, "verify", organiser, """{"decision":"CLOSE"}""").ok()
        assertThat(action(id, invited).ok()["status"].asString()).isEqualTo("CLOSED")
    }

    @Test
    fun `actions are given by the organiser only, from the start of the meeting on`() {
        val meeting = open()
        val item = items(meeting).getValue("Prices")
        assertThat(ofMeeting(meeting, organiser)["mayGive"].asBoolean()).isFalse()
        assertThat(give(meeting, item, invited)).hasStatus(HttpStatus.CONFLICT)
        act(meeting, "start").ok()
        assertThat(ofMeeting(meeting, organiser)["mayGive"].asBoolean()).isTrue()
        assertThat(ofMeeting(meeting, invited)["mayGive"].asBoolean()).isFalse()
        assertThat(give(meeting, item, invited, by = invited)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(give(meeting, item, invited, by = outsider)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(give(meeting, UUID.randomUUID(), invited)).hasStatus(HttpStatus.NOT_FOUND)
        val other = items(running()).getValue("Prices")
        assertThat(give(meeting, other, invited)).hasStatus(HttpStatus.NOT_FOUND)
        act(meeting, "end").ok()
        give(meeting, item, invited).ok()
        assertThat(count()).isEqualTo(1)
    }

    @Test
    fun `a double submit gives one action`() {
        val meeting = running()
        val item = items(meeting).getValue("Prices")
        val key = UUID.randomUUID().toString()
        val twice = List(2) { give(meeting, item, invited, key = key).ok()["id"].asString() }
        assertThat(twice.toSet()).hasSize(1)
        assertThat(count()).isEqualTo(1)
    }

    @Test
    fun `being invited shows nobody another's action, and its owner learns nothing of a meeting they are not in`() {
        val meeting = running()
        val id = given(meeting, outsider)
        assertThat(ofMeeting(meeting, organiser)["actions"].single()["id"].asString()).isEqualTo(id)
        listOf(invited, second).forEach {
            assertThat(ofMeeting(meeting, it)["actions"].size()).isZero()
            assertThat(action(id, it)).hasStatus(HttpStatus.NOT_FOUND)
        }
        val administrator = person(clearance = 1)
        grant(administrator, Permission.FORUMS_MANAGE, Permission.FORUM_READ)
        assertThat(action(id, administrator)).hasStatus(HttpStatus.NOT_FOUND)

        assertThat(read("/api/v1/meetings/$meeting/given-actions", outsider.session)).hasStatus(HttpStatus.NOT_FOUND)
        val owners = action(id, outsider)
        assertThat(owners.ok()["source"]["label"].asString()).isEqualTo("A meeting")
        assertThat(owners.response.contentAsString).doesNotContain(meeting.toString(), "Supplier review", "Prices")
        val mine = call(HttpMethod.POST, "/api/v1/me/actions/query", outsider, """{"origin":"MEETING"}""")
        assertThat(mine.ok()["items"].single()["sourceLabel"].asString()).isEqualTo("A meeting")
        assertThat(mine.response.contentAsString).doesNotContain(meeting.toString(), "Supplier review", "Prices")
    }

    @Test
    fun `a meeting handed over takes its open actions along`() {
        val meeting = running()
        val open = given(meeting, invited, contributors = listOf(second))
        val done = given(meeting, invited)
        val closed = given(meeting, invited)
        listOf(done, closed).forEach { actOn(it, "done", invited, """{"note":"Asked"}""").ok() }
        actOn(closed, "verify", organiser, """{"decision":"CLOSE"}""").ok()
        handOver(meeting, second).ok()

        listOf(open, done).forEach { assertThat(organiserOf(it)).isEqualTo(second.id.toString()) }
        assertThat(organiserOf(closed)).isEqualTo(organiser.id.toString())
        assertThat(action(open, second).ok()["contributors"].size()).isZero()
        assertThat(action(open, organiser)).hasStatus(HttpStatus.NOT_FOUND)
        val kinds = read("/api/v1/actions/$open/entries", second.session).ok()["entries"].list().map { it["kind"].asString() }
        assertThat(kinds).contains("ORGANISER_CHANGED")
        Audit.assertAudited(tenant.id, "actions.action.organiser_changed", open, organiser.id.toString())

        // The one waiting to be verified is the new organiser's to close.
        actOn(done, "verify", second, """{"decision":"CLOSE"}""").ok()
        actOn(open, "done", invited, """{"note":"Asked"}""").ok()
        actOn(open, "verify", second, """{"decision":"CLOSE"}""").ok()
        assertThat(action(open, invited).ok()["status"].asString()).isEqualTo("CLOSED")
    }

    @Test
    fun `nobody verifies their own work when they take a meeting over`() {
        val meeting = running()
        val done = given(meeting, second)
        val open = given(meeting, second)
        actOn(done, "done", second, """{"note":"Asked"}""").ok()
        handOver(meeting, second).ok()
        // Marked as done before: the one it was marked done to still checks it.
        assertThat(organiserOf(done)).isEqualTo(organiser.id.toString())
        actOn(done, "verify", organiser, """{"decision":"CLOSE"}""").ok()
        // Still open: their own action now, which closes as one they gave themselves, and the record says so.
        actOn(open, "done", second, """{"note":"Asked"}""").ok()
        assertThat(action(open, second).ok()["status"].asString()).isEqualTo("CLOSED")
        assertThat(Audit.assertAudited(tenant.id, "actions.closed", open).canonical).contains("ownAction")
    }

    private fun organiserOf(id: String): String = action(id, invited.takeIf { sees(id, it) } ?: second).ok()["organiser"]["id"].asString()

    private fun sees(
        id: String,
        person: Person,
    ) = action(id, person).response.status == HttpStatus.OK.value()

    private fun count(): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from actions_item where tenant_id = ?", tenant.id.value) }

    @Test
    fun `an action above the new organiser's level stays with the one who gave it, and a later hand-over takes it`() {
        val low = person(clearance = 0)
        val meeting = open(people = listOf(invited, second, low), send = false)
        val raised = mapOf("title" to "Prices", "classificationId" to levels()[1].id)
        changeAgenda(meeting, "items/${items(meeting).getValue("Prices")}", raised, HttpMethod.PATCH).ok()
        act(meeting, "send").ok()
        act(meeting, "start").ok()
        val open = given(meeting, invited)
        handOver(meeting, low).ok()
        assertThat(action(open, low)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(organiserOf(open)).isEqualTo(organiser.id.toString())
        handOver(meeting, second, by = low).ok()
        // Its giver can still run it, so it stays theirs.
        assertThat(organiserOf(open)).isEqualTo(organiser.id.toString())
        close(organiser)
        handOver(meeting, invited, by = second).ok()
        assertThat(organiserOf(open)).isEqualTo(invited.id.toString())
    }
}
