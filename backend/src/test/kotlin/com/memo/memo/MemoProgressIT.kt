package com.memo.memo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.forum.ForumRole
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumSubmissions
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.memo.internal.MemoProgress
import com.memo.memo.internal.MemoStore
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.MemoViews
import com.memo.memo.internal.RoutePolicy
import com.memo.org.OrgSeeding
import com.memo.testsupport.Latency
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.workflow.ForumOutcome
import com.memo.workflow.WorkflowQueries
import com.memo.workflow.WorkflowSeeding
import com.memo.workflow.Workflows
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import tools.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/**
 * The memo's route progress (X4; design E05 §6, §13; test plan T3): each step's state, outcome, holder and times from the
 * workflow, in every state of the Approvers card: in review (recommendations, a group, the current step with its due time,
 * steps to come, a vacant position, acting for), returned, rejected, withdrawn, cancelled, approved and closed (a group of
 * all), draft and discarded (planned; a FIXED type's draft from its workflow), and committee steps that wait and that do
 * not. And the memo read stays within its budget with progress on a memo of 5 rounds and 40 steps.
 */
class MemoProgressIT : MemoIntegrationTest() {
    @Autowired lateinit var seeding: WorkflowSeeding

    @Autowired lateinit var org: OrgSeeding

    @Autowired lateinit var types: MemoTypes

    @Autowired lateinit var workflows: Workflows

    @Autowired lateinit var queries: WorkflowQueries

    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    @Autowired lateinit var submissions: ForumSubmissions

    @Autowired lateinit var store: MemoStore

    @Autowired lateinit var views: MemoViews

    @Autowired lateinit var progress: MemoProgress

    private lateinit var alice: Person
    private lateinit var bob: Person
    private lateinit var carol: Person
    private lateinit var dave: Person
    private lateinit var erin: Person
    private lateinit var frank: Person
    private val md = UUID.randomUUID()
    private val management = UUID.randomUUID()

    @BeforeEach
    fun people() {
        alice = person()
        bob = person()
        carol = person()
        dave = person()
        erin = person()
        frank = person()
        val start = LocalDate.of(2026, 1, 1)
        val entity = UUID.randomUUID()
        asUser(admin) {
            org.legalEntity(entity, "Bank", start)
            org.unit(management, entity, null, "MD", "Management", start)
            // Nobody holds the managing director's position.
            org.position(md, management, "Managing Director", head = true, start)
        }
    }

    @Test
    fun `in review at step 3 of 5 after two recommendations, with a group, a due time, steps to come and a vacant position`() {
        val id = aCredit()
        decide(id, bob)
        decide(id, carol)

        val steps = progress(id)
        assertThat(steps.map { it["state"].asString() }).containsExactly("DONE", "DONE", "CURRENT", "UPCOMING", "UPCOMING")
        assertThat(steps.map { it["ordinal"].asInt() }).containsExactly(1, 2, 3, 4, 5)
        assertThat(steps.map { it["of"].asInt() }).containsOnly(5)
        assertThat(steps.map { it["round"].asInt() }).containsOnly(1)
        assertThat(steps.map { it["title"].asString() })
            .containsExactly("Credit desk", "Risk panel", "Head of Credit", frank.account.displayName, "Managing Director")

        assertThat(steps[0]["outcome"].asString()).isEqualTo("RECOMMENDED")
        assertThat(steps[0]["actedBy"]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(steps[0].absent("actedAt")).isFalse()
        // The panel is a queue of two: any one of them; Carol recommended for it.
        assertThat(steps[1]["mode"].asString()).isEqualTo("ANY")
        assertThat(steps[1]["outcome"].asString()).isEqualTo("RECOMMENDED")
        assertThat(steps[1]["actedBy"]["id"].asString()).isEqualTo(carol.id.toString())
        assertThat(ids(steps[1]["who"])).containsExactlyInAnyOrder(carol.id, dave.id)

        assertThat(ids(steps[2]["who"])).containsExactly(erin.id)
        assertThat(steps[2].absent("since")).isFalse()
        assertThat(steps[2].absent("dueAt")).isFalse()
        assertThat(steps[2].absent("actedBy")).isTrue()
        assertThat(steps[2].absent("outcome")).isTrue()

        assertThat(ids(steps[3]["who"])).containsExactly(frank.id)
        assertThat(steps[3].absent("since")).isTrue()
        // A vacant position: nobody to name ("Position holder").
        assertThat(steps[4]["who"].size()).isZero()

        // Every reader of the memo sees the same route.
        assertThat(progress(id, erin).map { it["state"].asString() }).isEqualTo(steps.map { it["state"].asString() })
    }

    @Test
    fun `a delegate acts for the holder, and a vacant position reached waits with nobody`() {
        val id = aCredit()
        decide(id, bob)
        decide(id, carol)
        val task = get(id, erin.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/delegate", erin.session, """{"to":"${dave.id}","remark":"Please decide"}""")).hasStatusOk()

        val delegated = progress(id)[2]
        assertThat(delegated["state"].asString()).isEqualTo("CURRENT")
        assertThat(ids(delegated["who"])).containsExactly(dave.id)
        assertThat(delegated["actingFor"]["id"].asString()).isEqualTo(erin.id.toString())

        decide(id, dave)
        val decided = progress(id)[2]
        assertThat(decided["state"].asString()).isEqualTo("DONE")
        assertThat(decided["outcome"].asString()).isEqualTo("APPROVED")
        assertThat(decided["actedBy"]["id"].asString()).isEqualTo(dave.id.toString())
        assertThat(decided["actingFor"]["id"].asString()).isEqualTo(erin.id.toString())

        decide(id, frank)
        val vacant = progress(id)
        assertThat(vacant.map { it["state"].asString() }).containsExactly("DONE", "DONE", "DONE", "DONE", "CURRENT")
        assertThat(vacant[4]["who"].size()).isZero()
    }

    @Test
    fun `a returned, a rejected, a withdrawn and a cancelled memo show where the round stopped`() {
        val returned = aCredit()
        decide(returned, bob, "return", """{"remark":"Attach the valuation"}""")
        val back = progress(returned)
        assertThat(back.map { it["state"].asString() })
            .containsExactly("RETURNED", "NOT_REACHED", "NOT_REACHED", "NOT_REACHED", "NOT_REACHED")
        assertThat(back[0]["outcome"].asString()).isEqualTo("RETURNED")
        assertThat(back[0]["actedBy"]["id"].asString()).isEqualTo(bob.id.toString())
        assertThat(back.drop(1).map { it.absent("actedAt") }).containsOnly(true)

        val rejected = aCredit()
        decide(rejected, bob)
        decide(rejected, dave)
        decide(rejected, erin, "reject", """{"remark":"Outside our appetite"}""")
        val no = progress(rejected)
        assertThat(no.map { it["state"].asString() }).containsExactly("DONE", "DONE", "REJECTED", "NOT_REACHED", "NOT_REACHED")
        assertThat(no[2]["outcome"].asString()).isEqualTo("REJECTED")

        val withdrawn = aCredit()
        assertThat(post("/api/v1/memos/$withdrawn/withdraw", alice.session, """{"remark":"No longer needed"}""")).hasStatusOk()
        val gone = progress(withdrawn)
        assertThat(gone.map { it["state"].asString() })
            .containsExactly("STOPPED", "NOT_REACHED", "NOT_REACHED", "NOT_REACHED", "NOT_REACHED")
        assertThat(gone[0]["actedBy"]["id"].asString()).isEqualTo(alice.id.toString())
        assertThat(ids(gone[0]["who"])).containsExactly(bob.id)

        val cancelled = aCredit()
        decide(cancelled, bob)
        val instance = checkNotNull(asUser(admin) { queries.viewOf("memo", UUID.fromString(cancelled)) }).instanceId
        asUser(admin) { workflows.cancel(instance, "Opened in error") }
        assertThat(get(cancelled, alice.session).json()["status"].asString()).isEqualTo("CANCELLED")
        val stopped = progress(cancelled)
        assertThat(stopped.map { it["state"].asString() })
            .containsExactly("DONE", "STOPPED", "NOT_REACHED", "NOT_REACHED", "NOT_REACHED")
        assertThat(stopped[1]["actedBy"]["id"].asString()).isEqualTo(admin.id.value.toString())
    }

    @Test
    fun `a draft and a discarded memo show the planned route, and an approved or closed one every step done with a group of all`() {
        val id = aDraft(alice)
        uploadDocument(id, alice.session)
        val entries =
            """{"entries":[{"group":{"mode":"ALL","members":[{"userId":"${bob.id}"},{"userId":"${carol.id}"}]}},
               {"userId":"${dave.id}"}]}"""
        assertThat(put("/api/v1/memos/$id/route", alice.session, entries, get(id, alice.session).json()["version"].asLong())).hasStatusOk()
        val planned = progress(id)
        assertThat(planned.map { it["state"].asString() }).containsExactly("PLANNED", "PLANNED")
        assertThat(planned[0]["mode"].asString()).isEqualTo("ALL")
        assertThat(planned[0]["title"].asString()).isEqualTo("${bob.account.displayName}, ${carol.account.displayName}")
        assertThat(ids(planned[0]["who"])).containsExactly(bob.id, carol.id)
        assertThat(planned[1]["title"].asString()).isEqualTo(dave.account.displayName)

        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        decide(id, bob)
        val half = progress(id)
        assertThat(half.map { it["state"].asString() }).containsExactly("CURRENT", "UPCOMING")
        assertThat(half[0]["mode"].asString()).isEqualTo("ALL")
        decide(id, carol)
        decide(id, dave)
        val approved = progress(id)
        assertThat(get(id, alice.session).json()["status"].asString()).isEqualTo("APPROVED")
        assertThat(approved.map { it["state"].asString() }).containsExactly("DONE", "DONE")
        assertThat(approved.map { it["outcome"].asString() }).containsOnly("APPROVED")
        assertThat(ids(approved[0]["who"])).containsExactlyInAnyOrder(bob.id, carol.id)
        assertThat(post("/api/v1/memos/$id/close", alice.session, """{"remark":"Done with"}""")).hasStatusOk()
        assertThat(progress(id).map { it["state"].asString() }).containsExactly("DONE", "DONE")

        val discarded = aDraft(alice)
        route(discarded, alice, bob)
        assertThat(post("/api/v1/memos/$discarded/discard", alice.session)).hasStatusOk()
        val never = progress(discarded)
        assertThat(never.map { it["state"].asString() }).containsExactly("PLANNED")
        assertThat(ids(never[0]["who"])).containsExactly(bob.id)
    }

    @Test
    fun `a draft of a FIXED type shows the steps its workflow would take, and the same lines once submitted`() {
        val type =
            asUser(admin) { forumTypes.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }
        val credit =
            asUser(admin) {
                forums.create(ForumInput("credit-committee", "MCC", "Management Credit Committee", "Credit", type.type.id))
            }.id
        val headOfCredit = UUID.randomUUID()
        asUser(admin) {
            org.position(headOfCredit, management, "Head of Credit", head = false, LocalDate.of(2026, 1, 1))
            org.assignment(headOfCredit, erin.id, LocalDate.of(2026, 1, 1))
            seeding.queue("draft-panel", "Risk panel", listOf(carol.id, dave.id))
        }
        val body =
            """{"schemaVersion":2,"attributes":[{"name":"classificationRank","type":"int"}],"start":"desk","steps":[
              {"id":"desk","type":"review","name":"Credit desk","assignee":{"kind":"person","userId":"${bob.id}"},"next":"panel"},
              {"id":"panel","type":"review","name":"Risk panel","assignee":{"kind":"queue","queue":"draft-panel"},"next":"size"},
              {"id":"size","type":"branch","name":"By classification",
               "branches":[{"when":"item.classificationRank >= 9","next":"head"}],"otherwise":"committee"},
              {"id":"committee","type":"escalate-to-forum","name":"Credit committee","forum":"credit-committee","wait":true,
               "next":"head"},
              {"id":"head","type":"approve","name":"Head of Credit","assignee":{"kind":"position","positionId":"$headOfCredit"},"next":"tell"},
              {"id":"tell","type":"notify","name":"Tell the author","recipients":[{"kind":"initiator"}],"message":"creditDecided",
               "next":"end"}]}"""
        val id = aMemo(publish("draft-progress", body, RoutePolicy.FIXED))

        // The branch and the notification are no lines; the committee is, waiting; the position names today's holder.
        val planned = progress(id)
        assertThat(planned.map { it["state"].asString() }).containsOnly("PLANNED")
        val titles = planned.map { it["title"].asString() }
        assertThat(titles).containsExactly("Credit desk", "Risk panel", "Credit committee", "Head of Credit")
        assertThat(planned.map { it["ordinal"].asInt() }).containsExactly(1, 2, 3, 4)
        assertThat(ids(planned[0]["who"])).containsExactly(bob.id)
        assertThat(ids(planned[1]["who"])).containsExactlyInAnyOrder(carol.id, dave.id)
        assertThat(planned[1]["mode"].asString()).isEqualTo("ANY")
        assertThat(planned[2]["who"].size()).isZero()
        assertThat(planned[2]["forum"]["id"].asString()).isEqualTo(credit.toString())
        assertThat(planned[2]["forum"]["waits"].asBoolean()).isTrue()
        assertThat(ids(planned[3]["who"])).containsExactly(erin.id)
        assertThat(planned[3]["who"][0]["name"].asString()).isEqualTo(erin.account.displayName)
        assertThat(planned.map { it.absent("since") }).containsOnly(true)

        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        val submitted = progress(id)
        assertThat(submitted.map { it["title"].asString() }).isEqualTo(titles)
        assertThat(submitted.map { it["state"].asString() }).containsExactly("CURRENT", "UPCOMING", "UPCOMING", "UPCOMING")
    }

    @Test
    fun `a draft of a FIXED type whose workflow would stop at a vacant position shows the steps up to it, naming nobody there`() {
        val vacant = UUID.randomUUID()
        asUser(admin) { org.position(vacant, management, "Chief Risk Officer", head = false, LocalDate.of(2026, 1, 1)) }
        val body =
            """{"schemaVersion":2,"start":"desk","steps":[
              {"id":"desk","type":"review","name":"Credit desk","assignee":{"kind":"person","userId":"${bob.id}"},"next":"cro"},
              {"id":"cro","type":"approve","name":"Chief Risk Officer","assignee":{"kind":"position","positionId":"$vacant"},
               "next":"end"}]}"""
        val id = aMemo(publish("draft-vacant", body, RoutePolicy.FIXED))

        val planned = progress(id)
        assertThat(planned.map { it["title"].asString() }).containsExactly("Credit desk", "Chief Risk Officer")
        assertThat(ids(planned[0]["who"])).containsExactly(bob.id)
        assertThat(planned[1]["who"].size()).isZero()
    }

    @Test
    fun `a committee step names its committee and whether the memo waits, before, while and after it is reached`() {
        val secretary = person()
        val type =
            asUser(admin) { forumTypes.create("MC", "Management committee", ForumTypePreset.MANAGEMENT_COMMITTEE, publish = true) }
        val credit =
            asUser(admin) {
                forums.create(ForumInput("credit-committee", "MCC", "Management Credit Committee", "Credit", type.type.id))
            }.id
        val board = asUser(admin) { forums.create(ForumInput("board", "BOD", "Board of Directors", "Board", type.type.id)) }.id
        asUser(admin) { members.add(credit, MemberInput(userId = secretary.id, role = ForumRole.SECRETARY)) }
        val body =
            """{"schemaVersion":2,"start":"desk","steps":[
              {"id":"desk","type":"review","name":"Credit desk","assignee":{"kind":"person","userId":"${bob.id}"},"next":"inform"},
              {"id":"inform","type":"escalate-to-forum","name":"Board for information","forum":"board","next":"committee"},
              {"id":"committee","type":"escalate-to-forum","name":"Credit committee","forum":"credit-committee","wait":true,
               "next":"head"},
              {"id":"head","type":"approve","name":"Head of Credit","assignee":{"kind":"person","userId":"${erin.id}"},"next":"end"}]}"""
        val id = aMemo(publish("committee-progress", body, RoutePolicy.FIXED))
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()

        val before = progress(id)
        assertThat(before.map { it["state"].asString() }).containsExactly("CURRENT", "UPCOMING", "UPCOMING", "UPCOMING")
        assertThat(before[1]["forum"]["waits"].asBoolean()).isFalse()
        assertThat(before[1]["forum"]["id"].asString()).isEqualTo(board.toString())
        assertThat(before[2]["forum"]["waits"].asBoolean()).isTrue()
        assertThat(before[2]["forum"]["id"].asString()).isEqualTo(credit.toString())
        assertThat(before[2]["forum"]["name"].asString()).isEqualTo("Management Credit Committee")
        assertThat(before[2]["title"].asString()).isEqualTo("Credit committee")
        assertThat(before[0].absent("forum")).isTrue()

        decide(id, bob)
        val waiting = progress(id)
        assertThat(waiting.map { it["state"].asString() }).containsExactly("DONE", "DONE", "CURRENT", "UPCOMING")
        assertThat(waiting[1].absent("actedAt")).describedAs("the board was told when it passed").isFalse()
        assertThat(waiting[2]["forum"]["waits"].asBoolean()).isTrue()
        assertThat(waiting[2].absent("since")).isFalse()
        assertThat(waiting[2]["who"].size()).isZero()

        val submission = asUser(secretary.account) { submissions.queue(credit, emptySet()) }.single { it.subjectId.toString() == id }
        asUser(secretary.account) { submissions.decide(submission.id, ForumOutcome.APPROVED, "Approved") }
        val decided = progress(id)
        assertThat(decided.map { it["state"].asString() }).containsExactly("DONE", "DONE", "DONE", "CURRENT")
        assertThat(decided[2]["outcome"].asString()).isEqualTo("APPROVED")
    }

    @Test
    fun `the memo read stays within its budget with progress on a memo of 5 rounds and 40 steps`() {
        val approvers = (1..8).map { person() }
        val id = aDraft(alice)
        uploadDocument(id, alice.session)
        route(id, alice, *approvers.toTypedArray())
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        repeat(4) {
            approvers.dropLast(1).forEach { decide(id, it) }
            decide(id, approvers.last(), "return", """{"remark":"Once more"}""")
            assertThat(post("/api/v1/memos/$id/resubmit", alice.session)).hasStatusOk()
        }
        approvers.dropLast(1).forEach { decide(id, it) }
        val steps = progress(id)
        assertThat(steps).hasSize(8)
        assertThat(steps.map { it["round"].asInt() }).containsOnly(5)
        assertThat(steps.last()["state"].asString()).isEqualTo("CURRENT")

        val memo = asReader { checkNotNull(store.find(UUID.fromString(id))) }
        val read = Latency.p95(WARM_UP, RUNS) { asReader { views.of(memo) } }
        val type = asReader { types.forMemo(memo) }
        val alone = Latency.p95(WARM_UP, RUNS) { asReader { progress.of(memo, type, emptyList(), emptyMap()) } }
        println("MemoProgressIT memo read p95: $read ms, of which progress p95: $alone ms")
        assertThat(alone).describedAs("progress adds at most 20 ms to the memo read (design E05 §14)").isLessThan(PROGRESS_BUDGET_MS)
    }

    /** A credit memo of Alice's, submitted: desk, panel (a queue of Carol and Dave), head (due in two days), route [Frank], MD. */
    private fun aCredit(): String {
        if (!asUser(admin) { seeding.exists(CREDIT) }) {
            asUser(admin) { seeding.queue("risk-panel", "Risk panel", listOf(carol.id, dave.id)) }
            val body =
                """{"schemaVersion":2,"start":"desk","steps":[
                  {"id":"desk","type":"review","name":"Credit desk","assignee":{"kind":"person","userId":"${bob.id}"},"next":"panel"},
                  {"id":"panel","type":"review","name":"Risk panel","assignee":{"kind":"queue","queue":"risk-panel"},"next":"head"},
                  {"id":"head","type":"approve","name":"Head of Credit","assignee":{"kind":"person","userId":"${erin.id}"},
                   "actions":["APPROVE","RETURN","REJECT","DELEGATE"],"sla":{"due":"P2D"},"next":"route"},
                  {"id":"route","type":"route","name":"Approvers","next":"md"},
                  {"id":"md","type":"approve","name":"Managing Director","assignee":{"kind":"position","positionId":"$md"},"next":"end"}]}"""
            creditType = publish(CREDIT, body, RoutePolicy.BOTH)
        }
        val id = aMemo(creditType)
        route(id, alice, frank)
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        return id
    }

    private lateinit var creditType: UUID

    /** [body] published as [key] (maker and checker) and a memo type that uses it; returns the type's id. */
    private fun publish(
        key: String,
        body: String,
        policy: RoutePolicy,
    ): UUID {
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        asUser(admin) { seeding.submit(key, key, body) }
        ActorContext.call(ActorScope(Actor.User(checker.id.value), null)) { TenantContext.call(tenant.id) { seeding.approve(key) } }
        return asUser(admin) { types.create(MemoTypeFields("Type $key", null, false, true, key, policy)) }.id
    }

    /** A draft of Alice's of [type], with its document. */
    private fun aMemo(type: UUID): String {
        val id =
            create(alice.session, """{"subject":"Facility","typeId":"$type","classificationId":"${levels()[0].id}"}""")
                .json()["id"]
                .asString()
        uploadDocument(id, alice.session)
        return id
    }

    /** [who] takes [action] on their task of the memo. */
    private fun decide(
        id: String,
        who: Person,
        action: String = "approve",
        body: String = "{}",
    ) {
        val task = get(id, who.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/$action", who.session, body)).hasStatusOk()
    }

    private fun progress(
        id: String,
        reader: Person = alice,
    ): List<JsonNode> = get(id, reader.session).json()["progress"].toList()

    private fun ids(who: JsonNode): List<UUID> = who.toList().map { UUID.fromString(it["id"].asString()) }

    private fun <T> asReader(block: () -> T): T =
        ActorContext.call(ActorScope(Actor.User(alice.id), null)) {
            TenantContext.call(tenant.id) { transactions.readInTenant(tenant.id, block) }
        }

    private companion object {
        const val CREDIT = "credit-progress"
        const val WARM_UP = 20
        const val RUNS = 100
        const val PROGRESS_BUDGET_MS = 20L
    }
}
