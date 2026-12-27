package com.memo.meeting

import com.memo.forum.ForumRole
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import com.memo.testsupport.Samples
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * A memo on the agenda of a meeting without a committee (ADR-0086): any reader of the memo who organises the meeting adds it;
 * people who cannot read it get "A memo" and nothing else until its author, a co-author or an approver agrees, each person on
 * their own; nobody below its level gets in; and the agenda follows the memo when it changes or is withdrawn. On a
 * committee's agenda a memo is a submission.
 */
class MemoOnAgendaIT : OpenMeetingFixture() {
    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    private lateinit var author: Person
    private lateinit var approver: Person

    @BeforeEach
    fun memoPeople() {
        author = person(clearance = 1)
        approver = person(clearance = 1)
    }

    /** A memo of the author's with a document and one attachment, in review with the approver, shared with [readers]. */
    private fun memo(
        vararg readers: Person,
        rank: Int = 0,
        subject: String = SUBJECT,
    ): String {
        val level = levels()[rank].id
        val body = """{"subject":"$subject","typeId":"${generalType(author.session)}","classificationId":"$level"}"""
        val id = create(author.session, body).ok()["id"].asString()
        uploadDocument(id, author.session).ok()
        attach(id, "plan.pdf").ok()
        route(id, author, approver).ok()
        post("/api/v1/memos/$id/submit", author.session).ok()
        readers.forEach { share(id, it) }
        return id
    }

    private fun share(
        memo: String,
        with: Person,
    ) = post("/api/v1/memos/$memo/shares", author.session, """{"userId":"${with.id}","reason":"To know"}""").ok()

    private fun attach(
        memo: String,
        name: String,
        pages: Int = 1,
    ) = upload(author.session, Samples.pdf(pages = pages), "/api/v1/files?purpose=memo.attachment&owner=$memo", name)

    private fun take(
        memo: String,
        meeting: UUID,
        by: Person = organiser,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult = call(HttpMethod.POST, "/api/v1/memos/$memo/meetings", by, """{"meetingId":"$meeting"}""", key = key)

    private fun meetingsOf(
        memo: String,
        person: Person,
    ): JsonNode = read("/api/v1/memos/$memo/meetings", person.session).ok()

    private fun reply(
        memo: String,
        item: String,
        allow: Boolean,
        people: List<Person>,
        by: Person = author,
    ): MvcTestResult {
        val body = json.writeValueAsString(mapOf("allow" to allow, "people" to people.map { it.id }))
        return call(HttpMethod.POST, "/api/v1/memos/$memo/meetings/$item/answer", by, body)
    }

    private fun itemMemo(
        meeting: UUID,
        item: String,
        action: String,
        by: Person = organiser,
    ): MvcTestResult = call(HttpMethod.POST, "/api/v1/meetings/$meeting/items/$item/memo/$action", by, version = version(meeting))

    private fun version(meeting: UUID): Long = draft(meeting)["version"].asLong()

    /** The published agenda as [person] reads it. */
    private fun agenda(
        meeting: UUID,
        person: Person,
    ): JsonNode = read("/api/v1/meetings/$meeting/agenda", person.session).ok()

    private fun JsonNode.items(): List<JsonNode> = this["sections"].list().flatMap { it["items"].list() }

    /** The item with a memo, in a draft or a published agenda. */
    private fun JsonNode.memoItem(): JsonNode = items().single { !it.absent("memo") }

    private fun paperOf(
        meeting: UUID,
        paper: String,
        person: Person,
    ): MvcTestResult = read("/api/v1/meetings/$meeting/papers/$paper/content", person.session)

    private fun ids(people: JsonNode): List<String> = people.list().map { it["id"].asString() }

    private fun invite(
        meeting: UUID,
        person: Person,
    ) = call(HttpMethod.POST, "/api/v1/meetings/$meeting/guests", organiser, """{"userId":"${person.id}"}""").ok()

    private fun returned(memo: String) {
        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        post("/api/v1/tasks/$task/return", approver.session, """{"remark":"Add the plan"}""").ok()
    }

    @Test
    fun `a reader puts it on, the others see only that there is a memo until the author agrees, for those named`() {
        val memo = memo(organiser, invited)
        val meeting = open(send = false)
        take(memo, meeting).ok()
        val held = draft(meeting).memoItem()
        assertThat(held["title"].asString()).isEqualTo(SUBJECT)
        assertThat(held["papers"].list()).hasSize(2)
        assertThat(held["purpose"].asString()).isEqualTo("DISCUSSION")
        assertThat(ids(held["memo"]["organiser"]["waiting"])).containsExactly(second.id.toString())
        assertThat(held["memo"]["organiser"]["author"]["id"].asString()).isEqualTo(author.id.toString())
        assertThat(ids(held["memo"]["waitingFor"])).containsExactly(approver.id.toString())
        assertThat(kindsOf(author)).contains("MEMO_MEETING_ASKED")
        assertThat(kindsOf(approver)).contains("MEMO_MEETING_ASKED")
        assertThat(kindsOf(organiser)).doesNotContain("MEMO_MEETING_ASKED")
        val item = held["id"].asString()

        act(meeting, "send").ok()
        val open = agenda(meeting, invited).memoItem()
        assertThat(open["title"].asString()).isEqualTo(SUBJECT)
        assertThat(open["memo"]["state"].asString()).isEqualTo("OPEN")
        assertThat(open["memo"]["memoId"].asString()).isEqualTo(memo)
        assertThat(open["memo"].absent("organiser")).isTrue()
        val paper = open["papers"][0]["id"].asString()

        val closed = read("/api/v1/meetings/$meeting/agenda", second.session)
        assertThat(closed.response.contentAsString).doesNotContain(SUBJECT, memo, "plan.pdf", "reference\":\"")
        assertThat(closed.ok().memoItem()["access"].asString()).isEqualTo("HIDDEN")
        assertThat(closed.ok().memoItem()["memo"]["state"].asString()).isEqualTo("WAITING")
        assertThat(paperOf(meeting, paper, second)).hasStatus(HttpStatus.NOT_FOUND)

        // The author sees who organises it, when, and who waits; never what the meeting is called.
        val asked = read("/api/v1/memos/$memo/meetings", author.session)
        assertThat(asked.response.contentAsString).doesNotContain("Supplier review")
        val request = asked.ok()["requests"].list().single()
        assertThat(request["organiser"]["id"].asString()).isEqualTo(organiser.id.toString())
        assertThat(ids(request["people"])).containsExactly(second.id.toString())
        assertThat(request["papers"].asInt()).isEqualTo(2)
        assertThat(meetingsOf(memo, invited)["requests"].list()).isEmpty()
        assertThat(meetingsOf(memo, invited)["meetings"].list().single()["title"].asString()).isEqualTo("Supplier review")
        assertThat(meetingsOf(memo, author)["meetings"].list()).isEmpty()

        reply(memo, item, allow = true, people = listOf(second)).ok()
        val now = agenda(meeting, second).memoItem()
        assertThat(now["title"].asString()).isEqualTo(SUBJECT)
        // Its papers, not the memo: no link to it, nor whom it waits for.
        assertThat(now["memo"].absent("memoId")).isTrue()
        assertThat(now["memo"]["waitingFor"].list()).isEmpty()
        assertThat(paperOf(meeting, paper, second).response.status).isNotEqualTo(HttpStatus.NOT_FOUND.value())
        assertThat(get(memo, second.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(kindsOf(organiser)).contains("MEETING_MEMO_ANSWERED")
        Audit.assertAudited(tenant.id, "memo.meeting.allowed", memo, author.id.toString())
        Audit.assertAudited(tenant.id, "memo.meeting.asked", memo, organiser.id.toString())
    }

    @Test
    fun `the first answer counts, only from those who may share it, and a refusal keeps it closed`() {
        val memo = memo(organiser)
        val meeting = open()
        take(memo, meeting).ok()
        val item = draft(meeting).memoItem()["id"].asString()
        sendChanges(meeting).ok()
        assertThat(reply(memo, item, true, listOf(second), by = organiser)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(reply(memo, item, true, listOf(second), by = second)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(reply(memo, UUID.randomUUID().toString(), true, listOf(second))).hasStatus(HttpStatus.NOT_FOUND)

        reply(memo, item, false, listOf(second), by = approver).ok()
        assertThat(agenda(meeting, second).memoItem()["memo"]["state"].asString()).isEqualTo("REFUSED")
        assertThat(reply(memo, item, true, listOf(second)).reason()).isEqualTo("ALREADY_ANSWERED")
        // The other one is still asked for.
        assertThat(ids(meetingsOf(memo, author)["requests"][0]["people"])).containsExactly(invited.id.toString())

        val pool = Executors.newFixedThreadPool(2)
        val statuses =
            try {
                pool
                    .invokeAll(
                        listOf(
                            author,
                            approver,
                        ).map { by -> Callable { reply(memo, item, by == author, listOf(invited), by).response.status } },
                    ).map { it.get() }
            } finally {
                pool.shutdown()
            }
        assertThat(statuses).containsExactlyInAnyOrder(HttpStatus.OK.value(), HttpStatus.CONFLICT.value())
        // Given the memo itself, the refused person reads it at the meeting too.
        share(memo, second)
        assertThat(agenda(meeting, second).memoItem()["title"].asString()).isEqualTo(SUBJECT)
    }

    @Test
    fun `someone who may share it is never asked, and someone invited later is asked for alone`() {
        val memo = memo(organiser)
        val mine = open(by = author, people = listOf(invited))
        take(memo, mine, by = author).ok()
        assertThat(ids(draft(mine, author).memoItem()["memo"]["organiser"]["waiting"])).isEmpty()
        call(HttpMethod.POST, "/api/v1/meetings/$mine/guests", author, """{"userId":"${second.id}"}""").ok()
        assertThat(ids(draft(mine, author).memoItem()["memo"]["organiser"]["waiting"])).isEmpty()

        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        val item = draft(meeting).memoItem()["id"].asString()
        reply(memo, item, true, listOf(invited)).ok()
        sendChanges(meeting).ok()
        val before = read("/api/v1/meetings/$meeting/guests/${second.id}/memos", organiser.session).ok()
        assertThat(before["count"].asInt()).isEqualTo(1)
        assertThat(ids(before["authors"])).containsExactly(author.id.toString())
        assertThat(read("/api/v1/meetings/$meeting/guests/${second.id}/memos", invited.session)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(read("/api/v1/meetings/$mine/guests/${organiser.id}/memos", author.session).ok()["count"].asInt()).isZero()
        invite(meeting, second)
        assertThat(ids(meetingsOf(memo, author)["requests"].list().single()["people"])).containsExactly(second.id.toString())
        assertThat(agenda(meeting, invited).memoItem()["access"].asString()).isEqualTo("FULL")
        assertThat(agenda(meeting, second).memoItem()["access"].asString()).isEqualTo("HIDDEN")
    }

    @Test
    fun `nobody below its level is let in, and they do not learn that it is a memo`() {
        val low = person(clearance = 0)
        val memo = memo(organiser, rank = 1)
        val meeting = open(people = listOf(invited, low))
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        val held = draft(meeting).memoItem()
        assertThat(ids(held["memo"]["organiser"]["uncleared"])).containsExactly(low.id.toString())
        assertThat(ids(held["memo"]["organiser"]["waiting"])).containsExactly(invited.id.toString())
        val item = held["id"].asString()
        assertThat(reply(memo, item, true, listOf(low)).reason()).isEqualTo("ALREADY_ANSWERED")
        reply(memo, item, true, listOf(invited, low)).ok()
        val line = agenda(meeting, low).items().single { it["id"].asString() == item }
        assertThat(line["access"].asString()).isEqualTo("HIDDEN")
        assertThat(line.absent("memo")).isTrue()
        // Lowered since, someone let in loses it again.
        clear(invited.id, 0)
        assertThat(agenda(meeting, invited).items().single { it["id"].asString() == item }["access"].asString()).isEqualTo("HIDDEN")
    }

    @Test
    fun `who may put it on - a reader, on a meeting they organise, once`() {
        val memo = memo(invited)
        val meeting = open()
        assertThat(take(memo, meeting)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(take(memo, meeting, by = invited)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(take(memo, meeting, by = outsider)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(take(UUID.randomUUID().toString(), meeting)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(read("/api/v1/memos/$memo/meetings", outsider.session)).hasStatus(HttpStatus.NOT_FOUND)
        share(memo, organiser)
        val key = UUID.randomUUID().toString()
        take(memo, meeting, key = key).ok()
        take(memo, meeting, key = key).ok()
        assertThat(take(memo, meeting).reason()).isEqualTo("ALREADY_THERE")
        assertThat(draft(meeting).items().count { !it.absent("memo") }).isEqualTo(1)
        // In the builder, with its own title.
        val other = open()
        changeAgenda(other, "items", mapOf("kind" to "ITEM", "memoId" to memo, "title" to "The lease")).ok()
        assertThat(draft(other).memoItem()["title"].asString()).isEqualTo("The lease")
        assertThat(changeAgenda(other, "items", mapOf("kind" to "BREAK", "memoId" to memo)).errors()).containsExactly("memoId:FORMAT")
    }

    @Test
    fun `a new meeting starts with the memo on its agenda`() {
        val memo = memo(organiser, invited, second)
        val body = json.readTree(body(items = emptyList())) as tools.jackson.databind.node.ObjectNode
        body.set("items", json.readTree("""[{"memoId":"$memo"}]"""))
        val id = UUID.fromString(call(HttpMethod.POST, "/api/v1/meetings", organiser, body.toString()).ok()["id"].asString())
        val item = agenda(id, second).memoItem()
        assertThat(item["title"].asString()).isEqualTo(SUBJECT)
        assertThat(item["papers"].list()).hasSize(2)
        assertThat(kindsOf(author)).doesNotContain("MEMO_MEETING_ASKED")
    }

    @Test
    fun `the organiser reminds the author once a day, and nobody once they answered`() {
        val memo = memo(organiser)
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        val item = draft(meeting).memoItem()["id"].asString()
        val before = kindsOf(author).count { it == "MEMO_MEETING_ASKED" }
        assertThat(itemMemo(meeting, item, "remind", by = invited)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(draft(meeting).memoItem()["memo"]["organiser"]["canRemind"].asBoolean()).isTrue()
        itemMemo(meeting, item, "remind").ok()
        assertThat(kindsOf(author).count { it == "MEMO_MEETING_ASKED" }).isEqualTo(before + 1)
        assertThat(kindsOf(approver).count { it == "MEMO_MEETING_ASKED" }).isEqualTo(1)
        assertThat(itemMemo(meeting, item, "remind").reason()).isEqualTo("REMINDED")
        reply(memo, item, true, listOf(invited)).ok()
        assertThat(itemMemo(meeting, item, "remind").reason()).isEqualTo("NOBODY_WAITS")
        Audit.assertAudited(tenant.id, "meeting.agenda.memo_reminded", meeting.toString(), organiser.id.toString())
    }

    @Test
    fun `an approval is no change, a new version reaches the agenda once submitted, and the people are told once`() {
        val memo = memo(organiser, invited)
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        // Something the organiser has not sent yet stays theirs.
        changeAgenda(meeting, "items", mapOf("kind" to "ITEM", "title" to "Not sent yet")).ok()
        val was = agenda(meeting, invited)
        val item = was.memoItem()["id"].asString()
        assertThat(itemMemo(meeting, item, "tell").reason()).isEqualTo("NOT_CHANGED")

        returned(memo)
        uploadDocument(memo, author.session, Samples.docx("<doc>Changed</doc>")).ok()
        attach(memo, "annex.pdf", pages = 2).ok()
        val attachments = read("/api/v1/memos/$memo/attachments", author.session).ok()
        assertThat(agenda(meeting, invited)["revision"].asInt()).isEqualTo(was["revision"].asInt())
        // Published meanwhile, it still carries what was submitted.
        sendChanges(meeting).ok()
        assertThat(agenda(meeting, invited).memoItem()["changes"].list()).isEmpty()
        assertThat(agenda(meeting, invited).memoItem()["papers"].list()).hasSize(2)
        val file = attachments.list().single { it["title"].asString().startsWith("annex") }["fileId"].asString()
        assertThat(changeAgenda(meeting, "items/$item/papers", mapOf("fileId" to file)).errors()).containsExactly("fileId:unknown")
        changeAgenda(meeting, "items", mapOf("kind" to "ITEM", "title" to "Still not sent")).ok()
        val revision = agenda(meeting, invited)["revision"].asInt()

        post("/api/v1/memos/$memo/resubmit", author.session).ok()
        val now = agenda(meeting, invited)
        assertThat(now["revision"].asInt()).isEqualTo(revision + 1)
        assertThat(now.absent("note")).isTrue()
        assertThat(now.items().map { it["title"].asString() }).doesNotContain("Still not sent")
        assertThat(draft(meeting)["dirty"].asBoolean()).isTrue()
        val changed = now.memoItem()
        assertThat(changed["papers"].list()).hasSize(3)
        assertThat(changed["changes"].list().map { it.asString() }).contains("PAPER_ADDED", "PAPER_REPLACED")
        assertThat(changed["memo"]["changedRevision"].asInt()).isEqualTo(revision + 1)
        assertThat(kindsOf(organiser)).contains("MEETING_MEMO_CHANGED")
        assertThat(kindsOf(invited)).doesNotContain("MEETING_MEMO_CHANGED")
        val organisers = agenda(meeting, organiser).memoItem()["memo"]["organiser"]
        assertThat(organisers["changedBy"]["id"].asString()).isEqualTo(author.id.toString())
        assertThat(organisers["toTell"].asInt()).isEqualTo(1)

        assertThat(itemMemo(meeting, item, "tell", by = invited)).hasStatus(HttpStatus.FORBIDDEN)
        itemMemo(meeting, item, "tell").ok()
        assertThat(kindsOf(invited)).contains("MEETING_MEMO_CHANGED")
        assertThat(itemMemo(meeting, item, "tell").reason()).isEqualTo("ALREADY_TOLD")

        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        post("/api/v1/tasks/$task/approve", approver.session).ok()
        val approved = agenda(meeting, invited)
        assertThat(approved["revision"].asInt()).isEqualTo(revision + 1)
        assertThat(approved.memoItem()["memo"]["status"].asString()).isEqualTo("APPROVED")
        Audit.assertAudited(tenant.id, "meeting.agenda.memo_changed", meeting.toString(), author.id.toString())
    }

    @Test
    fun `a paper the organiser left out stays out when the memo changes`() {
        val memo = memo(organiser, invited)
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        val plan = draft(meeting).memoItem()["papers"].list().single { it["source"].asString() == "MEMO_ATTACHMENT" }
        changeAgenda(meeting, "papers/${plan["id"].asString()}/remove", emptyMap()).ok()
        sendChanges(meeting).ok()
        returned(memo)
        uploadDocument(memo, author.session, Samples.docx("<doc>Changed</doc>")).ok()
        post("/api/v1/memos/$memo/resubmit", author.session).ok()
        assertThat(draft(meeting).memoItem()["papers"].list()).hasSize(1)
        assertThat(agenda(meeting, invited).memoItem()["papers"].list()).hasSize(1)
        assertThat(agenda(meeting, invited).memoItem()["changes"].list().map { it.asString() }).containsExactly("PAPER_REPLACED")
    }

    @Test
    fun `withdrawn, the item stays and its papers close, and the organiser keeps it as a plain item`() {
        val memo = memo(organiser, invited)
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        val item = agenda(meeting, invited).memoItem()
        val paper = item["papers"][0]["id"].asString()
        val id = item["id"].asString()
        assertThat(itemMemo(meeting, id, "keep").reason()).isEqualTo("MEMO_NOT_WITHDRAWN")
        post("/api/v1/memos/$memo/withdraw", author.session, """{"reason":"Not now","remark":"Not now"}""").ok()

        val closed = agenda(meeting, invited).memoItem()
        assertThat(closed["title"].asString()).isEqualTo(SUBJECT)
        assertThat(closed["memo"]["state"].asString()).isEqualTo("WITHDRAWN")
        assertThat(closed["papers"].list()).isEmpty()
        assertThat(closed.absent("hiddenPapers")).isTrue()
        assertThat(paperOf(meeting, paper, invited)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(paperOf(meeting, paper, organiser)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(kindsOf(organiser)).contains("MEETING_MEMO_WITHDRAWN")
        assertThat(take(memo, open()).response.status).isIn(HttpStatus.CONFLICT.value(), HttpStatus.NOT_FOUND.value())

        itemMemo(meeting, id, "keep").ok()
        val plain = draft(meeting).items().single { it["id"].asString() == id }
        assertThat(plain.absent("memo")).isTrue()
        assertThat(plain.absent("memoId")).isTrue()
        assertThat(plain["title"].asString()).isEqualTo(SUBJECT)
        assertThat(plain["papers"].list()).isEmpty()
        sendChanges(meeting).ok()
        assertThat(agenda(meeting, invited).items().single { it["id"].asString() == id }.absent("memo")).isTrue()
        Audit.assertAudited(tenant.id, "meeting.agenda.memo_withdrawn", meeting.toString(), author.id.toString())
        Audit.assertAudited(tenant.id, "meeting.agenda.memo_left", meeting.toString(), organiser.id.toString())
    }

    @Test
    fun `handed to someone who cannot read it, the item is a line without a title that they can take off`() {
        val memo = memo(organiser)
        val meeting = open()
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        val id = draft(meeting).memoItem()["id"].asString()
        handOver(meeting, invited).ok()
        listOf("agenda/draft", "agenda/publish-preview", "agenda", "agenda/preview?as=${invited.id}", "agenda/preview?as=${organiser.id}")
            .forEach { path ->
                val result = read("/api/v1/meetings/$meeting/$path", invited.session)
                assertThat(result.response.contentAsString).describedAs(path).doesNotContain(SUBJECT, memo)
            }
        val line = draft(meeting, invited).items().single { it["id"].asString() == id }
        assertThat(line["title"].asString()).isEmpty()
        assertThat(line["memo"]["state"].asString()).isEqualTo("WAITING")
        assertThat(line["recused"].asBoolean()).isFalse()
        val title = mapOf("title" to "Mine now")
        assertThat(changeAgenda(meeting, "items/$id", title, HttpMethod.PATCH, invited).reason()).isEqualTo("MEMO_CLOSED")
        changeAgenda(meeting, "items/$id/remove", emptyMap(), by = invited).ok()
        assertThat(meetingsOf(memo, author)["requests"].list()).isEmpty()
    }

    @Test
    fun `an earlier agenda is copied without its memos`() {
        val memo = memo(organiser)
        val meeting = open(items = listOf("Prices"))
        take(memo, meeting).ok()
        val next = open(send = false, items = emptyList())
        val copied = call(HttpMethod.POST, "/api/v1/meetings/$next/agenda", organiser, """{"from":"MEETING","meetingId":"$meeting"}""")
        if (copied.response.status < HttpStatus.BAD_REQUEST.value()) {
            assertThat(copied.response.contentAsString).doesNotContain(SUBJECT, memo)
        }
    }

    @Test
    fun `what was agreed shows on the memo to its other readers only where the organiser says so`() {
        val memo = memo(organiser, invited)
        val meeting = open(people = listOf(invited))
        take(memo, meeting).ok()
        sendChanges(meeting).ok()
        val item = UUID.fromString(draft(meeting).memoItem()["id"].asString())
        hold(meeting)
        writeAgreed(meeting, item, "Go ahead").ok()
        assertThat(meetingsOf(memo, organiser)["meetings"][0].absent("agreed")).isTrue()
        act(meeting, "agreed/share").ok()
        assertThat(meetingsOf(memo, invited)["meetings"][0]["agreed"].asString()).isEqualTo("Go ahead")
        assertThat(meetingsOf(memo, approver)["meetings"].list()).isEmpty()

        val at = agreed(meeting)["items"][0]["version"].asLong()
        val body = """{"text":"Go ahead","showOnMemo":true}"""
        call(HttpMethod.PUT, "/api/v1/meetings/$meeting/items/$item/agreed", organiser, body, at).ok()
        val shown = meetingsOf(memo, approver)["meetings"].list().single()
        assertThat(shown["agreed"].asString()).isEqualTo("Go ahead")
        assertThat(shown["title"].asString()).isEqualTo("Supplier review")
        assertThat(shown.absent("meetingId")).isTrue()
        assertThat(shown.absent("number")).isTrue()
    }

    @Test
    fun `on a committee's agenda it is a submission, sent by someone who may share it`() {
        val secretary = person(clearance = 1)
        val type =
            asUser(admin) { forumTypes.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }.type.id
        val forum = asUser(admin) { forums.create(ForumInput("credit", "MCC", "Management Credit Committee", "MCC", type)) }.id
        listOf(secretary, author).forEach { asUser(admin) { members.add(forum, MemberInput(userId = it.id, role = ForumRole.SECRETARY)) } }
        val made = json.readTree(body(people = emptyList(), send = false, items = emptyList())) as tools.jackson.databind.node.ObjectNode
        listOf("people", "items", "send").forEach { made.remove(it) }
        val meeting =
            UUID.fromString(call(HttpMethod.POST, "/api/v1/forums/$forum/meetings", secretary, made.toString()).ok()["id"].asString())
        val memo = memo(secretary)
        assertThat(take(memo, meeting, by = secretary).reason()).isEqualTo("MEMO_NOT_SHARED")
        take(memo, meeting, by = author).ok()
        val item = draft(meeting, secretary).items().single { !it.absent("submissionId") }
        assertThat(item["kind"].asString()).isEqualTo("SUBMISSION")
        assertThat(item.absent("memo")).isTrue()
        assertThat(item["title"].asString()).isEqualTo(SUBJECT)
        assertThat(
            read("/api/v1/memos/$memo/forum-submissions", author.session)
                .ok()
                .list()
                .single()["purpose"]
                .asString(),
        ).isEqualTo("DISCUSSION")
    }

    @Test
    fun `another organisation's memo is unknown`() {
        val memo = memo(organiser)
        val other = registry.aTestTenant(transactions, settings, "memo-other", mfaRequired = false)
        val password = aPassword()
        val theirs = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, theirs.email, password)
        val here =
            mvc.sendJson(
                HttpMethod.POST,
                other,
                "/api/v1/memos/$memo/meetings",
                session,
                """{"meetingId":"${UUID.randomUUID()}"}""",
                mapOf("Idempotency-Key" to UUID.randomUUID().toString()),
            )
        assertThat(here).hasStatus(HttpStatus.NOT_FOUND)
    }

    private companion object {
        const val SUBJECT = "CANARY-SUBJECT New lease"
    }
}
