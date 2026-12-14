package com.memo.memo

import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantDsl
import com.memo.memo.internal.InboxQueries
import com.memo.memo.internal.InboxQuery
import com.memo.memo.internal.MemoInbox
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypes
import com.memo.org.OrgDirectory
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aTestTenant
import com.memo.workflow.DueFilter
import com.memo.workflow.calendar.WorkingPeriod
import com.memo.workflow.internal.Calendars
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalTime
import java.time.temporal.TemporalAdjusters
import java.util.UUID

/**
 * My tasks' query (redesign E04 design §9.2, test plan T2): words on the subject and the reference (as typed, `%` and `_`
 * included), memo types and the due windows, each only over memos the reader may read (threat model I2) and with a total
 * that counts the same rows; "due soon" on the business calendar; every order paged by cursor; 422 for each invalid field;
 * the filter's rate limit; another tenant's tasks and memos never matched.
 */
class InboxQueryIT : MemoIntegrationTest() {
    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var types: MemoTypes

    @Autowired lateinit var limiter: RateLimiter

    @Autowired lateinit var inbox: MemoInbox

    @Autowired lateinit var queries: InboxQueries

    @Autowired lateinit var calendars: Calendars

    @Autowired lateinit var org: OrgDirectory

    @Test
    fun `words match the subject or the start of the reference, as typed, only in memos the reader may read`() {
        val alice = person(clearance = 1)
        val bob = person(clearance = 1)
        val meghna = submitted(alice, "Meghna bridge loan", approvers = arrayOf(bob))
        val percent = submitted(alice, "Padma 50% rate", approvers = arrayOf(bob))
        submitted(alice, "Padma 50x rate", approvers = arrayOf(bob))
        val underscore = submitted(alice, "Rate_card", approvers = arrayOf(bob))
        submitted(alice, "RateXcard", approvers = arrayOf(bob))
        val secret = submitted(alice, "Meghna restructuring", rank = 1, approvers = arrayOf(bob))
        // Bob's clearance drops below the secret memo's: it stays his task, as a placeholder, but no word finds it.
        clear(bob.id, 0)

        val found = query(bob, """{"q":"  MEGHNA "}""").json()
        assertThat(ids(found)).containsExactly(meghna)
        assertThat(found["total"].asInt()).isEqualTo(1)
        assertThat(ids(query(bob, """{"q":"50%"}""").json())).containsExactly(percent)
        assertThat(ids(query(bob, """{"q":"rate_"}""").json())).containsExactly(underscore)
        val reference = get(percent, bob.session).json()["reference"].asString()
        assertThat(ids(query(bob, """{"q":"${reference.lowercase()}"}""").json())).containsExactly(percent)
        assertThat(query(bob, """{"q":"nothing like it"}""").json()["total"].asInt()).isZero()

        val all = query(bob, "{}").json()
        assertThat(all["total"].asInt()).isEqualTo(6)
        val restricted = all["items"].toList().single { it["memo"]["id"].asString() == secret }
        assertThat(restricted["memo"]["restricted"].asBoolean()).isTrue()
        assertThat(restricted["memo"].absent("subject")).isTrue()
        // A blank text is no filter (and no search).
        assertThat(query(bob, """{"q":"   "}""").json()["total"].asInt()).isEqualTo(6)
    }

    @Test
    fun `memo types and the due windows filter, with a total of the same rows`() {
        val alice = person(clearance = 1)
        val bob = person(clearance = 1)
        val credit = asUser(admin) { types.create(MemoTypeFields("Term loan proposal", null, false, true)) }.id
        val creditMemo = submitted(alice, "Credit line", type = credit.toString(), approvers = arrayOf(bob))
        val restrictedCredit = submitted(alice, "Credit secret", type = credit.toString(), rank = 1, approvers = arrayOf(bob))
        val overdue = submitted(alice, "Overdue", approvers = arrayOf(bob))
        val soon = submitted(alice, "Soon", approvers = arrayOf(bob))
        val later = submitted(alice, "Later", approvers = arrayOf(bob))
        clear(bob.id, 0)

        val first = query(bob, "{}").json()
        val soonBefore = Instant.parse(first["dueSoonBefore"].asString())
        assertThat(soonBefore).isAfter(Instant.now())
        due(overdue, "now() - interval '1 hour'")
        due(soon, "'${soonBefore.minusSeconds(60)}'::timestamptz")
        due(later, "'${soonBefore.plusSeconds(86_400)}'::timestamptz")

        val byType = query(bob, """{"types":["$credit"]}""").json()
        assertThat(ids(byType)).containsExactly(creditMemo)
        assertThat(byType["total"].asInt()).isEqualTo(1)
        assertThat(byType["items"][0]["memo"]["type"]["name"].asString()).isEqualTo("Term loan proposal")
        assertThat(ids(query(bob, """{"types":["$credit"],"q":"line"}""").json())).containsExactly(creditMemo)
        assertThat(ids(query(bob, """{"types":["${UUID.randomUUID()}"]}""").json())).isEmpty()

        fun window(due: String) = query(bob, """{"due":"$due"}""").json().also { assertThat(it["total"].asInt()).isEqualTo(ids(it).size) }
        assertThat(ids(window("OVERDUE"))).containsExactly(overdue)
        assertThat(ids(window("SOON"))).containsExactly(soon)
        assertThat(ids(window("LATER"))).containsExactly(later)
        // No due time: the restricted task too, since no word or type is asked for.
        assertThat(ids(window("NONE"))).containsExactlyInAnyOrder(creditMemo, restrictedCredit)
        assertThat(ids(query(bob, """{"due":"NONE","types":["$credit"]}""").json())).containsExactly(creditMemo)
    }

    @Test
    fun `due soon ends with the next working day, so on a Friday afternoon a task due on Monday is soon`() {
        val alice = person()
        val bob = person()
        val nine = WorkingPeriod(LocalTime.of(9, 0), LocalTime.of(17, 0))
        val weekdays = listOf(DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY)
        asUser(admin) { calendars.replaceWeek(0, weekdays.associateWith { listOf(nine) }) }
        val zone = asUser(admin) { org.zone() }
        val fridayDate = asUser(admin) { org.today() }.with(TemporalAdjusters.next(DayOfWeek.FRIDAY))
        val friday = fridayDate.atTime(15, 0).atZone(zone).toInstant()
        val monday = fridayDate.plusDays(3)

        val overdue = submitted(alice, "Friday morning", approvers = arrayOf(bob))
        val soon = submitted(alice, "Monday morning", approvers = arrayOf(bob))
        val later = submitted(alice, "Tuesday morning", approvers = arrayOf(bob))
        val none = submitted(alice, "Whenever", approvers = arrayOf(bob))
        due(overdue, "'${fridayDate.atTime(9, 0).atZone(zone).toInstant()}'::timestamptz")
        due(soon, "'${monday.atTime(10, 0).atZone(zone).toInstant()}'::timestamptz")
        due(later, "'${monday.plusDays(1).atTime(10, 0).atZone(zone).toInstant()}'::timestamptz")

        fun at(due: DueFilter) = asUser(bob.account) { inbox.tasks(queries.check(InboxQuery(due = due)), friday) }
        val soonPage = at(DueFilter.SOON)
        assertThat(soonPage.dueSoonBefore).isEqualTo(monday.atTime(17, 0).atZone(zone).toInstant())
        assertThat(soonPage.items.map { it.memo.id.toString() }).containsExactly(soon)
        assertThat(at(DueFilter.OVERDUE).items.map { it.memo.id.toString() }).containsExactly(overdue)
        assertThat(at(DueFilter.LATER).items.map { it.memo.id.toString() }).containsExactly(later)
        assertThat(at(DueFilter.NONE).items.map { it.memo.id.toString() }).containsExactly(none)
    }

    @Test
    fun `every order pages by cursor through each task once`() {
        val alice = person()
        val bob = person()
        val memos = (1..5).map { submitted(alice, "Memo $it", approvers = arrayOf(bob)) }
        due(memos[1], "now() + interval '3 days'")
        due(memos[3], "now() - interval '1 day'")
        due(memos[4], "now() + interval '1 day'")

        fun all(sort: String) = ids(query(bob, """{"sort":"$sort","limit":100}""").json())

        fun paged(sort: String): List<String> {
            val seen = mutableListOf<String>()
            var cursor: String? = null
            do {
                val body = """{"sort":"$sort","limit":2${cursor?.let { ""","cursor":"$it"""" }.orEmpty()}}"""
                val page = query(bob, body).json()
                if (cursor == null) assertThat(page["total"].asInt()).isEqualTo(5) else assertThat(page.absent("total")).isTrue()
                seen += ids(page)
                cursor = page["nextCursor"]?.takeUnless { it.isNull }?.asString()
            } while (cursor != null)
            return seen
        }
        assertThat(all("NEWEST")).containsExactlyElementsOf(memos.reversed())
        assertThat(all("OLDEST")).containsExactlyElementsOf(memos)
        assertThat(all("DUE").take(3)).containsExactly(memos[3], memos[4], memos[1])
        assertThat(all("DUE").drop(3)).containsExactlyInAnyOrder(memos[0], memos[2])
        // DUE is the default.
        assertThat(ids(query(bob, """{"limit":100}""").json())).containsExactlyElementsOf(all("DUE"))
        for (sort in listOf("DUE", "NEWEST", "OLDEST")) {
            assertThat(paged(sort)).describedAs(sort).containsExactlyElementsOf(all(sort))
        }
    }

    @Test
    fun `an invalid body is a 422 naming each field`() {
        val bob = person()
        val eleven = (1..11).joinToString(",") { "\"${UUID.randomUUID()}\"" }
        val invalid =
            mapOf(
                """{"q":"${"x".repeat(201)}"}""" to "q:TOO_LONG",
                """{"types":[$eleven]}""" to "types:TOO_MANY",
                """{"limit":0}""" to "limit:RANGE",
                """{"limit":101}""" to "limit:RANGE",
                """{"cursor":"not-a-cursor"}""" to "cursor:INVALID",
                """{"sort":"SIDEWAYS"}""" to "sort:INVALID",
                """{"due":"SOMETIME"}""" to "due:INVALID",
                """{"types":["not-an-id"]}""" to "types[0]:INVALID",
            )
        for ((body, error) in invalid) {
            val result = query(bob, body)
            assertThat(result).describedAs(body).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
            assertThat(result.errors()).describedAs(body).containsExactly(error)
        }
        assertThat(query(bob, """{"q":"${"x".repeat(200)}","types":[],"limit":100}""")).hasStatusOk()
    }

    @Test
    fun `requests with words are rate limited, the others are not`() {
        val bob = person()
        assertThat(query(bob, """{"q":"loan"}""")).hasStatusOk()
        // The rest of the bucket at once, then the next with words is refused. The bucket refills smoothly (a token every
        // 2 seconds), so it is drained until refused rather than by a count, which a slow machine can outrun.
        val subject = "${tenant.id}:${bob.id}"
        var taken = 0
        while (runCatching { limiter.consume(RateLimit.INBOX_FILTER_PER_USER, subject) }.isSuccess) taken++
        assertThat(taken).isBetween(1, RateLimit.INBOX_FILTER_PER_USER.capacity.toInt())
        val refused = query(bob, """{"q":"loan"}""")
        assertThat(refused).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
        assertThat(refused.response.getHeader("Retry-After")).isNotNull()
        assertThat(query(bob, """{"sort":"NEWEST"}""")).hasStatusOk()
        assertThat(query(bob, """{"q":"   ","due":"OVERDUE"}""")).hasStatusOk()
    }

    @Test
    fun `another tenant's tasks and memos never appear, even held by the same id with matching words`() {
        val alice = person()
        val bob = person()
        val mine = submitted(alice, "Meghna bridge loan", approvers = arrayOf(bob))
        val other = registry.aTestTenant(transactions, settings, "other")
        transactions.inTenant(other.id) { plantTask(other.id.value, bob.id, "Meghna bridge loan (other bank)") }

        val found = query(bob, """{"q":"meghna"}""").json()
        assertThat(ids(found)).containsExactly(mine)
        assertThat(found["total"].asInt()).isEqualTo(1)
        val all = query(bob, "{}").json()
        assertThat(ids(all)).containsExactly(mine)
        assertThat(all["total"].asInt()).isEqualTo(1)
        assertThat(ids(read("/api/v1/inbox/tasks", bob.session).json())).containsExactly(mine)
    }

    @Test
    fun `asks you to and from narrow the tasks, with a total of the same rows`() {
        val alice = person()
        val bob = person()
        val carol = person()
        val handedOn = submitted(alice, "Two approvers", approvers = arrayOf(bob, carol))
        val direct = submitted(alice, "Carol only", approvers = arrayOf(carol))
        val bobsTask = get(handedOn, bob.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$bobsTask/approve", bob.session)).hasStatusOk()

        val fromBob = query(carol, """{"from":"${bob.id}"}""").json()
        assertThat(ids(fromBob)).containsExactly(handedOn)
        assertThat(fromBob["total"].asInt()).isEqualTo(1)
        assertThat(ids(query(carol, """{"from":"${alice.id}"}""").json())).containsExactly(direct)
        assertThat(ids(query(carol, """{"from":"${UUID.randomUUID()}"}""").json())).isEmpty()
        assertThat(ids(query(carol, """{"actions":["APPROVE"]}""").json())).containsExactlyInAnyOrder(handedOn, direct)
        val opinions = query(carol, """{"actions":["GIVE_OPINION","ANSWER"]}""").json()
        assertThat(ids(opinions)).isEmpty()
        assertThat(opinions["total"].asInt()).isZero()
        assertThat(query(carol, """{"actions":["NONSENSE"]}""").errors()).containsExactly("actions[0]:INVALID")
    }

    private fun submitted(
        initiator: Person,
        subject: String,
        type: String? = null,
        rank: Int = 0,
        approvers: Array<Person>,
    ): String {
        val level = levels()[rank].id
        val typeId = type ?: generalType(initiator.session)
        val body = """{"subject":"$subject","typeId":"$typeId","classificationId":"$level"}"""
        val id = create(initiator.session, body).json()["id"].asString()
        uploadDocument(id, initiator.session)
        route(id, initiator, *approvers)
        assertThat(post("/api/v1/memos/$id/submit", initiator.session)).hasStatusOk()
        return id
    }

    private fun query(
        who: Person,
        body: String,
    ): MvcTestResult = post("/api/v1/inbox/tasks/query", who.session, body)

    private fun ids(page: JsonNode): List<String> = page["items"].toList().map { it["memo"]["id"].asString() }

    /** Sets the due time of [memo]'s open task (committed; the application role, as the timers write it). */
    private fun due(
        memo: String,
        at: String,
    ) {
        asUser(admin) {
            tenantDsl
                .current()
                .execute(
                    "update workflow_task set due_at = $at where state = 'OPEN' and instance_id = " +
                        "(select workflow_instance_id from memo where id = '$memo')",
                )
        }
    }

    /** A memo in review in tenant [tenantId] with an open task held by [holder], as MemoPerformanceIT seeds them. */
    private fun plantTask(
        tenantId: UUID,
        holder: UUID,
        subject: String,
    ) {
        val dsl = tenantDsl.current()
        val type = dsl.fetchValue("select id from memo_type where key = 'general'") as UUID
        val level = dsl.fetchValue("select id from authz_classification_level where rank = 0") as UUID
        val definition =
            dsl.fetchValue(
                "select v.id from workflow_definition_version v join workflow_definition d on d.id = v.definition_id " +
                    "where d.key = 'sequential-approval'",
            ) as UUID
        val memo = UUID.randomUUID()
        val instance = UUID.randomUUID()
        val round = UUID.randomUUID()
        val step = UUID.randomUUID()
        val task = UUID.randomUUID()
        dsl.execute(
            """
            insert into memo (id, tenant_id, reference, memo_type_id, subject, classification_id, classification_rank,
                              initiator_id, status, workflow_instance_id, current_round, created_at, updated_at)
            values ('$memo', '$tenantId', 'M-2026-99999', '$type', '$subject', '$level', 0, '$holder', 'IN_REVIEW', '$instance', 1,
                    now(), now())
            """,
        )
        dsl.execute(
            "insert into memo_participant (tenant_id, memo_id, user_id, kind, created_at) " +
                "values ('$tenantId', '$memo', '$holder', 'APPROVER', now())",
        )
        dsl.execute(
            """
            insert into workflow_instance (id, tenant_id, subject_type, subject_id, definition_version_id, initiator_id, status,
                                           current_round, current_step_id, current_assignees, created_at, updated_at)
            values ('$instance', '$tenantId', 'memo', '$memo', '$definition', '$holder', 'RUNNING', 1, '$step',
                    array['$holder'::uuid], now(), now())
            """,
        )
        dsl.execute(
            "insert into workflow_round (id, tenant_id, instance_id, number, outcome, started_by, started_at) " +
                "values ('$round', '$tenantId', '$instance', 1, 'OPEN', '$holder', now())",
        )
        dsl.execute(
            """
            insert into workflow_step (id, tenant_id, instance_id, round_id, ordinal, type, assignee_id, state, node_id, route_index)
            values ('$step', '$tenantId', '$instance', '$round', 1, 'APPROVE', '$holder', 'ACTIVE', 'route', 0)
            """,
        )
        dsl.execute(
            "insert into workflow_task (id, tenant_id, instance_id, step_id, assignee_id, state, created_at) " +
                "values ('$task', '$tenantId', '$instance', '$step', '$holder', 'OPEN', now())",
        )
    }
}
