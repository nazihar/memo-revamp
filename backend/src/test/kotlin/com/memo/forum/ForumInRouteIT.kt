package com.memo.forum

import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.memo.internal.AllowedApprovers
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.RoutePolicy
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.Instant
import java.util.UUID

/**
 * A committee in a memo's approvals (ADR-0086): an entry of the route its author draws up, or asked by the approver whose
 * turn it is, who decides afterwards. The memo waits, its page says who asked, and no approval given is asked for again.
 */
class ForumInRouteIT : MemoIntegrationTest() {
    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    @Autowired lateinit var decisions: ForumDecisions

    @Autowired lateinit var types: MemoTypes

    private lateinit var alice: Person
    private lateinit var bob: Person
    private lateinit var carol: Person
    private lateinit var secretary: Person
    private lateinit var forumType: UUID
    private lateinit var credit: UUID

    @BeforeEach
    fun aCommittee() {
        alice = person()
        bob = person()
        carol = person()
        secretary = person()
        forumType =
            asUser(admin) { forumTypes.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }.type.id
        credit = forum("credit", "Management Credit Committee")
        asUser(admin) { members.add(credit, MemberInput(userId = secretary.id, role = ForumRole.SECRETARY)) }
    }

    private fun forum(
        key: String,
        name: String,
        level: UUID? = null,
    ): UUID = asUser(admin) { forums.create(ForumInput(key, key.uppercase(), name, key, forumType, classificationId = level)) }.id

    private fun person(who: Person) = """{"userId":"${who.id}"}"""

    private fun committee(key: String = "credit") = """{"forumKey":"$key"}"""

    private fun entries(
        memo: String,
        vararg entries: String,
    ): MvcTestResult =
        put(
            "/api/v1/memos/$memo/route",
            alice.session,
            """{"entries":[${entries.joinToString(",")}]}""",
            get(memo, alice.session).json()["version"].asLong(),
        )

    private fun submitted(vararg route: String): String {
        val memo = aDraft(alice)
        uploadDocument(memo, alice.session)
        assertThat(entries(memo, *route)).hasStatusOk()
        assertThat(post("/api/v1/memos/$memo/submit", alice.session)).hasStatusOk()
        return memo
    }

    private fun view(
        memo: String,
        by: Person = alice,
    ): JsonNode = get(memo, by.session).json()

    private fun approve(
        memo: String,
        by: Person,
    ): MvcTestResult = post("/api/v1/tasks/${view(memo, by)["myTask"]["id"].asString()}/approve", by.session)

    private fun ask(
        memo: String,
        by: Person,
        question: String? = "May we sign the lease?",
        to: UUID = credit,
    ): MvcTestResult {
        val text = question?.let { ""","message":"$it"""" }.orEmpty()
        return post("/api/v1/memos/$memo/forum-submissions", by.session, """{"forumId":"$to","purpose":"DECISION"$text}""")
    }

    /** Since when the initiator's sent box says [memo] waits where it is. */
    private fun waitingSince(memo: String): Instant =
        Instant.parse(
            read("/api/v1/memos?box=sent&status=IN_REVIEW", alice.session)
                .json()["items"]
                .first { it["id"].asString() == memo }["waitingSince"]
                .asString(),
        )

    private fun waiting(memo: String): JsonNode =
        read("/api/v1/memos/$memo/forum-submissions", secretary.session).json().first { it["status"].asString() == "QUEUED" }

    private fun decide(
        memo: String,
        outcome: OutcomeKind = OutcomeKind.APPROVED,
    ) = asUser(secretary.account) { decisions.decide(UUID.fromString(waiting(memo)["id"].asString()), outcome, "Agreed") }

    /** The memo's progress as "title state", with who asked. */
    private fun lines(
        memo: String,
        by: Person = alice,
    ): List<String> =
        view(memo, by)["progress"].toList().map { line ->
            val asked = line["askedBy"]?.takeUnless { it.isNull }?.let { " asked" }.orEmpty()
            val title =
                line["forum"]?.takeUnless { it.isNull }?.get("name")?.asString()
                    ?: line["who"]
                        .single()["id"]
                        .asString()
                        .let { id ->
                            listOf(alice to "alice", bob to "bob", carol to "carol").first { it.first.id.toString() == id }.second
                        }
            "$title ${line["state"].asString()}$asked"
        }

    private fun actions(
        memo: String,
        by: Person,
    ): List<String> = view(memo, by)["allowedActions"].toList().map { it.asString() }

    private val committeeName = "Management Credit Committee"

    @Test
    fun `a committee between two approvers is waited for, and its decision lets the memo go on`() {
        val draft = aDraft(alice)
        assertThat(entries(draft, person(bob), committee(), person(carol))).hasStatusOk()
        assertThat(view(draft)["route"][1]["forum"]["name"].asString()).isEqualTo(committeeName)
        assertThat(lines(draft)).containsExactly("bob PLANNED", "$committeeName PLANNED", "carol PLANNED")

        val memo = submitted(person(bob), committee(), person(carol))
        assertThat(lines(memo)).containsExactly("bob CURRENT", "$committeeName UPCOMING", "carol UPCOMING")
        val withBob = waitingSince(memo)
        assertThat(approve(memo, bob)).hasStatusOk()
        assertThat(lines(memo)).containsExactly("bob DONE", "$committeeName CURRENT", "carol UPCOMING")
        // Since when it is with the committee, not since it was with Bob (feature updates, item 37).
        assertThat(waitingSince(memo)).isAfter(withBob)
        assertThat(view(memo)["withForum"].asString()).isEqualTo(committeeName)
        val row = waiting(memo)
        assertThat(row["waits"].asBoolean()).isTrue()
        assertThat(row["purpose"].asString()).isEqualTo("DECISION")
        assertThat(row.path("askedBy").isMissingNode || row["askedBy"].isNull).isTrue()

        decide(memo)
        assertThat(lines(memo)).containsExactly("bob DONE", "$committeeName DONE", "carol CURRENT")
        assertThat(approve(memo, carol)).hasStatusOk()
        assertThat(view(memo)["status"].asString()).isEqualTo("APPROVED")
    }

    @Test
    fun `the approver whose turn it is asks, the memo waits and says who asked, and it comes back to them`() {
        val memo = submitted(person(bob), person(carol))
        assertThat(approve(memo, bob)).hasStatusOk()
        assertThat(actions(memo, carol)).contains("ASK_COMMITTEE")
        assertThat(actions(memo, bob)).doesNotContain("ASK_COMMITTEE")
        assertThat(actions(memo, alice)).doesNotContain("ASK_COMMITTEE")

        val asked = ask(memo, carol)
        assertThat(asked).hasStatus(HttpStatus.CREATED)
        val row = asked.json()
        assertThat(row["askedBy"]["id"].asString()).isEqualTo(carol.id.toString())
        assertThat(row["message"].asString()).isEqualTo("May we sign the lease?")
        assertThat(row["waits"].asBoolean()).isTrue()
        assertThat(row["submittedBy"]["id"].asString()).isEqualTo(alice.id.toString())
        val audited = Audit.entries(tenant.id).last { it.action == "workflow.task.forum_asked" }
        assertThat(audited.canonical).doesNotContain("lease")
        assertThat(lines(memo)).containsExactly("bob DONE", "$committeeName CURRENT asked", "carol UPCOMING")
        assertThat(view(memo, carol)["myTask"]?.takeUnless { it.isNull }).isNull()
        val notes = read("/api/v1/memos/$memo/notes", alice.session).json()
        assertThat(notes.toString()).contains("May we sign the lease?")

        decide(memo)
        assertThat(lines(memo)).containsExactly("bob DONE", "$committeeName DONE asked", "carol CURRENT")
        assertThat(approve(memo, carol)).hasStatusOk()
        assertThat(view(memo)["status"].asString()).isEqualTo("APPROVED")
    }

    @Test
    fun `asked by one of a group, the approvals the others gave stay`() {
        val group = """{"group":{"mode":"ALL","members":[${person(bob)},${person(carol)}]}}"""
        val memo = submitted(group)
        assertThat(approve(memo, bob)).hasStatusOk()
        assertThat(ask(memo, carol)).hasStatus(HttpStatus.CREATED)
        decide(memo, OutcomeKind.NOTED)
        assertThat(view(memo, bob)["myTask"]?.takeUnless { it.isNull }).isNull()
        assertThat(approve(memo, carol)).hasStatusOk()
        assertThat(view(memo)["status"].asString()).isEqualTo("APPROVED")
    }

    @Test
    fun `rejected or returned by the committee, the memo is rejected or returned`() {
        val rejected = submitted(person(bob), person(carol))
        ask(rejected, bob)
        decide(rejected, OutcomeKind.REJECTED)
        assertThat(view(rejected)["status"].asString()).isEqualTo("REJECTED")
        assertThat(lines(rejected)).containsExactly("$committeeName REJECTED asked", "bob NOT_REACHED", "carol NOT_REACHED")
        val returned = submitted(committee())
        decide(returned, OutcomeKind.RETURNED)
        assertThat(view(returned)["status"].asString()).isEqualTo("RETURNED")
    }

    @Test
    fun `withdrawn or pulled back while a committee has it, it leaves the committee's queue`() {
        val withdrawn = submitted(person(bob))
        ask(withdrawn, bob)
        assertThat(post("/api/v1/memos/$withdrawn/withdraw", alice.session, """{"remark":"Not now"}""")).hasStatusOk()
        val recalled = submitted(committee(), person(bob))
        assertThat(actions(recalled, alice)).contains("RECALL")
        assertThat(post("/api/v1/memos/$recalled/recall", alice.session, """{"remark":"One more thing"}""")).hasStatusOk()
        assertThat(read("/api/v1/forums/$credit/submissions", secretary.session).json()).isEmpty()
        listOf(withdrawn, recalled).forEach { memo ->
            val rows = read("/api/v1/memos/$memo/forum-submissions", alice.session).json()
            assertThat(rows.single()["status"].asString()).isEqualTo("WITHDRAWN")
        }
    }

    @Test
    fun `asking takes a question and the turn, and nobody else may`() {
        val memo = submitted(person(bob), person(carol))
        assertThat(ask(memo, bob, question = " ").errors()).containsExactly("message:required")
        val secret = forum("secret", "Secret Committee", levels().last().id)
        assertThat(ask(memo, bob, to = secret).errors()).containsExactly("forumId:unknown")
        // The author may send it for discussion only; carol's turn comes later, so she does not read it yet.
        assertThat(ask(memo, alice).json()["reason"].asString()).isEqualTo("NOT_YOUR_TURN")
        assertThat(ask(memo, person())).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(ask(memo, bob)).hasStatus(HttpStatus.CREATED)
        assertThat(ask(memo, bob).json()["reason"].asString()).isEqualTo("NOT_YOUR_TURN")
    }

    @Test
    fun `a route takes active committees within the author's level, each once, unless its type names the approvers`() {
        val memo = aDraft(alice)
        forum("secret", "Secret Committee", levels().last().id)
        assertThat(entries(memo, committee("secret")).errors()).containsExactly("route[0]:committee-unknown")
        assertThat(entries(memo, committee("nowhere")).errors()).containsExactly("route[0]:committee-unknown")
        assertThat(entries(memo, committee(), committee()).errors()).containsExactly("route[1]:duplicate")
        val mixed = """{"group":{"mode":"ANY","members":[${person(bob)},${committee()}]}}"""
        assertThat(entries(memo, mixed).errors()).containsExactly("route[0]:invalid")

        val strict =
            asUser(admin) {
                types.create(
                    MemoTypeFields(
                        "Lease",
                        null,
                        false,
                        true,
                        "sequential-approval",
                        RoutePolicy.INITIATOR_DEFINED,
                        allowedApprovers = AllowedApprovers(people = listOf(bob.id)),
                    ),
                )
            }.id
        val lease =
            create(
                alice.session,
                """{"subject":"Lease","typeId":"$strict","classificationId":"${levels()[0].id}"}""",
            ).json()["id"].asString()
        assertThat(entries(lease, person(bob), committee()).errors()).containsExactly("route[1]:not-allowed")
        assertThat(entries(lease, person(bob))).hasStatusOk()
        uploadDocument(lease, alice.session)
        assertThat(post("/api/v1/memos/$lease/submit", alice.session)).hasStatusOk()
        assertThat(actions(lease, bob)).doesNotContain("ASK_COMMITTEE")
        assertThat(ask(lease, bob).json()["reason"].asString()).isEqualTo("ACTION_NOT_ALLOWED")
        // Dissolved after the draft was written: submitting says so.
        assertThat(entries(memo, person(bob), committee())).hasStatusOk()
        uploadDocument(memo, alice.session)
        asUser(admin) { forums.dissolve(credit, forums.get(credit).version, null, "Merged") }
        assertThat(post("/api/v1/memos/$memo/submit", alice.session).errors()).containsExactly("route[1]:committee-unknown")
    }
}
