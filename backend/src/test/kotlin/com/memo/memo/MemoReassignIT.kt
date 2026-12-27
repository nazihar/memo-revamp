package com.memo.memo

import com.memo.identity.MfaSeeding
import com.memo.identity.UserLifecycle
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.adminSession
import com.memo.testsupport.ageSessionFactors
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * Reassignment and blocked tasks (test plan E01, T6): an approver who lost their clearance gets a blocked task; holders
 * of `workflow.tasks.reassign` find it (the title only if they are cleared), reassign it with a reason after step-up to
 * someone eligible, and the new approver can act.
 */
class MemoReassignIT : MemoIntegrationTest() {
    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var lifecycle: UserLifecycle

    private fun tasks(
        session: Cookie,
        query: String = "",
    ) = read("/api/v1/admin/workflow/tasks$query", session)

    private fun reassign(
        task: String,
        session: Cookie,
        to: UUID,
        reason: String? = "Approver left the bank",
    ) = post(
        "/api/v1/admin/workflow/tasks/$task/reassign",
        session,
        """{"newAssigneeId":"$to"${reason?.let { ""","reason":"$it"""" } ?: ""}}""",
    )

    @Test
    fun `a blocked task is listed for administrators and reassigned with a reason to someone eligible`() {
        val alice = person(clearance = 1)
        val bob = person(clearance = 1)
        val carol = person(clearance = 1)
        val erin = person(clearance = 1)
        val uncleared = person()
        val id = aDraft(alice, rank = 1)
        uploadDocument(id, alice.session)
        route(id, alice, bob, carol)
        post("/api/v1/memos/$id/submit", alice.session)
        clear(carol.id, 0)
        assertThat(post("/api/v1/tasks/${myTask(id, bob)}/approve", bob.session)).hasStatusOk()

        val admin = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        assertThat(tasks(bob.session)).hasStatus(HttpStatus.FORBIDDEN)
        val blocked = tasks(admin, "?filter=blocked").json()["items"]
        assertThat(blocked.size()).isEqualTo(1)
        val item = blocked[0]
        assertThat(item["assignee"]["id"].asString()).isEqualTo(carol.id.toString())
        assertThat(item["blocked"].asString()).isEqualTo("NO_CLEARANCE")
        // The administrator is not cleared for the memo: its title stays hidden.
        assertThat(item["subject"]["restricted"].asBoolean()).isTrue()
        assertThat(item["subject"].absent("title")).isTrue()
        assertThat(item["subject"]["reference"].asString()).startsWith("M-")
        assertThat(tasks(admin, "?filter=nonsense")).hasStatus(HttpStatus.BAD_REQUEST)
        val task = item["taskId"].asString()

        assertThat(reassign(task, admin, erin.id, reason = null).json()["reason"].asString()).isEqualTo("REMARK_REQUIRED")
        assertThat(reassign(task, admin, alice.id).json()["reason"].asString()).isEqualTo("INITIATOR_AS_APPROVER")
        assertThat(reassign(task, admin, bob.id).json()["reason"].asString()).isEqualTo("ASSIGNEE_IN_ROUND")
        assertThat(reassign(task, admin, uncleared.id).json()["reason"].asString()).isEqualTo("ASSIGNEE_NOT_ELIGIBLE")
        assertThat(reassign(UUID.randomUUID().toString(), admin, erin.id)).hasStatus(HttpStatus.NOT_FOUND)

        val reassigned = reassign(task, admin, erin.id)
        assertThat(reassigned).hasStatusOk()
        assertThat(reassigned.json()["currentAssignees"][0].asString()).isEqualTo(erin.id.toString())
        Audit.assertAudited(tenant.id, "workflow.task.reassigned", task)
        assertThat(tasks(admin, "?filter=blocked").json()["items"].size()).isZero()

        val erinView = get(id, erin.session).json()
        assertThat(
            erinView["allowedActions"].toString(),
        ).isEqualTo("""["APPROVE","RETURN","REJECT","RECUSE","ASK_COMMITTEE","SEND_TO_COMMITTEE"]""")
        assertThat(post("/api/v1/tasks/${erinView["myTask"]["id"].asString()}/approve", erin.session).json()["status"].asString())
            .isEqualTo("APPROVED")
    }

    @Test
    fun `reassigning needs a fresh step-up, and a cleared administrator sees the title`() {
        val alice = person()
        val bob = person()
        val dave = person()
        val id = aDraft(alice)
        uploadDocument(id, alice.session)
        route(id, alice, bob)
        post("/api/v1/memos/$id/submit", alice.session)
        val admin = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)

        val open = tasks(admin).json()["items"][0]
        assertThat(open["subject"]["restricted"].asBoolean()).isFalse()
        assertThat(open["subject"]["title"].asString()).isEqualTo("Memo")
        assertThat(open.absent("blocked")).isTrue()
        assertThat(tasks(admin, "?assignee=${dave.id}").json()["items"].size()).isZero()

        ageSessionFactors(admin)
        assertThat(reassign(open["taskId"].asString(), admin, dave.id)).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(get(id, bob.session).json()["myTask"]["id"].asString()).isEqualTo(open["taskId"].asString())
    }

    /**
     * Redesign E07 X1–X3: the first page carries the totals whatever the filter; a cleared administrator sees the type's
     * name; blocked tasks come first across pages with `sort=blocked`; and the check before reassigning answers for each
     * candidate as the reassign itself would.
     */
    @Test
    fun `open tasks carry totals and the type, list blocked ones first, and the check answers as the reassign`() {
        val alice = person(clearance = 1)
        val bob = person(clearance = 1)
        val carol = person(clearance = 1)
        val erin = person(clearance = 1)
        val uncleared = person()
        val leaver = person(clearance = 1)
        asUser(admin) { lifecycle.deactivate(leaver.account.id, accounts.find(leaver.account.id)!!.version, admin.id) }
        val restricted = aDraft(alice, rank = 1)
        uploadDocument(restricted, alice.session)
        route(restricted, alice, bob, carol)
        post("/api/v1/memos/$restricted/submit", alice.session)
        clear(carol.id, 0)
        assertThat(post("/api/v1/tasks/${myTask(restricted, bob)}/approve", bob.session)).hasStatusOk()
        val open = aDraft(alice)
        uploadDocument(open, alice.session)
        route(open, alice, erin)
        post("/api/v1/memos/$open/submit", alice.session)
        val admin = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)

        // Newest first: the open memo's task, with its type; the totals count both tasks whatever the filter.
        val first = tasks(admin).json()
        assertThat(first["total"].asInt()).isEqualTo(2)
        assertThat(first["blocked"].asInt()).isEqualTo(1)
        assertThat(first["overdue"].asInt()).isZero()
        assertThat(first["items"][0]["subject"]["typeName"].asString()).isEqualTo("General memo")
        assertThat(first["items"][1]["subject"]["restricted"].asBoolean()).isTrue()
        assertThat(first["items"][1]["subject"].absent("typeName")).isTrue()
        assertThat(tasks(admin, "?filter=blocked").json()["total"].asInt()).isEqualTo(2)
        assertThat(tasks(admin, "?assignee=${erin.id}").json()["total"].asInt()).isEqualTo(1)

        // Blocked first, one per page: the cursor names the phase, and later pages carry no totals.
        val blockedFirst = tasks(admin, "?sort=blocked&limit=1").json()
        assertThat(blockedFirst["items"][0]["blocked"].asString()).isEqualTo("NO_CLEARANCE")
        val cursor = blockedFirst["nextCursor"].asString()
        assertThat(cursor).startsWith("b.")
        val second = tasks(admin, "?sort=blocked&limit=1&cursor=$cursor").json()
        assertThat(second["items"][0]["subject"]["id"].asString()).isEqualTo(open)
        assertThat(second.absent("total")).isTrue()
        assertThat(second.absent("nextCursor")).isTrue()
        assertThat(tasks(admin, "?sort=oldest")).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(tasks(admin, "?sort=blocked&cursor=x.nonsense")).hasStatus(HttpStatus.BAD_REQUEST)

        val task = blockedFirst["items"][0]["taskId"].asString()
        val candidates = listOf(carol, alice, bob, uncleared, leaver, erin)
        val check = check(task, admin, candidates.map { it.id })
        assertThat(check).hasStatusOk()
        val answers = check.json()["candidates"]
        assertThat((0 until answers.size()).map { answers[it]["userId"].asString() }).isEqualTo(candidates.map { it.id.toString() })
        val reasons = (0 until answers.size()).map { answers[it]["reason"]?.asString() }
        assertThat(reasons).containsExactly("SAME_ASSIGNEE", "INITIATOR_AS_APPROVER", "ASSIGNEE_IN_ROUND", "NO_CLEARANCE", "INACTIVE", null)
        assertThat(answers[5]["eligible"].asBoolean()).isTrue()
        assertThat(answers[0]["eligible"].asBoolean()).isFalse()
        // The reassign refuses each of them for the same reason.
        val refusals = listOf(carol, alice, bob, uncleared, leaver).map { reassign(task, admin, it.id).json()["reason"].asString() }
        val notEligible = "ASSIGNEE_NOT_ELIGIBLE"
        assertThat(refusals).containsExactly("SAME_ASSIGNEE", "INITIATOR_AS_APPROVER", "ASSIGNEE_IN_ROUND", notEligible, notEligible)

        assertThat(check(task, admin, emptyList())).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(check(task, admin, List(21) { UUID.randomUUID() })).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(check(UUID.randomUUID().toString(), admin, listOf(erin.id))).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(check(task, bob.session, listOf(erin.id))).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(reassign(task, admin, erin.id)).hasStatusOk()
        assertThat(check(task, admin, listOf(bob.id)).json()["reason"].asString()).isEqualTo("TASK_NOT_OPEN")
    }

    private fun check(
        task: String,
        session: Cookie,
        candidates: List<UUID>,
    ) = post(
        "/api/v1/admin/workflow/tasks/$task/reassign-check",
        session,
        """{"candidateIds":[${candidates.joinToString(",") { "\"$it\"" }}]}""",
    )

    private fun myTask(
        id: String,
        approver: Person,
    ): String = get(id, approver.session).json()["myTask"]["id"].asString()
}
