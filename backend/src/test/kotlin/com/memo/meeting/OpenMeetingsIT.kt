package com.memo.meeting

import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import tools.jackson.databind.JsonNode
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * A meeting without a committee from the first word to the last (ADR-0085): anyone makes one, sends it, changes it, runs it,
 * writes down what was agreed and shares it, and may hand it over; the people invited read it, answer, and keep reading it.
 */
class OpenMeetingsIT : OpenMeetingFixture() {
    @Test
    fun `anyone makes a meeting and sends its invitation and agenda in one step`() {
        val id = open()
        val meeting = page(id).ok()
        assertThat(meeting["status"].asString()).isEqualTo("SCHEDULED")
        assertThat(meeting["relation"].asString()).isEqualTo("ORGANISER")
        assertThat(meeting["organiser"]["id"].asString()).isEqualTo(organiser.id.toString())
        assertThat(read("/api/v1/meetings/$id/agenda", invited.session).ok()["revision"].asInt()).isEqualTo(1)
        listOf("forumId", "forumName", "forumCode", "typeVersion", "label", "agreedSharedAt").forEach {
            assertThat(meeting.absent(it)).describedAs(it).isTrue()
        }
        val seen = page(id, invited).ok()
        assertThat(seen["relation"].asString()).isEqualTo("INVITED")
        assertThat(seen["canManage"].asBoolean()).isFalse()
        assertThat(titles(id, invited)).containsExactly("Prices", "Next steps")
        assertThat(kindsOf(invited)).doesNotContain("MEETING_AGENDA_PUBLISHED")
        Audit.assertAudited(tenant.id, "meeting.created", id.toString(), organiser.id.toString())
        Audit.assertAudited(tenant.id, "meeting.scheduled", id.toString(), organiser.id.toString())
    }

    @Test
    fun `creating it twice with one key makes one meeting`() {
        val key = UUID.randomUUID().toString()
        val body = body()
        val first = call(HttpMethod.POST, "/api/v1/meetings", organiser, body, key = key).ok()["id"].asString()
        val again = call(HttpMethod.POST, "/api/v1/meetings", organiser, body, key = key).ok()["id"].asString()
        assertThat(again).isEqualTo(first)
        assertThat(mine(organiser)).containsExactly(first)
    }

    @Test
    fun `what is wrong with it is said by field, and nothing is made`() {
        val low = person()

        fun errors(body: String) = call(HttpMethod.POST, "/api/v1/meetings", organiser, body).errors()
        assertThat(errors(body(title = " "))).anyMatch { it.startsWith("title:") }
        assertThat(errors(body(people = listOf(low), rank = 1))).containsExactly("people[0]:CLASSIFICATION")
        assertThat(errors(body(people = listOf(organiser)))).containsExactly("people[0]:ORGANISER")
        assertThat(call(HttpMethod.POST, "/api/v1/meetings", low, body(people = listOf(invited), rank = 1)).errors())
            .anyMatch { it.startsWith("classificationId:") }
        assertThat(call(HttpMethod.POST, "/api/v1/meetings", organiser, body(people = emptyList())).reason()).isEqualTo("NOBODY_INVITED")
        assertThat(mine(organiser)).isEmpty()
        assertThat(mine(low)).isEmpty()
    }

    @Test
    fun `a draft is changed, then sent once`() {
        val id = open(send = false)
        call(
            HttpMethod.PATCH,
            "/api/v1/meetings/$id",
            organiser,
            """{"title":"New title","mode":"IN_PERSON","location":"Room 2"}""",
            versionOf(id),
        ).ok()
        changeAgenda(id, "items", mapOf("kind" to "ITEM", "title" to "Third")).ok()
        val version = versionOf(id)
        assertThat(call(HttpMethod.POST, "/api/v1/meetings/$id/send", organiser, version = version - 1).response.status).isEqualTo(412)
        call(HttpMethod.POST, "/api/v1/meetings/$id/send", organiser, version = version).ok()
        assertThat(act(id, "send").response.status).isEqualTo(409)
        assertThat(page(id, invited).ok()["title"].asString()).isEqualTo("New title")
        assertThat(titles(id, invited)).containsExactly("Prices", "Next steps", "Third")
    }

    @Test
    fun `a change to the agenda waits until it is sent, and tells the people who see it`() {
        val id = open()
        read("/api/v1/meetings/$id/agenda", invited.session).ok()
        call(HttpMethod.POST, "/api/v1/meetings/$id/seen", invited, """{"revision":1}""").ok()
        changeAgenda(id, "items", mapOf("kind" to "ITEM", "title" to "Third")).ok()
        assertThat(draft(id)["dirty"].asBoolean()).isTrue()
        assertThat(titles(id, invited)).containsExactly("Prices", "Next steps")
        sendChanges(id).ok()
        runJobs(id, revision = 2)
        assertThat(titles(id, invited)).containsExactly("Prices", "Next steps", "Third")
        assertThat(kindsOf(invited)).contains("MEETING_OPEN_AGENDA_CHANGED")
        assertThat(kindsOf(organiser)).doesNotContain("MEETING_OPEN_AGENDA_CHANGED")
    }

    @Test
    fun `a committee's sections and items have no place on it`() {
        val id = open()
        assertThat(changeAgenda(id, "sections", mapOf("title" to "Consent", "kind" to "CONSENT")).response.status).isEqualTo(422)
        assertThat(changeAgenda(id, "sections", mapOf("title" to "Closed", "membersOnly" to true)).response.status).isEqualTo(422)
        changeAgenda(id, "sections", mapOf("title" to "Part two")).ok()
        assertThat(changeAgenda(id, "items", mapOf("kind" to "STANDING", "standingKind" to "MINUTES")).response.status).isBetween(400, 422)
        assertThat(changeAgenda(id, "chair-request", emptyMap()).response.status).isIn(404, 409)
    }

    @Test
    fun `everyone invited sees who comes, and only the organiser reads a note`() {
        val id = open()
        answer(id, invited, "IN_PERSON", "Ten minutes late").ok()
        answer(id, second, "APOLOGIES").ok()
        listOf(organiser, invited, second).forEach { person ->
            val people = read("/api/v1/meetings/$id/rsvps", person.session).ok()["people"].list()
            assertThat(people.associate { it["userId"].asString() to it["answer"].asString() })
                .containsEntry(invited.id.toString(), "IN_PERSON")
                .containsEntry(second.id.toString(), "APOLOGIES")
            val notes = people.filter { !it.absent("note") }.map { it["note"].asString() }
            assertThat(notes).isEqualTo(if (person == organiser) listOf("Ten minutes late") else emptyList<String>())
        }
        val listed = read("/api/v1/me/meetings", organiser.session).ok().items().single()
        assertThat(listed["replies"]["answered"].asInt()).isEqualTo(2)
        assertThat(listed["replies"]["invited"].asInt()).isEqualTo(2)
        assertThat(
            read("/api/v1/me/meetings", invited.session)
                .ok()
                .items()
                .single()
                .absent("replies"),
        ).isTrue()
        assertThat(kindsOf(organiser)).containsExactly("MEETING_OPEN_REPLY")
        val recorded =
            call(HttpMethod.PUT, "/api/v1/meetings/$id/rsvps/${second.id}", organiser, """{"answer":"IN_PERSON","how":"PHONE"}""")
        assertThat(recorded.response.status).isEqualTo(409)
    }

    @Test
    fun `a paper above someone's level is counted, and nothing else is told of it`() {
        val low = person()
        val id = open(people = listOf(invited, low))
        val item = items(id).getValue("Prices")
        val open = paper(id, item, "Open paper")
        val secret = paper(id, item, "Secret paper", rank = 1)
        sendChanges(id).ok()
        val forLow = read("/api/v1/meetings/$id/agenda", low.session)
        val line = forLow.ok().line(item)
        assertThat(line["papers"].list().map { it["id"].asString() }).containsExactly(open.toString())
        assertThat(line["hiddenPapers"].asInt()).isEqualTo(1)
        assertThat(forLow.response.contentAsString).doesNotContain("Secret paper", secret.toString(), levels()[1].id.toString())
        val full = read("/api/v1/meetings/$id/agenda", invited.session).ok().line(item)
        assertThat(full["papers"].list()).hasSize(2)
        assertThat(full.absent("hiddenPapers")).isTrue()
        assertThat(read("/api/v1/meetings/$id/papers/$open/content", low.session)).hasStatusOk()
        assertThat(read("/api/v1/meetings/$id/papers/$secret/content", low.session).response.status).isEqualTo(404)
        assertThat(read("/api/v1/meetings/$id/papers/$secret/content", invited.session)).hasStatusOk()
    }

    @Test
    fun `the people invited keep reading its papers once it was held`() {
        val id = open()
        val paper = paper(id, items(id).getValue("Prices"), "Offer")
        sendChanges(id).ok()
        hold(id)
        assertThat(page(id, invited).ok()["status"].asString()).isEqualTo("HELD")
        assertThat(read("/api/v1/meetings/$id/papers/$paper/content", invited.session)).hasStatusOk()
    }

    @Test
    fun `what was agreed is the organiser's until it is shared, and a later change keeps the earlier wording`() {
        val id = open()
        val item = items(id).getValue("Prices")
        assertThat(writeAgreed(id, item, "Too early").reason()).isEqualTo("WRONG_STATE")
        hold(id, end = false)
        writeAgreed(id, item, "Take the offer").ok()
        assertThat(writeAgreed(id, item, "No version").response.status).isEqualTo(428)
        writeAgreed(id, item, "Take the second offer", agreedVersion(id)).ok()
        assertThat(agreed(id)["items"].list().single()["earlier"].list()).isEmpty()
        assertThat(agreed(id, invited)["items"].list()).isEmpty()
        assertThat(writeAgreed(id, item, "Mine", by = invited).response.status).isEqualTo(403)
        assertThat(act(id, "agreed/share").reason()).isEqualTo("WRONG_STATE")
        act(id, "end").ok()
        act(id, "agreed/share").ok()
        assertThat(act(id, "agreed/share").reason()).isEqualTo("ALREADY_SHARED")
        val shared = agreed(id, invited)
        assertThat(shared["items"].list().single()["text"].asString()).isEqualTo("Take the second offer")
        assertThat(shared["canWrite"].asBoolean()).isFalse()
        assertThat(kindsOf(invited)).contains("MEETING_AGREED_SHARED")
        writeAgreed(id, item, "Take the third offer", agreedVersion(id)).ok()
        val corrected = agreed(id, invited)["items"].list().single()
        assertThat(corrected["text"].asString()).isEqualTo("Take the third offer")
        assertThat(corrected["earlier"].list().map { it["text"].asString() }).containsExactly("Take the second offer")
        Audit.assertAudited(tenant.id, "meeting.agreed.corrected", id.toString(), organiser.id.toString())
    }

    @Test
    fun `nothing written, nothing shared`() {
        val id = open()
        hold(id)
        assertThat(act(id, "agreed/share").reason()).isEqualTo("NOTHING_AGREED")
    }

    @Test
    fun `two people writing at once - one wins and the other is told`() {
        val id = open()
        val item = items(id).getValue("Prices")
        hold(id, end = false)
        writeAgreed(id, item, "First").ok()
        val version = agreedVersion(id)
        val statuses = together(List(2) { n -> { writeAgreed(id, item, "Change $n", version).response.status } })
        assertThat(statuses).containsExactlyInAnyOrder(200, 412)
    }

    @Test
    fun `the organiser hands it to someone invited, once, and stays invited`() {
        val low = person()
        val id = open(people = listOf(invited, second))
        assertThat(handOver(id, outsider).errors()).containsExactly("userId:NOT_INVITED")
        assertThat(handOver(id, low).errors()).containsExactly("userId:NOT_INVITED")
        val version = versionOf(id)
        val body = { to: Person -> """{"userId":"${to.id}"}""" }
        val statuses =
            together(
                listOf(invited, second).map { to ->
                    { call(HttpMethod.POST, "/api/v1/meetings/$id/hand-over", organiser, body(to), version).response.status }
                },
            )
        assertThat(statuses.count { it == 200 }).describedAs("$statuses").isEqualTo(1)
        val now = if (page(id, invited).ok()["relation"].asString() == "ORGANISER") invited else second
        assertThat(page(id, organiser).ok()["relation"].asString()).isEqualTo("INVITED")
        assertThat(page(id, now).ok()["organiser"]["id"].asString()).isEqualTo(now.id.toString())
        assertThat(kindsOf(now)).contains("MEETING_HANDED_OVER")
        Audit.assertAudited(tenant.id, "meeting.handed_over", id.toString(), organiser.id.toString())
    }

    @Test
    fun `a draft is not handed over`() {
        val id = open(send = false)
        assertThat(handOver(id, invited).reason()).isEqualTo("WRONG_STATE")
    }

    @Test
    fun `an administrator passes on what a closed account left, seeing its date and people only`() {
        val gone = person(clearance = 1)
        val id = open(people = listOf(invited, second), rank = 1, title = "CANARY-TITLE", by = gone)
        val draft = open(people = listOf(invited), send = false, by = gone)
        clear(second.id, 0)
        val left = "/api/v1/admin/users/${gone.id}/left-meetings"
        val manager = person().also { grant(it, com.memo.common.authz.Permission.FORUMS_MANAGE) }
        assertThat(read(left, manager.session).ok().list()).describedAs("while the account is open").isEmpty()
        val early = call(HttpMethod.POST, "$left/$id/pass-on", manager, """{"userId":"${invited.id}"}""", 0)
        assertThat(early.response.status).isEqualTo(404)
        close(gone)
        val listed = read(left, manager.session)
        val one = listed.ok().list().single()
        assertThat(one.propertyNames()).containsExactlyInAnyOrder("meetingId", "startsAt", "endsAt", "timeZone", "people", "version")
        assertThat(one["people"].list().associate { it["userId"].asString() to it["possible"].asBoolean() })
            .isEqualTo(mapOf(invited.id.toString() to true, second.id.toString() to false))
        assertThat(listed.response.contentAsString).doesNotContain("CANARY", levels()[1].id.toString(), draft.toString())
        val version = one["version"].asLong()
        val pass = { to: Person, at: Long -> call(HttpMethod.POST, "$left/$id/pass-on", manager, """{"userId":"${to.id}"}""", at) }
        assertThat(pass(second, version).errors()).containsExactly("userId:NOT_POSSIBLE")
        assertThat(pass(invited, version + 1).response.status).isEqualTo(412)
        val passed = pass(invited, version)
        passed.ok()
        assertThat(passed.response.contentAsString).doesNotContain("CANARY")
        assertThat(page(id, invited).ok()["relation"].asString()).isEqualTo("ORGANISER")
        assertThat(page(id, manager).response.status).isEqualTo(404)
        assertThat(read(left, manager.session).ok().list()).isEmpty()
        assertThat(read(left, outsider.session).response.status).isEqualTo(403)
    }

    @Test
    fun `an administrator passes on what an organiser lost the clearance for, until it is back`() {
        val high = open(people = listOf(invited), rank = 1, title = "CANARY-TITLE")
        val low = open(people = listOf(invited), rank = 0)
        val left = "/api/v1/admin/users/${organiser.id}/left-meetings"
        val manager = person().also { grant(it, com.memo.common.authz.Permission.FORUMS_MANAGE) }
        val pass = { id: UUID, at: Long ->
            call(HttpMethod.POST, "$left/$id/pass-on", manager, """{"userId":"${invited.id}"}""", at)
        }
        val version = versionOf(high)
        clear(organiser.id, 0)
        assertThat(page(high).response.status).isEqualTo(404)
        val listed = read(left, manager.session)
        assertThat(listed.ok().list().map { it["meetingId"].asString() }).containsExactly(high.toString())
        assertThat(listed.response.contentAsString).doesNotContain("CANARY", levels()[1].id.toString())
        assertThat(pass(low, versionOf(low)).response.status).isEqualTo(404)

        // The clearance is back before anyone passed it on: the meeting is the organiser's again.
        clear(organiser.id, 1)
        assertThat(read(left, manager.session).ok().list()).isEmpty()
        assertThat(pass(high, version).response.status).isEqualTo(404)
        assertThat(page(high).ok()["relation"].asString()).isEqualTo("ORGANISER")

        clear(organiser.id, 0)
        pass(high, version).ok()
        assertThat(page(high, invited).ok()["relation"].asString()).isEqualTo("ORGANISER")
        assertThat(page(high).response.status).isEqualTo(404)
        clear(organiser.id, 1)
        assertThat(page(high).ok()["relation"].asString()).describedAs("passed on, it does not come back").isEqualTo("INVITED")
    }

    @Test
    fun `an administrator passes on their own meeting once not cleared for it`() {
        val manager = person(clearance = 1).also { grant(it, com.memo.common.authz.Permission.FORUMS_MANAGE) }
        val id = open(people = listOf(invited), rank = 1, by = manager)
        val version = versionOf(id, manager)
        clear(manager.id, 0)
        val path = "/api/v1/admin/users/${manager.id}/left-meetings/$id/pass-on"
        call(HttpMethod.POST, path, manager, """{"userId":"${invited.id}"}""", version).ok()
        assertThat(page(id, invited).ok()["relation"].asString()).isEqualTo("ORGANISER")
        assertThat(page(id, manager).response.status).isEqualTo(404)
    }

    @Test
    fun `inviting someone later sends theirs, and taking them off ends their reading`() {
        val id = open(people = listOf(invited))
        assertThat(page(id, second).response.status).isEqualTo(404)
        call(HttpMethod.POST, "/api/v1/meetings/$id/guests", organiser, """{"userId":"${second.id}"}""").ok()
        assertThat(page(id, second)).hasStatusOk()
        assertThat(titles(id, second)).containsExactly("Prices", "Next steps")
        assertThat(call(HttpMethod.POST, "/api/v1/meetings/$id/guests", organiser, """{"userId":"${second.id}"}""").reason())
            .isEqualTo("ALREADY_GUEST")
        assertThat(call(HttpMethod.POST, "/api/v1/meetings/$id/guests", invited, """{"userId":"${outsider.id}"}""").response.status)
            .isEqualTo(403)
        call(HttpMethod.POST, "/api/v1/meetings/$id/guests/${second.id}/remove", organiser).ok()
        assertThat(page(id, second).response.status).isEqualTo(404)
    }

    @Test
    fun `calling it off keeps it readable as cancelled`() {
        val id = open()
        act(id, "cancel", """{"reason":"Everyone is away"}""").ok()
        assertThat(page(id, invited).ok()["status"].asString()).isEqualTo("CANCELLED")
        assertThat(act(id, "start").response.status).isEqualTo(409)
    }

    private fun titles(
        id: UUID,
        person: Person,
    ): List<String> =
        read("/api/v1/meetings/$id/agenda", person.session)
            .ok()["sections"]
            .list()
            .flatMap { it["items"].list() }
            .map { it["title"].asString() }

    private fun JsonNode.line(item: UUID): JsonNode =
        get("sections").list().flatMap { it["items"].list() }.single { it["id"].asString() == item.toString() }

    private fun JsonNode.items(): List<JsonNode> = (if (isArray) this else get("items")).list()

    private fun mine(person: Person): List<String> = read("/api/v1/me/meetings", person.session).ok().items().map { it["id"].asString() }

    private fun agreedVersion(id: UUID): Long = agreed(id)["items"].list().single()["version"].asLong()

    private fun together(calls: List<() -> Int>): List<Int> =
        Executors.newFixedThreadPool(calls.size).use { pool -> pool.invokeAll(calls.map { Callable { it() } }).map { it.get() } }
}
