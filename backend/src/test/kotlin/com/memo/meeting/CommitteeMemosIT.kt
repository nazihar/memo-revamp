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
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import tools.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/**
 * The memos on the agenda of a meeting a committee takes on (ADR-0088): one the organiser may share goes to the committee as
 * a submission for discussion; one never submitted, withdrawn, or not theirs to share stays behind, and they are told before
 * they ask.
 */
class CommitteeMemosIT : OpenMeetingFixture() {
    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    private lateinit var secretary: Person
    private lateinit var director: Person
    private lateinit var author: Person
    private lateinit var approver: Person
    private lateinit var committee: UUID

    @BeforeEach
    fun memoPeople() {
        secretary = person(clearance = 1)
        director = person(clearance = 1)
        author = person(clearance = 1)
        approver = person(clearance = 1)
        val type =
            asUser(admin) { forumTypes.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }.type.id
        committee = asUser(admin) { forums.create(ForumInput("credit", "MCC", "Management Credit Committee", "MCC", type)) }.id
        asUser(admin) { members.add(committee, MemberInput(userId = secretary.id, role = ForumRole.SECRETARY)) }
        asUser(admin) { members.add(committee, MemberInput(userId = director.id, role = ForumRole.MEMBER)) }
    }

    /** A memo of [by]'s with a document and an attachment, submitted unless it is a [draft]. */
    private fun memo(
        subject: String,
        by: Person = organiser,
        draft: Boolean = false,
    ): String {
        val body = """{"subject":"$subject","typeId":"${generalType(by.session)}","classificationId":"${levels()[0].id}"}"""
        val id = create(by.session, body).ok()["id"].asString()
        uploadDocument(id, by.session).ok()
        upload(by.session, Samples.pdf(pages = 1), "/api/v1/files?purpose=memo.attachment&owner=$id", "plan.pdf").ok()
        route(id, by, approver).ok()
        if (!draft) post("/api/v1/memos/$id/submit", by.session).ok()
        return id
    }

    private fun take(
        memo: String,
        meeting: UUID,
    ) = call(
        HttpMethod.POST,
        "/api/v1/memos/$memo/meetings",
        organiser,
        """{"meetingId":"$meeting"}""",
        key = UUID.randomUUID().toString(),
    ).ok()

    private fun share(memo: String) =
        post("/api/v1/memos/$memo/shares", author.session, """{"userId":"${organiser.id}","reason":"To know"}""").ok()

    private fun terms(
        meeting: UUID,
        by: Person = organiser,
    ): Map<String, JsonNode> =
        read("/api/v1/meetings/$meeting/committee-terms?forumId=$committee", by.session)
            .ok()["items"]
            .list()
            .associateBy { if (it.absent("title")) "" else it["title"].asString() }

    private fun behind(item: JsonNode?): String? = item?.takeUnless { it.absent("staysBehind") }?.get("staysBehind")?.asString()

    private fun ask(
        meeting: UUID,
        items: Collection<UUID> = emptyList(),
        by: Person = organiser,
    ): String {
        val body = json.writeValueAsString(mapOf("forumId" to committee, "itemIds" to items))
        val path = "/api/v1/meetings/$meeting/committee-requests"
        return call(HttpMethod.POST, path, by, body, key = UUID.randomUUID().toString()).ok()["id"].asString()
    }

    private fun accept(
        request: String,
        times: Map<String, String>? = null,
    ): UUID {
        val body = json.writeValueAsString(mapOf("times" to times))
        val done = call(HttpMethod.POST, "/api/v1/committee-requests/$request/accept", secretary, body, version = 0).ok()
        return UUID.fromString(done["meetingId"].asString())
    }

    private val times: Map<String, String>
        get() = LocalDate.now().plusDays(DAYS_AHEAD + 7).let { mapOf("startsAt" to "${it}T10:00:00", "endsAt" to "${it}T11:00:00") }

    private fun onAgenda(meeting: UUID): Map<String, JsonNode> =
        draft(meeting, secretary)["sections"].list().flatMap { it["items"].list() }.associateBy { it["title"].asString() }

    private fun submissions(
        memo: String,
        by: Person,
    ): List<JsonNode> = read("/api/v1/memos/$memo/forum-submissions", by.session).ok().list()

    @Test
    fun `in a draft that becomes the committee's, a submitted memo is its submission and the others come off`() {
        val mine = memo("Branch plan")
        val unfinished = memo("Half a plan", draft = true)
        val closed = "Somebody else's"
        val theirs = memo("Somebody else's", by = author)
        share(theirs)
        val meeting = open(people = listOf(invited), items = listOf("Prices"), send = false)
        listOf(mine, unfinished, theirs).forEach { take(it, meeting) }
        paper(meeting, items(meeting).getValue("Branch plan"), "My own figures")

        val changes = terms(meeting)
        assertThat(behind(changes["Prices"])).isNull()
        assertThat(behind(changes["Branch plan"])).isNull()
        assertThat(behind(changes["Half a plan"])).isEqualTo("MEMO_NOT_SUBMITTED")
        assertThat(behind(changes["Somebody else's"])).isEqualTo("MEMO_NOT_SHARED")
        val request = ask(meeting)
        // Asking sends nothing yet.
        assertThat(submissions(mine, organiser)).isEmpty()
        val card = read("/api/v1/me/committee-requests", secretary.session).ok().list().single()
        assertThat(card["items"].asInt() to card["papers"].asInt()).isEqualTo(2 to 3)
        assertThat(card.toString()).doesNotContain("Half a plan", "Somebody else's", "Branch plan")
        accept(request)

        val after = onAgenda(meeting)
        assertThat(after).containsKeys("Prices", "Branch plan").doesNotContainKeys("Half a plan", "Somebody else's")
        val item = after.getValue("Branch plan")
        assertThat(item["kind"].asString()).isEqualTo("SUBMISSION")
        assertThat(item["papers"].list().map { it["title"].asString() }).hasSize(3).contains("My own figures")
        val sent = submissions(mine, organiser).single()
        assertThat(sent["purpose"].asString()).isEqualTo("DISCUSSION")
        assertThat(submissions(theirs, author)).isEmpty()
        assertThat(submissions(unfinished, organiser)).isEmpty()
        assertThat(get(unfinished, secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(get(theirs, secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
        Audit.assertAudited(tenant.id, "meeting.made_formal", meeting.toString(), secretary.id.toString())
        // What stayed behind is named nowhere in the record, which more people read than the memo.
        assertThat(
            Audit.entries(tenant.id).filter { it.objectType == "meeting" && (closed in it.canonical || "Half a plan" in it.canonical) },
        ).isEmpty()
        // The memo changes on: the committee's agenda follows it as a submission, not as before.
        post("/api/v1/memos/$mine/withdraw", organiser.session, """{"reason":"Not now","remark":"Not now"}""").ok()
        assertThat(kindsOf(organiser)).doesNotContain("MEETING_MEMO_WITHDRAWN")
    }

    @Test
    fun `carried on, the chosen memos go as submissions, one the committee has waiting as that one`() {
        val mine = memo("Branch plan")
        val waiting = memo("Already with them", by = author)
        share(waiting)
        val withdrawn = memo("Taken back")
        val meeting = open(people = listOf(invited), items = listOf("Prices"))
        listOf(mine, waiting, withdrawn).forEach { take(it, meeting) }
        post("/api/v1/memos/$withdrawn/withdraw", organiser.session, """{"reason":"Not now","remark":"Not now"}""").ok()
        val send = """{"forumId":"$committee"}"""
        val path = "/api/v1/memos/$waiting/forum-submissions"
        call(HttpMethod.POST, path, author, send, key = UUID.randomUUID().toString()).ok()

        val changes = terms(meeting)
        assertThat(behind(changes["Taken back"])).isEqualTo("MEMO_WITHDRAWN")
        assertThat(behind(changes["Already with them"])).isNull()
        val chosen = changes.filterKeys { it != "Prices" }.values.map { UUID.fromString(it["id"].asString()) }
        val made = accept(ask(meeting, chosen), times)
        val after = onAgenda(made)
        assertThat(after).containsKeys("Branch plan", "Already with them").doesNotContainKeys("Prices", "Taken back")
        assertThat(
            after.values.filter { it["title"].asString() in setOf("Branch plan", "Already with them") }.map { it["kind"].asString() },
        ).containsOnly("SUBMISSION")
        assertThat(submissions(waiting, author)).hasSize(1)
        // The first meeting keeps its memos; asked again, they are on that agenda already.
        assertThat(items(meeting)).containsKeys("Branch plan", "Already with them")
        assertThat(behind(terms(meeting)["Branch plan"])).isEqualTo("MEMO_ALREADY_THERE")
    }

    @Test
    fun `an item for named people stays for them when its memo goes to the committee`() {
        val mine = memo("Branch plan")
        val meeting = open(people = listOf(invited), items = emptyList(), send = false)
        take(mine, meeting)
        val item = items(meeting).getValue("Branch plan")
        val named = mapOf("title" to "Branch plan", "restrictedTo" to listOf(invited.id))
        changeAgenda(meeting, "items/$item", named, HttpMethod.PATCH).ok()
        accept(ask(meeting))
        val after = onAgenda(meeting).getValue("Branch plan")
        assertThat(after["kind"].asString()).isEqualTo("SUBMISSION")
        assertThat(after["restrictedTo"].toString()).contains(invited.id.toString())
        assertThat(after["restrictedTo"].size()).isEqualTo(1)
    }

    @Test
    fun `someone the meeting was handed to learns nothing of a memo closed to them, and cannot take it along`() {
        val secret = memo("CANARY-SUBJECT")
        val meeting = open(people = listOf(invited), items = listOf("Prices"), send = false)
        take(secret, meeting)
        act(meeting, "send").ok()
        // The organiser may share the memo, so everyone invited was let in; someone below its level never is.
        val id = items(meeting).getValue("CANARY-SUBJECT")
        val unread = memo("CANARY-OTHER", by = author)
        share(unread)
        take(unread, meeting)
        handOver(meeting, invited).ok()
        val body = read("/api/v1/meetings/$meeting/committee-terms?forumId=$committee", invited.session)
        assertThat(body).hasStatusOk()
        assertThat(body.response.contentAsString).doesNotContain("CANARY-OTHER", unread)
        assertThat(behind(terms(meeting, invited)[""])).isEqualTo("MEMO_NOT_SHARED")
        // They read the first one, and may not share it either.
        assertThat(behind(terms(meeting, invited)["CANARY-SUBJECT"])).isEqualTo("MEMO_NOT_SHARED")
        val made = accept(ask(meeting, listOf(id), invited), times)
        assertThat(onAgenda(made)).doesNotContainKeys("CANARY-SUBJECT", "CANARY-OTHER")
        assertThat(get(secret, secretary.session)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `the organiser's limits on a memo stay when the draft becomes the committee's`() = limitsStay(send = false)

    @Test
    fun `the organiser's limits on a memo stay when the meeting is carried on`() = limitsStay(send = true)

    /** An annex taken off, the document for one person only and at a higher level, and the item itself at a higher level. */
    private fun limitsStay(send: Boolean) {
        val mine = memo("Branch plan")
        upload(organiser.session, Samples.pdf(pages = 2), "/api/v1/files?purpose=memo.attachment&owner=$mine", "extra.pdf")
        val meeting = open(people = listOf(invited, second), items = listOf("Prices"), send = send)
        take(mine, meeting)
        val item = items(meeting).getValue("Branch plan")
        val before = memoPapers(meeting, organiser)
        val annex = before.single { it["title"].asString().startsWith("plan") }
        val document = before.first { it["id"] != annex["id"] }
        changeAgenda(meeting, "papers/${annex["id"].asString()}/remove", emptyMap()).ok()
        val limit =
            mapOf(
                "title" to document["title"].asString(),
                "restrictedTo" to listOf(invited.id),
                "classificationId" to levels()[1].id,
            )
        changeAgenda(meeting, "papers/${document["id"].asString()}", limit, HttpMethod.PATCH).ok()
        val raised = mapOf("title" to "Branch plan", "classificationId" to levels()[1].id)
        changeAgenda(meeting, "items/$item", raised, HttpMethod.PATCH).ok()

        val made = if (send) accept(ask(meeting, listOf(item)), times) else accept(ask(meeting))
        val after = onAgenda(made).getValue("Branch plan")
        assertThat(after["kind"].asString()).isEqualTo("SUBMISSION")
        assertThat(after["classificationId"].asString()).isEqualTo(levels()[1].id.toString())
        val papers = after["papers"].list()
        assertThat(papers.map { it["title"].asString() }).doesNotContain(annex["title"].asString()).isNotEmpty()
        assertThat(papers.map { it["classificationId"].asString() }).containsOnly(levels()[1].id.toString())
        val kept = papers.single { !it.absent("restrictedTo") }
        assertThat(kept["title"].asString()).isEqualTo(document["title"].asString())
        assertThat(kept["restrictedTo"].list().map { it.toString() }.single()).contains(invited.id.toString())
    }

    private fun memoPapers(
        meeting: UUID,
        by: Person,
    ): List<JsonNode> =
        draft(meeting, by)["sections"]
            .list()
            .flatMap { it["items"].list() }
            .single { it["title"].asString() == "Branch plan" }["papers"]
            .list()

    @Test
    fun `an item under a memo that stays, stays too when carried on, and takes its place in the draft`() {
        val theirs = memo("Somebody else's", by = author)
        share(theirs)
        listOf(true, false).forEach { send ->
            val meeting = open(people = listOf(invited), items = listOf("Prices"), send = send)
            take(theirs, meeting)
            val parent = items(meeting).getValue("Somebody else's")
            changeAgenda(meeting, "items", mapOf("kind" to "ITEM", "parentId" to parent, "title" to "What it costs")).ok()
            val made = if (send) accept(ask(meeting, listOf(parent)), times) else accept(ask(meeting))
            assertThat("What it costs" in draft(made, secretary).toString()).isEqualTo(!send)
        }
    }
}
