package com.memo.meeting

import com.memo.common.authz.Permission
import com.memo.forum.ForumRole
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Making a meeting without a committee formal (ADR-0088), over HTTP: the organiser asks, the committee's secretary answers.
 * A draft becomes the committee's own meeting; after the invitation a new one carries on and the first stays as it was.
 */
class CommitteeRequestsIT : OpenMeetingFixture() {
    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    private lateinit var secretary: Person
    private lateinit var director: Person
    private lateinit var uncleared: Person
    private lateinit var committee: UUID
    private lateinit var type: UUID

    /** A committee at the confidential level with a secretary and a member; [uncleared] is cleared for the lowest only. */
    @BeforeEach
    fun committee() {
        clear(admin.id.value, 1)
        secretary = person(clearance = 1)
        director = person(clearance = 1)
        uncleared = person(clearance = 0)
        type =
            asUser(admin) { forumTypes.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }.type.id
        committee = forum("credit", "MCC", "Management Credit Committee", rank = 1)
        seat(committee, secretary, ForumRole.SECRETARY)
        seat(committee, director, ForumRole.MEMBER)
    }

    private fun forum(
        key: String,
        code: String,
        name: String,
        rank: Int,
    ): UUID = asUser(admin) { forums.create(ForumInput(key, code, name, code, type, classificationId = levels()[rank].id)) }.id

    private fun seat(
        forum: UUID,
        who: Person,
        role: ForumRole,
    ) = asUser(admin) { members.add(forum, MemberInput(userId = who.id, role = role)) }

    private fun ask(
        meeting: UUID,
        by: Person = organiser,
        forum: UUID = committee,
        items: Collection<UUID> = emptyList(),
        message: String? = null,
        times: Map<String, String>? = null,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult {
        val body = mapOf("forumId" to forum, "message" to message, "itemIds" to items, "times" to times)
        return call(HttpMethod.POST, "/api/v1/meetings/$meeting/committee-requests", by, json.writeValueAsString(body), key = key)
    }

    private fun waiting(who: Person = secretary): List<JsonNode> = read("/api/v1/me/committee-requests", who.session).ok().list()

    private fun answer(
        request: String,
        what: String,
        by: Person = secretary,
        body: Map<String, Any?> = emptyMap(),
        version: Long? = 0,
    ): MvcTestResult = call(HttpMethod.POST, "/api/v1/committee-requests/$request/$what", by, json.writeValueAsString(body), version)

    private fun JsonNode.id(): String = this["id"].asString()

    private fun state(
        meeting: UUID,
        who: Person = organiser,
    ): JsonNode = read("/api/v1/meetings/$meeting/committee", who.session).ok()

    private fun terms(
        meeting: UUID,
        who: Person = organiser,
        forum: UUID = committee,
    ): MvcTestResult = read("/api/v1/meetings/$meeting/committee-terms?forumId=$forum", who.session)

    private val times: Map<String, String>
        get() = LocalDate.now().plusDays(DAYS_AHEAD + 7).let { mapOf("startsAt" to "${it}T10:00:00", "endsAt" to "${it}T11:00:00") }

    private fun rows(
        table: String,
        of: TestTenant = tenant,
    ): Long = AppRoleJdbc.inTransaction(of.id) { c -> c.long("SELECT count(*) FROM $table") }

    private fun names(node: JsonNode): List<String> = node.list().map { it.asString() }

    private fun name(who: Person): String = who.account.displayName

    @Test
    fun `a draft becomes the committee's own meeting when its secretary accepts`() {
        val meeting = open(people = listOf(invited, uncleared, director), send = false)
        val item = items(meeting).getValue("Prices")
        paper(meeting, item, "Price list")
        val changes = terms(meeting).ok()
        assertThat(changes["kind"].asString()).isEqualTo("BECOME")
        assertThat(changes["members"].asInt()).isEqualTo(2)
        assertThat(changes["yours"].asBoolean()).isFalse()
        assertThat(changes["classificationId"].asString()).isEqualTo(levels()[1].id.toString())

        val asked = ask(meeting, message = "CANARY-WORD We need a decision.").ok()
        assertThat(asked["status"].asString()).isEqualTo("PENDING")
        // Asking opens nothing: the secretary sees the card, not the meeting.
        assertThat(page(meeting, secretary)).hasStatus(HttpStatus.NOT_FOUND)
        val card = waiting().single()
        assertThat(card["from"].asString()).isEqualTo(name(organiser))
        assertThat(card["title"].asString()).isEqualTo("Supplier review")
        assertThat(card["message"].asString()).isEqualTo("CANARY-WORD We need a decision.")
        assertThat(card["items"].asInt() to card["papers"].asInt()).isEqualTo(2 to 1)
        assertThat(names(card["guests"])).containsExactlyInAnyOrder(name(organiser), name(invited))
        assertThat(card["becomes"].asString()).startsWith("MCC 1/")
        assertThat(kindsOf(secretary)).contains("MEETING_COMMITTEE_ASKED")

        val made = answer(asked.id(), "accept").ok()["meetingId"].asString()
        assertThat(made).isEqualTo(meeting.toString())
        val page = page(meeting, secretary).ok()
        assertThat(page["forumId"].asString()).isEqualTo(committee.toString())
        assertThat(page["status"].asString()).isEqualTo("DRAFT")
        assertThat(page["classificationId"].asString()).isEqualTo(levels()[1].id.toString())
        assertThat(rows("meeting_guest WHERE removed_at IS NULL")).isEqualTo(2)
        // The committee's standard agenda, with the organiser's items and their papers in it, at the committee's level.
        assertThat(draft(meeting, secretary)["sections"].size()).isGreaterThan(1)
        assertThat(items(meeting, secretary)).containsEntry("Prices", item).containsKey("Next steps")
        val laidOut = draft(meeting, secretary)["sections"].list().flatMap { it["items"].list() }
        val moved = laidOut.single { it["title"].asString() == "Prices" }
        assertThat(moved["classificationId"].asString()).isEqualTo(levels()[1].id.toString())
        assertThat(moved["papers"].single()["classificationId"].asString()).isEqualTo(levels()[1].id.toString())
        // Its former organiser is a guest: they see it once its agenda goes out.
        assertThat(page(meeting)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(kindsOf(organiser)).contains("MEETING_COMMITTEE_ACCEPTED")
        assertThat(waiting()).isEmpty()
        Audit.assertAudited(tenant.id, "meeting.committee_asked", meeting.toString(), organiser.id.toString())
        Audit.assertAudited(tenant.id, "meeting.committee_accepted", meeting.toString(), secretary.id.toString())
        Audit.assertAudited(tenant.id, "meeting.made_formal", meeting.toString(), secretary.id.toString())
    }

    @Test
    fun `the committee's meeting opens to its members and guests once it is scheduled, never to someone not cleared`() {
        val meeting = open(people = listOf(invited, uncleared), send = false)
        answer(ask(meeting).ok().id(), "accept").ok()
        act(meeting, "schedule", by = secretary).ok()
        listOf(organiser, invited, director).forEach { assertThat(page(meeting, it)).hasStatusOk() }
        listOf(uncleared, outsider).forEach { assertThat(page(meeting, it)).hasStatus(HttpStatus.NOT_FOUND) }
        assertThat(act(meeting, "cancel", """{"reason":"no"}""", organiser)).hasStatus(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `an item for named people stays with them, and the organiser is told who else reads it there`() {
        val meeting = open(people = listOf(invited, uncleared), send = false)
        val restrict = { title: String, people: List<Person> ->
            changeAgenda(
                meeting,
                "items/${items(meeting).getValue(title)}",
                mapOf("title" to title, "restrictedTo" to people.map { it.id }),
                HttpMethod.PATCH,
            ).ok()
        }
        restrict("Prices", listOf(invited, uncleared))
        restrict("Next steps", listOf(uncleared))
        call(
            HttpMethod.POST,
            "/api/v1/meetings/$meeting/agenda/items",
            organiser,
            """{"kind":"ITEM","title":"Open to all"}""",
            draft(meeting)["version"].asLong(),
        ).ok()
        val limited = terms(meeting).ok()["items"].list().associate { it["title"].asString() to it["limited"].asBoolean() }
        assertThat(limited).isEqualTo(mapOf("Prices" to true, "Next steps" to true, "Open to all" to false))
        answer(ask(meeting).ok().id(), "accept").ok()
        val after = draft(meeting, secretary)["sections"].list().flatMap { it["items"].list() }.associateBy { it["title"].asString() }
        val named = { title: String -> after.getValue(title)["restrictedTo"].toString() }
        assertThat(named("Prices")).contains(invited.id.toString()).doesNotContain(uncleared.id.toString())
        assertThat(named("Next steps")).contains(uncleared.id.toString())
    }

    @Test
    fun `a declined meeting stays as it was, and its organiser reads why`() {
        val meeting = open(send = false)
        val request = ask(meeting).ok().id()
        assertThat(answer(request, "decline")).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(answer(request, "decline", body = mapOf("reason" to "CANARY-REASON Not ours"))).hasStatus(HttpStatus.NO_CONTENT)
        val seen = state(meeting)["request"]
        assertThat(seen["status"].asString()).isEqualTo("DECLINED")
        assertThat(seen["reason"].asString()).isEqualTo("CANARY-REASON Not ours")
        assertThat(kindsOf(organiser)).contains("MEETING_COMMITTEE_DECLINED")
        assertThat(page(meeting).ok().absent("forumId")).isTrue()
        assertThat(answer(request, "accept").reason()).isEqualTo("ANSWERED")
        // Another committee, or the same one, can be asked again; the audit keeps neither the reason nor the message.
        ask(meeting, message = "CANARY-AGAIN").ok()
        assertThat(Audit.entries(tenant.id).filter { "CANARY-" in it.canonical }).isEmpty()
        Audit.assertAudited(tenant.id, "meeting.committee_declined", meeting.toString(), secretary.id.toString())
    }

    @Test
    fun `once sent, a new committee meeting carries the chosen items on and the first stays`() {
        val meeting = open(people = listOf(invited, uncleared), items = listOf("Prices", "Next steps", "Private"))
        val items = items(meeting)
        paper(meeting, items.getValue("Prices"), "Price list")
        changeAgenda(
            meeting,
            "items/${items.getValue("Private")}",
            mapOf("title" to "Private", "restrictedTo" to listOf(uncleared.id)),
            HttpMethod.PATCH,
        ).ok()
        val changes = terms(meeting).ok()
        assertThat(changes["kind"].asString()).isEqualTo("CONTINUE")
        val offered = changes["items"].list().associateBy { it["title"].asString() }
        assertThat(offered.getValue("Prices")["papers"].asInt()).isEqualTo(1)
        assertThat(offered.getValue("Private")["staysBehind"].asString()).isEqualTo("NOBODY_LEFT")

        val request = ask(meeting, items = listOf(items.getValue("Prices"), items.getValue("Private"))).ok().id()
        val card = waiting().single()
        assertThat(card["items"].asInt() to card["papers"].asInt()).isEqualTo(1 to 1)
        assertThat(card.absent("becomes")).isTrue()
        // The secretary sets the date.
        assertThat(answer(request, "accept")).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        val made = UUID.fromString(answer(request, "accept", body = mapOf("times" to times)).ok()["meetingId"].asString())
        assertThat(made).isNotEqualTo(meeting)
        assertThat(items(made, secretary)).containsKey("Prices").doesNotContainKeys("Private", "Next steps")

        assertThat(page(meeting).ok().absent("forumId")).isTrue()
        assertThat(items(meeting)).hasSize(3)
        assertThat(state(meeting)["continuedIn"].size()).isZero()
        act(made, "schedule", by = secretary).ok()
        assertThat(state(meeting)["continuedIn"].single()["meetingId"].asString()).isEqualTo(made.toString())
        assertThat(state(made, organiser)["continues"]["meetingId"].asString()).isEqualTo(meeting.toString())
        assertThat(state(made, organiser).absent("request")).isTrue()
        // Neither link shows a meeting to someone who may not open it, nor the request to someone only invited.
        assertThat(state(made, director).absent("continues")).isTrue()
        assertThat(state(meeting, uncleared)["continuedIn"].size()).isZero()
        assertThat(state(meeting, invited).absent("request")).isTrue()
        Audit.assertAudited(tenant.id, "meeting.carried_on", made.toString(), secretary.id.toString())
    }

    @Test
    fun `a paper that went along opens to the committee's secretary and no longer changes under it`() {
        val meeting = open(people = listOf(invited))
        val item = items(meeting).getValue("Prices")
        val file = uploadPaper(meeting).ok()["fileId"].asString()
        changeAgenda(meeting, "items/$item/papers", mapOf("fileId" to file, "title" to "Price list")).ok()
        val content = { who: Person -> read("/api/v1/files/$file/content", who.session) }
        assertThat(content(secretary)).hasStatus(HttpStatus.NOT_FOUND)
        val request = ask(meeting, items = listOf(item)).ok().id()
        assertThat(content(secretary)).hasStatus(HttpStatus.NOT_FOUND)
        answer(request, "accept", body = mapOf("times" to times)).ok()
        assertThat(content(secretary)).hasStatusOk()
        assertThat(content(outsider)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(rows("meeting_paper")).isEqualTo(2)
    }

    @Test
    fun `the committee's own secretary makes it formal at once`() {
        seat(committee, organiser, ForumRole.SECRETARY)
        val draft = open(send = false)
        assertThat(terms(draft).ok()["yours"].asBoolean()).isTrue()
        val done = ask(draft).ok()
        assertThat(done["status"].asString()).isEqualTo("ACCEPTED")
        assertThat(done["meetingId"].asString()).isEqualTo(draft.toString())
        assertThat(page(draft).ok()["forumId"].asString()).isEqualTo(committee.toString())

        val sent = open()
        assertThat(ask(sent)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        val next = ask(sent, times = times).ok()["meetingId"].asString()
        assertThat(next).isNotEqualTo(sent.toString())
        assertThat(kindsOf(secretary)).doesNotContain("MEETING_COMMITTEE_ASKED")
    }

    @Test
    fun `only the organiser asks, one committee at a time, of one they are cleared for that has a secretary`() {
        val meeting = open(send = false)
        val administrator = person(clearance = 1)
        grant(administrator, Permission.FORUMS_MANAGE, Permission.FORUM_READ)
        listOf(invited, outsider, administrator, secretary).forEach {
            assertThat(ask(meeting, by = it)).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(terms(meeting, it)).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(read("/api/v1/meetings/$meeting/committee", it.session)).hasStatus(HttpStatus.NOT_FOUND)
        }
        val low = open(by = uncleared, send = false, people = listOf(invited))
        assertThat(terms(low, uncleared)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(ask(low, by = uncleared)).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        val nobody = forum("risk", "BRC", "Board Risk Committee", rank = 0)
        assertThat(terms(meeting, forum = nobody).ok()["possible"].asBoolean()).isFalse()
        assertThat(ask(meeting, forum = nobody).reason()).isEqualTo("NO_SECRETARY")

        ask(meeting).ok()
        assertThat(ask(meeting).reason()).isEqualTo("ALREADY_ASKED")
        val sent = open()
        assertThat(ask(sent, by = invited)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(ask(sent, items = listOf(UUID.randomUUID()))).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
    }

    @Test
    fun `only the committee's secretary answers, at the version they read`() {
        val meeting = open(send = false)
        val request = ask(meeting).ok().id()
        val administrator = person(clearance = 1)
        grant(administrator, Permission.FORUMS_MANAGE)
        val elsewhere = person(clearance = 1)
        seat(forum("risk", "BRC", "Board Risk Committee", rank = 1), elsewhere, ForumRole.SECRETARY)
        listOf(organiser, invited, director, outsider, administrator, elsewhere).forEach {
            assertThat(waiting(it)).isEmpty()
            assertThat(answer(request, "accept", it)).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(answer(request, "decline", it, mapOf("reason" to "no"))).hasStatus(HttpStatus.NOT_FOUND)
        }
        assertThat(answer(request, "accept", version = null)).hasStatus(HttpStatus.PRECONDITION_REQUIRED)
        assertThat(answer(request, "accept", version = 7)).hasStatus(HttpStatus.PRECONDITION_FAILED)
        val other = registry.aTestTenant(transactions, settings, "formal-other", mfaRequired = false)
        val password = aPassword()
        val stranger = mvc.signIn(other, accounts.anActiveUser(transactions, other, password).email, password)
        val refused =
            mvc.sendJson(HttpMethod.POST, other, "/api/v1/committee-requests/$request/accept", stranger, "{}", mapOf("If-Match" to "\"0\""))
        assertThat(refused).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(rows("meeting_committee_request", other)).isZero()
        assertThat(rows("meeting_committee_request")).isEqualTo(1)
    }

    @Test
    fun `sending or discarding the draft, or withdrawing, ends the question`() {
        val sent = open(send = false)
        val first = ask(sent).ok().id()
        act(sent, "send").ok()
        assertThat(state(sent)["request"]["status"].asString()).isEqualTo("WITHDRAWN")
        assertThat(answer(first, "accept").reason()).isEqualTo("ANSWERED")

        ask(sent).ok()
        call(HttpMethod.POST, "/api/v1/meetings/$sent/committee-request/withdraw", organiser).ok()
        Audit.assertAudited(tenant.id, "meeting.committee_request_withdrawn", sent.toString(), organiser.id.toString())
        assertThat(waiting()).isEmpty()
        assertThat(call(HttpMethod.POST, "/api/v1/meetings/$sent/committee-request/withdraw", organiser).reason()).isEqualTo("NOT_ASKED")

        ask(sent).ok()
        act(sent, "cancel", """{"reason":"No longer needed"}""").ok()
        assertThat(waiting()).isEmpty()
        assertThat(ask(sent).reason()).isEqualTo("WRONG_STATE")
    }

    @Test
    fun `a double submit asks once, and two answers at once make one meeting`() {
        val meeting = open()
        val key = UUID.randomUUID().toString()
        val twice = List(2) { ask(meeting, key = key).ok().id() }
        assertThat(twice.toSet()).hasSize(1)
        val before = rows("meeting")
        val both =
            Executors.newFixedThreadPool(2).use { pool ->
                pool
                    .invokeAll(List(2) { Callable { answer(twice[0], "accept", body = mapOf("times" to times)).response.status } })
                    .map { it.get() }
            }
        assertThat(both).containsExactlyInAnyOrder(200, 409)
        assertThat(rows("meeting")).isEqualTo(before + 1)
    }

    @Test
    fun `a new organiser is asked nothing for what the one before asked`() {
        val meeting = open()
        val key = UUID.randomUUID().toString()
        val item = items(meeting).getValue("Prices")
        val request = ask(meeting, items = listOf(item), key = key).ok().id()
        handOver(meeting, second).ok()
        assertThat(waiting()).isEmpty()
        assertThat(state(meeting, second)["request"]["status"].asString()).isEqualTo("WITHDRAWN")
        assertThat(answer(request, "accept", body = mapOf("times" to times)).reason()).isEqualTo("ANSWERED")
        // The same call again, from who no longer runs it, answers nothing of it.
        assertThat(ask(meeting, items = listOf(item), key = key)).hasStatus(HttpStatus.NOT_FOUND)
        ask(meeting, by = second, items = listOf(item)).ok()
    }

    @Test
    fun `what is put under a chosen item after asking does not go along, and what was there does`() {
        val meeting = open()
        val prices = items(meeting).getValue("Prices")
        val under = { title: String ->
            changeAgenda(meeting, "items", mapOf("kind" to "ITEM", "parentId" to prices, "title" to title)).ok()
        }
        under("Asked for")
        val request = ask(meeting, items = listOf(prices)).ok().id()
        under("CANARY-LATER")
        val made = UUID.fromString(answer(request, "accept", body = mapOf("times" to times)).ok()["meetingId"].asString())
        assertThat(draft(made, secretary).toString()).contains("Prices", "Asked for").doesNotContain("CANARY-LATER", "Next steps")
    }

    @Test
    fun `the database keeps an answer that was given`() {
        val request = ask(open(send = false)).ok().id()
        answer(request, "decline", body = mapOf("reason" to "Not ours"))
        assertThatThrownBy {
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.prepareStatement("UPDATE meeting_committee_request SET status = 'PENDING' WHERE id = ?::uuid").use {
                    it.setString(1, request)
                    it.executeUpdate()
                }
            }
        }.hasMessageContaining("was answered already")
    }
}
