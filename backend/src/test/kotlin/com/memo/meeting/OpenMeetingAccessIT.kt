package com.memo.meeting

import com.memo.common.authz.Permission
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.live.internal.LiveTopics
import com.memo.testsupport.Audit
import com.memo.testsupport.AuthzMatrix
import com.memo.testsupport.MatrixCell
import com.memo.testsupport.Person
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.SoftAssertions
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.util.UUID

/**
 * Who sees a meeting without a committee (ADR-0085): its organiser and the people invited, and nobody else, whatever they
 * hold. Every endpoint of the application that names a meeting is called for everyone else on a real meeting full of
 * canaries, and answers exactly as it does for a meeting that does not exist. The lists and records that no meeting is named
 * in (My meetings, notifications, search, registers, analytics, the email log, the audit) are read for the same people.
 */
class OpenMeetingAccessIT : OpenMeetingFixture() {
    @Autowired internal lateinit var topics: LiveTopics

    /** What a planted meeting holds: ids the paths name, and words nobody else may ever read. */
    private class Planted(
        val id: UUID,
        val item: UUID,
        val paper: UUID,
        val file: String,
    )

    private fun planted(): Planted {
        val id = open(rank = 1, title = "CANARY-TITLE", items = listOf("CANARY-ITEM", "Second"))
        val item = items(id).getValue("CANARY-ITEM")
        changeAgenda(id, "items/$item", mapOf("title" to "CANARY-ITEM", "description" to "CANARY-DETAIL"), HttpMethod.PATCH).ok()
        val paper = paper(id, item, "CANARY-PAPER", rank = 1)
        sendChanges(id, "CANARY-NOTE").ok()
        answer(id, invited, "APOLOGIES", "CANARY-REPLY").ok()
        act(id, "start").ok()
        writeAgreed(id, item, "CANARY-AGREED").ok()
        runJobs(id, revision = 2)
        val file =
            draft(id)["sections"]
                .list()
                .flatMap { it["items"].list() }
                .flatMap { it["papers"].list() }
                .single()["fileId"]
                .asString()
        return Planted(id, item, paper, file)
    }

    /** Everyone who is neither organising nor invited now, by what they are. */
    private fun others(id: UUID): Map<String, Person> {
        val manager = person(clearance = 1).also { grant(it, Permission.FORUMS_MANAGE) }
        val reader = person(clearance = 1).also { grant(it, Permission.FORUM_READ) }
        val auditor = person(clearance = 1).also { grant(it, Permission.AUDIT_READ) }
        val lowered = person(clearance = 1)
        val removed = person(clearance = 1)
        listOf(
            lowered,
            removed,
        ).forEach { call(HttpMethod.POST, "/api/v1/meetings/$id/guests", organiser, """{"userId":"${it.id}"}""").ok() }
        assertThat(page(id, removed)).hasStatusOk()
        assertThat(page(id, lowered)).hasStatusOk()
        call(HttpMethod.POST, "/api/v1/meetings/$id/guests/${removed.id}/remove", organiser).ok()
        clear(lowered.id, 0)
        return mapOf(
            "forums.manage" to manager,
            "forum.read" to reader,
            "audit.read" to auditor,
            "invited without the level now" to lowered,
            "taken off it" to removed,
            "nobody to it" to outsider,
        )
    }

    @Test
    fun `every endpoint that names a meeting answers everyone else as if it did not exist`() {
        val planted = planted()
        val people = others(planted.id)
        val cells =
            AuthzMatrix.cells.filter { it.subject == "user" && it.host == MatrixCell.TENANT_HOST && "{meetingId}" in it.path }
        assertThat(cells.size).describedAs("endpoints that name a meeting").isGreaterThan(90)
        val soft = SoftAssertions()
        cells.forEach { cell ->
            people.forEach { (who, person) ->
                val real = send(cell, person, planted.id, planted)
                val unknown = send(cell, person, UUID.randomUUID(), planted)
                val what = "${cell.endpoint} for \"$who\""
                soft.assertThat(real.shape()).describedAs("$what, as for an unknown meeting").isEqualTo(unknown.shape())
                soft.assertThat(real.response.status).describedAs(what).isNotIn(TOO_MANY)
                // Only an endpoint nobody may call without a permission says 403, and then for any meeting at all.
                if (cell.expected == "allow") {
                    soft.assertThat(real.response.status).describedAs("$what: ${real.response.contentAsString}").isEqualTo(NOT_FOUND)
                }
                soft.assertThat(real.response.contentAsString).describedAs(what).doesNotContain(CANARIES)
            }
        }
        soft.assertAll()
    }

    @Test
    fun `organiser and invited get an answer, never an error, on every meeting endpoint, and no more than they may read`() {
        val planted = planted()
        val cells =
            AuthzMatrix.cells.filter { it.subject == "user" && it.host == MatrixCell.TENANT_HOST && "{meetingId}" in it.path }
        val soft = SoftAssertions()
        // The reads first: nothing on the meeting changes under them.
        cells.filter { it.method == "GET" }.forEach { cell ->
            listOf(organiser, invited).forEach { person ->
                val result = send(cell, person, planted.id, planted)
                soft.assertThat(result.response.status).describedAs("${cell.endpoint}: ${result.response.contentAsString}").isLessThan(500)
            }
            // The answers' notes are the organiser's and the writer's; what was agreed is the organiser's until it is shared.
            soft
                .assertThat(send(cell, second, planted.id, planted).response.contentAsString)
                .describedAs(cell.endpoint)
                .doesNotContain("CANARY-REPLY", "CANARY-AGREED")
        }
        soft.assertAll()
        // Every change an invited person tries is refused: 403 for a change of the meeting, 409 where only a committee has it.
        cells.filter { it.method != "GET" && it.endpoint !in INVITED_MAY }.forEach { cell ->
            val result = send(cell, invited, planted.id, planted)
            soft
                .assertThat(result.response.status)
                .describedAs("${cell.endpoint} by someone invited: ${result.response.contentAsString}")
                .isBetween(BAD_REQUEST, UNPROCESSABLE)
        }
        soft.assertAll()
        assertThat(items(planted.id).keys).containsExactlyInAnyOrder("CANARY-ITEM", "Second")
        assertThat(page(planted.id).ok()["status"].asString()).isEqualTo("IN_PROGRESS")
    }

    @Test
    fun `no list, search, register, count or log shows it to anyone else`() {
        val planted = planted()
        val people = others(planted.id)
        val soft = SoftAssertions()
        people.forEach { (who, person) ->
            LISTS.forEach { path ->
                val result = read(path, person.session)
                val text = result.response.contentAsString
                soft.assertThat(result.response.status).describedAs("$path for \"$who\": $text").isIn(HttpStatus.OK.value(), FORBIDDEN)
                soft.assertThat(text).describedAs("$path for \"$who\"").doesNotContain(CANARIES)
                // Someone who was invited keeps the notices they were sent: their words name the organiser and the date only.
                if (path !in OWN_NOTICES && path != AUDIT) {
                    soft.assertThat(text).describedAs("$path for \"$who\"").doesNotContain(planted.id.toString())
                }
            }
            CANARIES.forEach { word ->
                val found = post("/api/v1/search/memos", person.session, """{"text":"$word"}""")
                soft
                    .assertThat(
                        found.response.contentAsString,
                    ).describedAs("memo search for \"$who\"")
                    .doesNotContain(planted.id.toString())
                val decisions = post("/api/v1/decision-register/search", person.session, """{"text":"$word"}""")
                soft
                    .assertThat(
                        decisions.response.contentAsString,
                    ).describedAs("decisions for \"$who\"")
                    .doesNotContain(planted.id.toString())
            }
            listOf("/api/v1/files/${planted.file}", "/api/v1/files/${planted.file}/content").forEach { path ->
                val result = read(path, person.session)
                soft.assertThat(result.response.status).describedAs("$path for \"$who\"").isEqualTo(NOT_FOUND)
            }
            val refused = uploadPaper(planted.id, person, "CANARY-UPLOAD.pdf")
            val unknown = uploadPaper(UUID.randomUUID(), person, "CANARY-UPLOAD.pdf")
            soft.assertThat(refused.shape()).describedAs("an upload by \"$who\"").isEqualTo(unknown.shape())
            soft.assertThat(live(person, planted.id)).describedAs("the live stream of \"$who\"").isEmpty()
        }
        soft.assertAll()
        assertThat(live(invited, planted.id)).contains("meeting:${planted.id}").noneMatch { it.startsWith("officers") }
        assertThat(live(organiser, planted.id)).contains("meeting:${planted.id}").noneMatch { it.startsWith("officers") }
    }

    @Test
    fun `the audit names people and ids and keeps every text as a hash`() {
        val planted = planted()
        act(planted.id, "end").ok()
        act(planted.id, "agreed/share").ok()
        writeAgreed(planted.id, planted.item, "CANARY-CORRECTED", version(planted)).ok()
        uploadPaper(planted.id, outsider, "CANARY-UPLOAD.pdf")
        val texts = Audit.entries(tenant.id).map { it.canonical }
        assertThat(texts).isNotEmpty()
        (CANARIES + listOf("CANARY-CORRECTED", "canary-link")).forEach { word ->
            assertThat(texts.filter { word in it }).describedAs(word).isEmpty()
        }
        assertThat(Audit.entries(tenant.id).filter { it.objectId == planted.id.toString() }.map { it.action })
            .contains("meeting.created", "meeting.guest_added", "meeting.scheduled", "meeting.started", "meeting.ended")
            .contains("meeting.agreed.written", "meeting.agreed.shared", "meeting.agreed.corrected")
        Audit.assertChainValid(tenant.id)
    }

    @Test
    fun `emails and notices carry the organiser, the date and a link, never a word of the meeting`() {
        val planted = planted()
        act(planted.id, "end").ok()
        act(planted.id, "agreed/share").ok()
        val sent = mails(invited)
        assertThat(sent.map { it.template }).contains("MEETING_AGREED_SHARED")
        // The invitation itself (sent by the invitation's own mailer) has the title and the place: InvitationsWithoutCommitteeIT.
        sent.filter { !it.template.startsWith("MEETING_INVITATION") }.forEach {
            assertThat(it.params.values.joinToString(" ")).describedAs(it.template).doesNotContain(CANARIES)
        }
        assertThat(
            read("/api/v1/me/notifications", invited.session).response.contentAsString,
        ).doesNotContain("CANARY-AGREED", "CANARY-ITEM")
    }

    @Test
    fun `its draft is the organiser's alone, for the people on it too`() {
        val id = open(send = false)
        listOf(invited, second, outsider).forEach { person ->
            assertThat(page(id, person).response.status).isEqualTo(NOT_FOUND)
            assertThat(read("/api/v1/meetings/$id/agenda", person.session).response.status).isEqualTo(NOT_FOUND)
            assertThat(read("/api/v1/me/meetings", person.session).response.contentAsString).doesNotContain(id.toString())
        }
        assertThat(page(id)).hasStatusOk()
        assertThat(read("/api/v1/me/meetings", organiser.session).response.contentAsString).contains(id.toString())
    }

    @Test
    fun `who organised it stays invited, reads it and changes nothing`() {
        val planted = planted()
        handOver(planted.id, invited).ok()
        assertThat(page(planted.id, organiser).ok()["relation"].asString()).isEqualTo("INVITED")
        assertThat(read("/api/v1/meetings/${planted.id}/agenda/draft", organiser.session).response.status).isEqualTo(FORBIDDEN)
        assertThat(agreed(planted.id, organiser)["items"].list()).isEmpty()
        assertThat(agreed(planted.id, invited)["items"].list()).hasSize(1)
        assertThat(act(planted.id, "end", by = organiser).response.status).isEqualTo(FORBIDDEN)
        assertThat(handOver(planted.id, organiser, by = organiser).response.status).isEqualTo(FORBIDDEN)
        act(planted.id, "end", by = invited).ok()
    }

    @Test
    fun `another organisation's people get nothing, not even through its own host`() {
        val planted = planted()
        val other = registry.aTestTenant(transactions, settings, "open-other", mfaRequired = false)
        val password = aPassword()
        val stranger = accounts.anActiveUser(transactions, other, password, tenantAdmin = true)
        val session = mvc.signIn(other, accounts.anActiveUser(transactions, other, password).email, password)
        listOf("", "/agenda", "/agreed", "/rsvps", "/papers/${planted.paper}/content", "/calendar.ics").forEach { path ->
            val result = mvc.sendJson(HttpMethod.GET, other, "/api/v1/meetings/${planted.id}$path", session)
            assertThat(result.response.status).describedAs(path).isEqualTo(NOT_FOUND)
        }
        listOf("meeting", "meeting_agreed", "meeting_organiser_change").forEach { table ->
            val rows = countIn(other, "select count(*) from $table")
            assertThat(rows).describedAs(table).isZero()
        }
        assertThat(stranger.id).isNotNull()
    }

    private fun countIn(
        other: TestTenant,
        sql: String,
    ): Long =
        com.memo.testsupport.AppRoleJdbc
            .inTransaction(other.id) { c -> with(com.memo.testsupport.AppRoleJdbc) { c.long(sql) } }

    private fun version(planted: Planted): Long = agreed(planted.id)["items"].list().single()["version"].asLong()

    private fun live(
        person: Person,
        meetingId: UUID,
    ): List<String> =
        try {
            ActorContext.call(ActorScope(Actor.User(person.id), null)) {
                TenantContext.call(tenant.id) { topics.of(person.id, meetingId).map { it.toString() } }
            }
        } catch (_: com.memo.meeting.internal.MeetingNotFoundException) {
            emptyList()
        }

    private fun send(
        cell: MatrixCell,
        person: Person,
        meetingId: UUID,
        planted: Planted,
    ): MvcTestResult {
        val path =
            cell.path
                .replace("{meetingId}", meetingId.toString())
                .replace("{itemId}", planted.item.toString())
                .replace("{paperId}", planted.paper.toString())
                .replace(VARIABLE) { UUID.randomUUID().toString() }
        val body = cell.body?.let { json.writeValueAsString(it) } ?: "{}"
        return mvc.sendJson(
            HttpMethod.valueOf(cell.method),
            tenant,
            path + "?" + (cell.query ?: "as=${invited.id}"),
            person.session,
            body.replace("{random}", UUID.randomUUID().toString()).replace("{item}", planted.item.toString()),
            (
                mapOf(
                    "Idempotency-Key" to "{random}",
                ) + cell.headers
            ).mapValues { it.value.replace("{random}", UUID.randomUUID().toString()) },
        )
    }

    /** What tells two answers apart: the status, the kind of problem and its words, without the request's own ids. */
    private fun MvcTestResult.shape(): String = "${response.status} " + response.contentAsString.replace(ID, "id")

    private companion object {
        val VARIABLE = Regex("\\{[^}]+}")
        val ID = Regex("[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}")
        const val BAD_REQUEST = 400
        const val FORBIDDEN = 403
        const val NOT_FOUND = 404
        const val UNPROCESSABLE = 428
        const val TOO_MANY = 429
        const val AUDIT = "/api/v1/admin/audit?limit=200"
        val CANARIES =
            listOf(
                "CANARY-TITLE",
                "CANARY-PLACE",
                "canary-link",
                "CANARY-ITEM",
                "CANARY-DETAIL",
                "CANARY-PAPER",
                "CANARY-NOTE",
                "CANARY-REPLY",
                "CANARY-AGREED",
                "CANARY-UPLOAD",
            )

        /** What someone invited does on the meeting: their own answer, and that they have looked at the agenda. */
        val INVITED_MAY = setOf("PUT /api/v1/meetings/{meetingId}/rsvp/mine", "POST /api/v1/meetings/{meetingId}/seen")
        val OWN_NOTICES = setOf("/api/v1/me/notifications")
        val LISTS =
            listOf(
                "/api/v1/me/meetings",
                "/api/v1/me/notifications",
                "/api/v1/me/votes",
                "/api/v1/me/actions",
                "/api/v1/me/signatures",
                "/api/v1/me/review-rooms",
                "/api/v1/me/committee-work",
                "/api/v1/saved-searches",
                "/api/v1/declarations",
                "/api/v1/declarations/export",
                "/api/v1/analytics/committees",
                "/api/v1/decision-register/scope",
                "/api/v1/admin/mail-log",
                AUDIT,
            )
    }
}
