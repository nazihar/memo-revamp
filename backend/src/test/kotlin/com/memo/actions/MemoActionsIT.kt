package com.memo.actions

import com.memo.common.authz.Permission
import com.memo.memo.MemoAuthorFixture
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.Person
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.sql.ResultSet
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Actions given from a memo, without a committee: who gives, sees, checks and closes one, over HTTP. The giver has the
 * part a committee's secretary has, and nobody outside the action ever learns of it.
 */
class MemoActionsIT : MemoAuthorFixture() {
    private val due: LocalDate = LocalDate.now(ZoneOffset.UTC).plusDays(30)

    private fun body(
        owner: Person?,
        title: String = "Renew the lease",
        more: String = "",
    ): String {
        val who = owner?.let { """"ownerId":"${it.id}",""" }.orEmpty()
        return """{$who"title":"$title","context":"As agreed with the landlord","dueDate":"$due"$more}"""
    }

    private fun give(
        memo: String,
        giver: Person,
        body: String,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult = post("/api/v1/memos/$memo/actions", giver.session, body, key)

    private fun given(
        memo: String,
        giver: Person,
        owner: Person,
    ): String {
        val result = give(memo, giver, body(owner))
        assertThat(result).describedAs(result.response.contentAsString).hasStatus(HttpStatus.CREATED)
        return result.json()["id"].asString()
    }

    private fun action(
        id: String,
        viewer: Person,
    ) = read("/api/v1/actions/$id", viewer.session)

    private fun act(
        id: String,
        what: String,
        who: Person,
        body: String = "{}",
    ): MvcTestResult {
        val version = action(id, who).json()["version"]?.asLong() ?: 0
        val headers = mapOf("If-Match" to "\"$version\"", "Idempotency-Key" to UUID.randomUUID().toString())
        return mvc.sendJson(HttpMethod.POST, tenant, "/api/v1/actions/$id/$what", who.session, body, headers)
    }

    private fun status(
        id: String,
        viewer: Person,
    ) = action(id, viewer).json()["status"].asString()

    private fun ok(result: MvcTestResult) {
        assertThat(result.response.status).describedAs(result.response.contentAsString).isBetween(200, 299)
    }

    @Test
    fun `an approver gives an action, the owner does it and the giver confirms it`() {
        val (author, approver, owner) = List(3) { person() }
        val memo = submitted(author, approver)
        val id = given(memo, approver, owner)

        val seen = action(id, owner).json()
        assertThat(seen["reference"].asString()).isEqualTo("A1/${due.minusDays(30).year}")
        assertThat(seen.absent("forumId")).isTrue()
        assertThat(seen["organiser"]["id"].asString()).isEqualTo(approver.id.toString())
        Audit.assertAudited(tenant.id, "actions.action.issued", id, approver.id.toString())

        assertThat(act(id, "verify", owner, """{"decision":"CLOSE"}""").response.status).isIn(403, 409)
        ok(act(id, "done", owner, """{"note":"Signed"}"""))
        assertThat(status(id, approver)).isEqualTo("DONE_PENDING")
        ok(act(id, "verify", approver, """{"decision":"SEND_BACK","remark":"The annex is missing"}"""))
        assertThat(status(id, owner)).isNotEqualTo("DONE_PENDING")
        ok(act(id, "done", owner, """{"note":"With the annex"}"""))
        ok(act(id, "verify", approver, """{"decision":"CLOSE"}"""))
        assertThat(status(id, owner)).isEqualTo("CLOSED")
        Audit.assertAudited(tenant.id, "actions.closed", id, approver.id.toString())
    }

    @Test
    fun `an action given to oneself closes when it is marked as done`() {
        val (author, approver) = List(2) { person() }
        val id = given(submitted(author, approver), author, author)
        ok(act(id, "done", author, """{"note":"Done"}"""))
        assertThat(status(id, author)).isEqualTo("CLOSED")
        assertThat(Audit.assertAudited(tenant.id, "actions.closed", id).canonical).contains("ownAction")
    }

    @Test
    fun `the giver answers a request for a new date`() {
        val (author, approver, owner) = List(3) { person() }
        val id = given(submitted(author, approver), author, owner)
        val later = due.plusDays(10)
        ok(act(id, "due-requests", owner, """{"newDate":"$later","reason":"The bank is slow"}"""))
        val request = action(id, author).json()["pendingRequest"]["id"].asString()
        ok(act(id, "due-requests/$request/decide", author, """{"decision":"AGREE"}"""))
        assertThat(action(id, owner).json()["dueDate"].asString()).isEqualTo(later.toString())
    }

    @Test
    fun `the memo's author confirms it once the giver has left`() {
        val (author, approver, owner) = List(3) { person() }
        val id = given(submitted(author, approver), approver, owner)
        leaves(approver)
        ok(act(id, "done", owner, """{"note":"Done"}"""))
        ok(act(id, "verify", author, """{"decision":"CLOSE"}"""))
        assertThat(status(id, owner)).isEqualTo("CLOSED")
    }

    @Test
    fun `nobody outside the action learns of it, whatever they may administer`() {
        val (author, approver, owner) = List(3) { person() }
        val memo = submitted(author, approver)
        val id = given(memo, approver, owner)
        val outsiders =
            listOf(person(clearance = 1), privileged(Permission.FORUMS_MANAGE, Permission.FORUM_READ, Permission.WORKFLOW_TASKS_REASSIGN))
        (outsiders + author).forEach { assertThat(action(id, it)).hasStatus(HttpStatus.NOT_FOUND) }
        assertThat(read("/api/v1/memos/$memo/actions", author.session).json()["actions"].size()).isZero()
        assertThat(read("/api/v1/memos/$memo/actions", approver.session).json()["actions"].size()).isEqualTo(1)
        assertThat(read("/api/v1/memos/$memo/actions", owner.session)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(action(id, aStrangerElsewhere())).hasStatus(HttpStatus.UNAUTHORIZED)

        // The owner may not read the memo, so nothing of the action names it.
        assertThat(action(id, owner).response.contentAsString).doesNotContain(memo)
        assertThat(action(id, approver).response.contentAsString).contains(memo)

        // An administrator of tasks does not find its task either, by its words, its reference or its owner.
        val reference = action(id, owner).json()["reference"].asString()
        listOf("{}", """{"q":"lease"}""", """{"q":"$reference"}""", """{"assignee":"${owner.id}"}""").forEach {
            val found = post("/api/v1/admin/workflow/tasks/query", outsiders[1].session, it)
            assertThat(found).hasStatusOk()
            assertThat(found.response.contentAsString).doesNotContain(id, reference)
        }
        val list = read("/api/v1/admin/workflow/tasks?assignee=${owner.id}", outsiders[1].session).json()
        assertThat(list["items"].size() to list["total"].asInt()).isEqualTo(0 to 0)
    }

    @Test
    fun `an administrator of tasks can neither take the task nor stop it, and a substitute never gets it`() {
        val (author, approver, owner) = List(3) { person() }
        val admins = privileged(Permission.WORKFLOW_TASKS_REASSIGN, Permission.WORKFLOW_INSTANCES_CANCEL)
        val memo = submitted(author, approver)
        val id = given(memo, approver, owner)
        val (task, instance) = taskOf(id)
        val tasks = "/api/v1/admin/workflow/tasks/$task"
        listOf(
            post("$tasks/reassign", admins.session, """{"newAssigneeId":"${admins.id}","reason":"Mine now"}"""),
            post("$tasks/reassign-check", admins.session, """{"candidateIds":["${admins.id}"]}"""),
            post("$tasks/release", admins.session),
            post("/api/v1/admin/workflow/instances/$instance/cancel", admins.session, """{"reason":"Stop"}"""),
        ).forEach { assertThat(it.response.status).describedAs(it.response.contentAsString).isEqualTo(HttpStatus.NOT_FOUND.value()) }

        val away = """{"principalId":"${owner.id}","substituteId":"${admins.id}","validFrom":"${LocalDate.now(
            ZoneOffset.UTC,
        ).minusDays(1)}"}"""
        val substitution = post("/api/v1/admin/workflow/substitutions", admins.session, away).json()["id"].asString()
        assertThat(post("/api/v1/admin/workflow/substitutions/$substitution/apply", admins.session).json()["moved"].asInt()).isZero()
        // One given while the owner is away is theirs all the same.
        val later = given(memo, approver, owner)
        listOf(id, later).forEach {
            assertThat(action(it, admins)).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(holderOfTask(it)).isEqualTo(owner.id)
        }
        ok(act(later, "done", owner, """{"note":"Signed"}"""))
    }

    private fun taskOf(action: String): Pair<UUID, UUID> =
        openTask(action, "t.id, i.id") {
            it.getObject(1, UUID::class.java) to
                it.getObject(2, UUID::class.java)
        }

    private fun holderOfTask(action: String): UUID = openTask(action, "t.assignee_id") { it.getObject(1, UUID::class.java) }

    private fun <T> openTask(
        action: String,
        columns: String,
        read: (ResultSet) -> T,
    ): T =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            val sql =
                "SELECT $columns FROM workflow_task t JOIN workflow_instance i ON i.tenant_id = t.tenant_id AND i.id = t.instance_id " +
                    "WHERE i.subject_id = ?::uuid AND t.state = 'OPEN'"
            c.prepareStatement(sql).use { s ->
                s.setString(1, action)
                s.executeQuery().use {
                    check(it.next()) { "no open task for $action" }
                    read(it)
                }
            }
        }

    @Test
    fun `my actions list it by where it is from, and name the memo only to its readers`() {
        val (author, approver) = List(2) { person() }
        val owner = person()
        val memo = submitted(author, approver)
        val id = given(memo, author, owner)

        fun mine(
            who: Person,
            origin: String,
        ) = post("/api/v1/me/actions/query", who.session, """{"origin":"$origin","parts":["MINE","TO_VERIFY"]}""").json()["items"].toList()
        assertThat(mine(owner, "MEETING")).isEmpty()
        val row = mine(owner, "MEMO").single()
        assertThat(row["id"].asString()).isEqualTo(id)
        assertThat(row["sourceLabel"].asString()).isEqualTo("A memo")
        assertThat(row.absent("sourceTitle")).isTrue()
        assertThat(row.absent("memoId")).isTrue()

        ok(act(id, "done", owner, """{"note":"Done"}"""))
        val toVerify = mine(author, "MEMO").single()
        assertThat(toVerify["sourceTitle"].asString()).isEqualTo("Memo")
        assertThat(toVerify["memoId"].asString()).isEqualTo(memo)
    }

    @Test
    fun `the giver no longer sees an action above their level`() {
        val (author, approver, owner) = List(3) { person(clearance = 1) }
        val id = given(submitted(author, approver, rank = 1), author, owner)
        assertThat(action(id, author)).hasStatusOk()
        clear(author.id, 0)
        assertThat(action(id, author)).hasStatus(HttpStatus.NOT_FOUND)
    }

    @Test
    fun `only the memo's people give its actions, once it was submitted, with an owner and a date`() {
        val (author, approver, owner) = List(3) { person() }
        val draft = aDraft(author)
        assertThat(give(draft, author, body(owner))).hasStatus(HttpStatus.CONFLICT)
        assertThat(read("/api/v1/memos/$draft/actions", author.session).json()["mayGive"].asBoolean()).isFalse()
        val memo = submitted(author, approver)
        assertThat(give(memo, owner, body(owner))).hasStatus(HttpStatus.NOT_FOUND)
        val refused = give(memo, author, """{"title":"Nobody's"}""")
        assertThat(refused).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(refused.errors()).contains("owner:REQUIRED", "dueDate:REQUIRED")
        val named = give(memo, author, body(owner, more = ""","contributors":["${author.id}"]"""))
        assertThat(named.errors()).containsExactly("contributors:ORGANISER_NAMED")
        assertThat(count("actions_item")).isZero()
    }

    @Test
    fun `a double submit gives one action, and numbers have no gaps`() {
        val (author, approver, owner) = List(3) { person() }
        val memo = submitted(author, approver)
        val key = UUID.randomUUID().toString()
        val twice = List(2) { give(memo, author, body(owner), key).json()["id"].asString() }
        assertThat(twice.toSet()).hasSize(1)
        assertThat(give(memo, author, """{"title":"Refused"}""")).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)

        val pool = Executors.newFixedThreadPool(4)
        try {
            pool
                .invokeAll(List(6) { n -> Callable { give(memo, author, body(owner, "Task $n")).response.status } })
                .forEach { assertThat(it.get()).isEqualTo(HttpStatus.CREATED.value()) }
        } finally {
            pool.shutdown()
        }
        val references =
            read("/api/v1/memos/$memo/actions", author.session).json()["actions"].toList().map { it["reference"].asString() }
        assertThat(references).containsExactlyInAnyOrderElementsOf((1..7).map { "A$it/${LocalDate.now(ZoneOffset.UTC).year}" })
    }

    @Test
    fun `the database keeps what an action belongs to`() {
        val (author, approver, owner) = List(3) { person() }
        val id = given(submitted(author, approver), author, owner)
        listOf("forum_id = gen_random_uuid()", "organiser_id = null", "memo_id = null").forEach { change ->
            val refused =
                runCatching {
                    AppRoleJdbc.inTransaction(tenant.id) { c ->
                        c.prepareStatement("update actions_item set $change, version = version + 1 where id = '$id'").executeUpdate()
                    }
                }
            assertThat(refused.isFailure).describedAs(change).isTrue()
        }
        assertThat(count("actions_open_counter")).isEqualTo(1)
    }

    private fun count(table: String): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from $table where tenant_id = ?", tenant.id.value) }
}
