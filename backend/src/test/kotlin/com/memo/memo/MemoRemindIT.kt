package com.memo.memo

import com.github.kagkarlsson.scheduler.SchedulerClient
import com.github.kagkarlsson.scheduler.task.helper.OneTimeTask
import com.memo.common.context.ActorContext
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.memo.internal.RoutePolicy
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.MutableClock
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.workflow.internal.Calendars
import com.memo.workflow.internal.DefinitionLifecycle
import com.memo.workflow.internal.TimerEscalations
import com.memo.workflow.internal.TimerFire
import com.memo.workflow.internal.WorkflowTimers
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.ApplicationEventPublisher
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Slow approvers (owner's update 25): the author reminds whoever the memo waits for, at most once a day and on the record;
 * and a memo type's time limit gives the standard route due times, reminders and overdue notices, unless the workflow sets
 * its own.
 */
class MemoRemindIT : MemoAuthorFixture() {
    @Autowired lateinit var definitions: DefinitionLifecycle

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var ids: IdGenerator

    @Autowired lateinit var calendars: Calendars

    @Autowired lateinit var events: ApplicationEventPublisher

    @Autowired
    @Qualifier("workflowTimerTask")
    lateinit var timerTask: OneTimeTask<TimerFire>

    @Autowired lateinit var scheduler: ObjectProvider<SchedulerClient>

    @Autowired lateinit var escalations: ObjectProvider<TimerEscalations>

    private val clock = MutableClock()
    private val timers by lazy { WorkflowTimers(tenantDsl, transactions, ids, calendars, events, clock, timerTask, scheduler, escalations) }

    @Test
    fun `the author reminds the approver it waits for, once a day, and the history shows it`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val memo = submitted(alice, bob, carol)
        assertThat(actions(memo, alice)).contains("REMIND")
        assertThat(actions(memo, bob)).doesNotContain("REMIND")

        val sent = remind(memo, alice)
        assertThat(sent).hasStatusOk()
        assertThat(sent.json()["reminder"]["sentToday"].asBoolean()).isTrue()
        assertThat(sent.json()["allowedActions"].toString()).doesNotContain("REMIND")
        assertThat(kinds(bob)).containsExactly("TASK_ASSIGNED", "TASK_REMINDER")
        assertThat(kinds(carol)).isEmpty()
        assertThat(Audit.assertAudited(tenant.id, "memo.reminder.sent", memo, alice.id.toString()).canonical).contains(bob.id.toString())
        val reminders = read("/api/v1/memos/$memo/history", bob.session).json()[0]["reminders"]
        assertThat(reminders.size()).isEqualTo(1)
        assertThat(reminders[0]["by"]["name"].asString()).isEqualTo(alice.account.displayName)
        assertThat(reminders[0]["recipients"].asInt()).isEqualTo(1)

        // Not again today, whoever holds it now.
        val again = remind(memo, alice)
        assertThat(again).hasStatus(HttpStatus.CONFLICT)
        assertThat(again.response.contentAsString).contains("REMINDED_TODAY")
        post("/api/v1/tasks/${task(memo, bob)}/approve", bob.session)
        assertThat(remind(memo, alice)).hasStatus(HttpStatus.CONFLICT)

        // From the next day on it can go again.
        dayPasses(memo)
        assertThat(actions(memo, alice)).contains("REMIND")
        assertThat(remind(memo, alice)).hasStatusOk()
        assertThat(kinds(carol)).containsExactly("TASK_ASSIGNED", "TASK_REMINDER")
        assertThat(rows(memo)).isEqualTo(2)
    }

    @Test
    fun `two presses at once send one reminder`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        val statuses =
            Executors.newFixedThreadPool(2).use { pool ->
                pool.invokeAll(List(2) { Callable { remind(memo, alice).response.status } }).map { it.get() }
            }
        assertThat(statuses).containsExactlyInAnyOrder(200, 409)
        assertThat(kinds(bob).count { it == "TASK_REMINDER" }).isEqualTo(1)

        // The same press sent twice by the network answers the same, and sends nothing more.
        dayPasses(memo)
        val key = UUID.randomUUID().toString()
        assertThat(remind(memo, alice, key)).hasStatusOk()
        assertThat(remind(memo, alice, key)).hasStatusOk()
        assertThat(rows(memo)).isEqualTo(2)
    }

    @Test
    fun `only the author of a memo in review reminds`() {
        val alice = person()
        val bob = person()
        val memo = submitted(alice, bob)
        assertThat(remind(memo, bob)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(remind(memo, person())).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(remind(memo, aStrangerElsewhere())).hasStatus(HttpStatus.UNAUTHORIZED)
        post("/api/v1/tasks/${task(memo, bob)}/approve", bob.session)
        assertThat(remind(memo, alice)).hasStatus(HttpStatus.CONFLICT)
        assertThat(remind(aDraft(alice), alice)).hasStatus(HttpStatus.CONFLICT)
        assertThat(actions(memo, alice)).doesNotContain("REMIND")
        assertThat(rows(memo)).isZero()
    }

    @Test
    fun `without a time limit the standard route has no due time, with one it is due, reminded and overdue`() {
        val alice = person()
        val bob = person()
        val plain = submitted(alice, bob)
        assertThat(get(plain, alice.session).json().absent("dueAt")).isTrue()

        val carol = person()
        val dave = person()
        val type = aType { it.copy(stepDueDays = 3) }
        val memo = send(aDraftOf(type, alice), alice, carol, dave)
        val due = Instant.parse(get(memo, alice.session).json()["dueAt"].asString())
        assertThat(Duration.between(Instant.now(), due)).isBetween(Duration.ofDays(2), Duration.ofDays(8))

        clock.now = due.minusSeconds(60)
        runTimers()
        assertThat(kinds(carol)).containsExactly("TASK_ASSIGNED", "TASK_REMINDER")
        clock.now = due.plusSeconds(60)
        runTimers()
        assertThat(kinds(carol)).containsExactly("TASK_ASSIGNED", "TASK_REMINDER", "TASK_OVERDUE")
        assertThat(kinds(alice)).contains("TASK_OVERDUE")

        // A later change of the type's limit does not move a running memo: the next step has the old one.
        publish(type) { it.copy(stepDueDays = null) }
        post("/api/v1/tasks/${task(memo, carol)}/approve", carol.session)
        assertThat(get(memo, alice.session).json().absent("dueAt")).isFalse()
    }

    @Test
    fun `the workflow's own limit wins over the type's`() {
        val body =
            """{"schemaVersion":2,"start":"route","steps":[
              {"id":"route","type":"route","sla":{"due":"PT4H","workingTime":false},"next":"end"}]}"""
        val draft = asUser(admin) { definitions.create("quick", "Quick", null, false, json.readTree(body)) }
        asUser(admin) { definitions.submit("quick", 1, draft.version.revision) }
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        asUser(checker) { definitions.approve("quick", 1, null) }
        val type = aType { it.copy(definitionKey = "quick", routePolicy = RoutePolicy.INITIATOR_DEFINED, stepDueDays = 10) }

        val alice = person()
        val memo = send(aDraftOf(type, alice), alice, person())
        val due = Instant.parse(get(memo, alice.session).json()["dueAt"].asString())
        assertThat(due).isBefore(Instant.now().plus(Duration.ofHours(4)))
    }

    private fun remind(
        memo: String,
        who: Person,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult = post("/api/v1/memos/$memo/remind", who.session, key = key)

    /** As the schema owner: the memo's reminders were sent a day earlier (the table is append-only for the application). */
    private fun dayPasses(memo: String) =
        OwnerJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            c.prepareStatement("update memo_reminder set day = day - 1, sent_at = sent_at - interval '1 day' where memo_id = ?").use {
                it.setObject(1, UUID.fromString(memo))
                assertThat(it.executeUpdate()).isPositive()
            }
            c.commit()
        }

    private fun runTimers(): Int = TenantContext.call(tenant.id) { ActorContext.asSystem("test") { timers.runDue() } }

    private fun rows(memo: String): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.long("select count(*) from memo_reminder where memo_id = ?", UUID.fromString(memo))
        }

    private fun kinds(person: Person): List<String> =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select kind from notification_item where user_id = ? order by created_at, id").use {
                it.setObject(1, person.id)
                it.executeQuery().use { rs -> generateSequence { if (rs.next()) rs.getString(1) else null }.toList() }
            }
        }
}
