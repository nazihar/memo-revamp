package com.memo.forum

import com.memo.common.authz.AccessAdministration
import com.memo.common.authz.BuiltInRole
import com.memo.common.authz.ForbiddenException
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.demo.DemoForumSeeder
import com.memo.demo.DemoTenant
import com.memo.demo.DemoTenantSeeder
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.identity.MfaSeeding
import com.memo.identity.operator.OperatorMfa
import com.memo.org.OrgDirectory
import com.memo.org.OrgSeeding
import com.memo.org.internal.Assignments
import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgUnits
import com.memo.org.internal.Period
import com.memo.org.internal.Positions
import com.memo.testsupport.Audit
import com.memo.testsupport.Latency
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.SqlRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.onHost
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.core.env.Environment
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.LocalDate
import java.util.UUID

/**
 * Director mode over HTTP (test plan E08 T2 `DirectorModeIT`, design §1–§5): the default per person (a chair with nothing
 * else, a chair holding a position, a secretary, an auditor, an alternate, a position's seat, someone without a seat, and
 * the demo people as the plan names them); every transition of design §1.3, each audited once and the same choice again
 * not at all; ON refused without a seat; an unknown choice; ON after the last seat ended; anonymous, no CSRF token, no
 * route for another person; and the read within its statement and time budget.
 */
class DirectorModeIT : MemoIntegrationTest() {
    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    @Autowired lateinit var org: OrgDirectory

    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    @Autowired lateinit var positions: Positions

    @Autowired lateinit var assignments: Assignments

    @Autowired lateinit var access: AccessAdministration

    @Autowired lateinit var modes: DirectorModes

    @Autowired lateinit var sql: SqlRecorder

    @Autowired lateinit var environment: Environment

    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var orgSeeding: OrgSeeding

    @Autowired lateinit var operators: OperatorMfa

    @Autowired lateinit var demoForums: DemoForumSeeder

    @Autowired lateinit var limiter: RateLimiter

    private lateinit var type: UUID
    private lateinit var today: LocalDate

    @BeforeEach
    fun committee() {
        type = asUser(admin) { forumTypes.create("BC", "Board committee", ForumTypePreset.BOARD_COMMITTEE, publish = true) }.type.id
        today = asUser(admin) { org.today() }
    }

    /** A committee of its own: one chair each, and nobody else's seats. */
    private fun aCommittee(): UUID {
        val n = UUID.randomUUID().toString().take(8)
        return asUser(admin) { forums.create(ForumInput("c-$n", "C${(1000..9999).random()}", "Committee $n", "C $n", type)) }.id
    }

    private fun seated(
        role: ForumRole,
        person: Person = person(),
        startsOn: LocalDate = today.minusDays(30),
    ): Person {
        asUser(admin) { members.add(aCommittee(), MemberInput(userId = person.id, role = role, startsOn = startsOn)) }
        return person
    }

    /** A position [holder] holds over [period] (today by default). */
    private fun position(
        holder: Person,
        period: Period = Period(today.minusDays(30), null),
    ): UUID =
        asUser(admin) {
            val entity = entities.create("Bank ${UUID.randomUUID().toString().take(6)}", null, null, period.from)
            val unit = units.createUnit(entity.id, null, "U${(100..999).random()}", "Treasury", period.from)
            val p = positions.create(unit.id, null, "Head of Treasury", false, period.from)
            assignments.assign(p.id, holder.id, period)
            p.id
        }

    private fun read(person: Person): MvcTestResult = read(URI, person.session)

    private fun choose(
        person: Person,
        choice: String,
    ): MvcTestResult = mvc.sendJson(HttpMethod.PUT, tenant, URI, person.session, """{"choice":"$choice"}""")

    /** `choice:on:available:byDefault` of [result]. */
    private fun mode(result: MvcTestResult): String {
        assertThat(result).hasStatusOk()
        assertThat(result.response.getHeader("Cache-Control")).contains("no-store")
        val body = result.json()
        return listOf("choice", "on", "available", "byDefault").joinToString(":") { body[it].asString() }
    }

    private fun changes(person: Person) =
        Audit.entries(tenant.id).filter { it.action == DirectorModes.AUDIT_ACTION && it.objectId == person.id.toString() }

    @Test
    fun `the default follows the seats, the position and the grants`() {
        val chair = seated(ForumRole.CHAIR)
        assertThat(mode(read(chair))).isEqualTo("AUTO:true:true:true")

        val executive = seated(ForumRole.CHAIR)
        position(executive)
        assertThat(mode(read(executive))).isEqualTo("AUTO:false:true:false")

        val secretary = seated(ForumRole.SECRETARY)
        assertThat(mode(read(secretary))).isEqualTo("AUTO:false:true:false")

        val auditor = seated(ForumRole.MEMBER)
        asUser(admin) { access.grantBuiltIn(auditor.id, BuiltInRole.AUDITOR) }
        assertThat(mode(read(auditor))).isEqualTo("AUTO:false:true:false")

        val outsider = person()
        assertThat(mode(read(outsider))).isEqualTo("AUTO:false:false:false")

        // A position held only in the past does not count; an invitee may choose but is not put in director mode.
        val former = seated(ForumRole.MEMBER)
        position(former, Period(today.minusDays(60), today.minusDays(30)))
        assertThat(mode(read(former))).isEqualTo("AUTO:true:true:true")
        assertThat(mode(read(seated(ForumRole.STANDING_INVITEE)))).isEqualTo("AUTO:false:true:false")

        // The alternate on a member's seat sits; a seat that starts tomorrow does not count yet.
        val alternate = person()
        val stoodIn = MemberInput(userId = person().id, role = ForumRole.MEMBER, alternateUserId = alternate.id)
        asUser(admin) { members.add(aCommittee(), stoodIn) }
        assertThat(mode(read(alternate))).isEqualTo("AUTO:true:true:true")
        assertThat(mode(read(seated(ForumRole.MEMBER, startsOn = today.plusDays(1))))).isEqualTo("AUTO:false:false:false")

        // A position's seat: available to its holder, who holds a position and so keeps the full app by default.
        val holder = person()
        val seat = position(holder)
        asUser(admin) { members.add(aCommittee(), MemberInput(positionId = seat, role = ForumRole.MEMBER)) }
        assertThat(mode(read(holder))).isEqualTo("AUTO:false:true:false")
    }

    @Test
    fun `every transition is audited once, and the same choice again changes nothing`() {
        val executive = seated(ForumRole.CHAIR)
        position(executive)
        val steps =
            listOf(
                "ON" to "ON:true:true:false",
                "OFF" to "OFF:false:true:false",
                "ON" to "ON:true:true:false",
                "AUTO" to "AUTO:false:true:false",
                "OFF" to "OFF:false:true:false",
                "AUTO" to "AUTO:false:true:false",
            )
        var from = "AUTO"
        for ((to, expected) in steps) {
            val before = changes(executive).size
            assertThat(mode(choose(executive, to))).describedAs("$from -> $to").isEqualTo(expected)
            assertThat(mode(read(executive))).isEqualTo(expected)
            val audited = changes(executive)
            assertThat(audited).describedAs("$from -> $to").hasSize(before + 1)
            assertThat(audited.last().actorId).isEqualTo(executive.id.toString())
            assertThat(audited.last().objectType).isEqualTo(DirectorModes.OBJECT_TYPE)
            assertThat(audited.last().canonical).contains("\"from\":\"$from\"").contains("\"to\":\"$to\"")
            // Double submit: the same choice again answers the same and audits nothing.
            assertThat(mode(choose(executive, to))).isEqualTo(expected)
            assertThat(changes(executive)).hasSize(before + 1)
            from = to
        }
        // AUTO with no row: nothing written, nothing audited.
        val chair = seated(ForumRole.CHAIR)
        assertThat(mode(choose(chair, "AUTO"))).isEqualTo("AUTO:true:true:true")
        assertThat(changes(chair)).isEmpty()
        Audit.assertChainValid(tenant.id)
    }

    @Test
    fun `ON without a seat in office is refused, and an unknown choice too`() {
        val outsider = person()
        val refused = choose(outsider, "ON")
        assertThat(refused).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
        assertThat(refused.errors()).containsExactly("choice:NOT_AVAILABLE")
        assertThat(mode(read(outsider))).isEqualTo("AUTO:false:false:false")
        assertThat(changes(outsider)).isEmpty()
        // The full app may always be chosen.
        assertThat(mode(choose(outsider, "OFF"))).isEqualTo("OFF:false:false:false")

        val member = seated(ForumRole.MEMBER)
        for (body in listOf("""{"choice":"MAYBE"}""", """{"choice":null}""", "{}")) {
            val unknown = mvc.sendJson(HttpMethod.PUT, tenant, URI, member.session, body)
            assertThat(unknown).describedAs(body).hasStatus(HttpStatus.UNPROCESSABLE_CONTENT)
            assertThat(unknown.errors()).describedAs(body).containsExactly("choice:INVALID")
            // The value is never echoed.
            assertThat(unknown.response.contentAsString).doesNotContain("MAYBE")
        }
        assertThat(changes(member)).isEmpty()
    }

    @Test
    fun `ON after the last seat ended resolves off`() {
        val director = seated(ForumRole.MEMBER)
        assertThat(mode(choose(director, "ON"))).isEqualTo("ON:true:true:true")
        // Ended yesterday, set as the schema owner inside the tenant (RLS is forced for the owner too), committed.
        OwnerJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            c.prepareStatement("update forum_member set ended_on = ?, end_reason = 'RESIGNED' where user_id = ?").use {
                it.setObject(1, today.minusDays(1))
                it.setObject(2, director.id)
                assertThat(it.executeUpdate()).isEqualTo(1)
            }
            c.commit()
        }
        assertThat(mode(read(director))).isEqualTo("ON:false:false:false")
    }

    @Test
    fun `anonymous is 401, a write without the CSRF token 403, and there is no route for another person`() {
        val member = seated(ForumRole.MEMBER)
        assertThat(
            mvc
                .get()
                .uri(URI)
                .with(onHost(tenant.slug))
                .exchange(),
        ).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(mvc.sendJson(HttpMethod.PUT, tenant, URI, null, """{"choice":"ON"}""")).hasStatus(HttpStatus.UNAUTHORIZED)
        val noCsrf =
            mvc
                .put()
                .uri(URI)
                .with(onHost(tenant.slug))
                .cookie(member.session)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""{"choice":"OFF"}""")
                .exchange()
        assertThat(noCsrf).hasStatus(HttpStatus.FORBIDDEN)
        val other = seated(ForumRole.MEMBER)
        val elsewhere =
            mvc.sendJson(HttpMethod.PUT, tenant, "/api/v1/users/${other.id}/director-mode", member.session, """{"choice":"OFF"}""")
        assertThat(elsewhere.response.status).isIn(404, 405)
        assertThat(mode(read(other))).isEqualTo("AUTO:true:true:true")
        assertThat(changes(member) + changes(other)).isEmpty()
    }

    @Test
    fun `changes are limited per person, and one past the limit is 429 without a change`() {
        val member = seated(ForumRole.MEMBER)
        assertThat(choose(member, "OFF")).hasStatusOk()
        // The rest of the person's bucket (30 a minute, refilled smoothly), taken at once so the refill cannot race it.
        val subject = "${tenant.id}:${member.id}"
        repeat(RateLimit.DIRECTOR_MODE_WRITE_PER_USER.capacity.toInt()) {
            runCatching { limiter.consume(RateLimit.DIRECTOR_MODE_WRITE_PER_USER, subject) }
        }
        val refused = choose(member, "ON")
        assertThat(refused).hasStatus(HttpStatus.TOO_MANY_REQUESTS)
        assertThat(refused.response.getHeader("Retry-After")).isNotNull()
        assertThat(mode(read(member))).isEqualTo("OFF:false:true:true")
        assertThat(changes(member)).hasSize(1)
    }

    @Test
    fun `an actor that is not a person is refused as forbidden, not as a server error`() {
        val refused =
            runCatching {
                ActorContext.asSystem("test") { TenantContext.call(tenant.id) { transactions.readInTenant(tenant.id) { modes.resolve() } } }
            }.exceptionOrNull()
        assertThat(refused).isInstanceOf(ForbiddenException::class.java)
    }

    @Test
    fun `the read runs in at most five statements and well under 50 ms`() {
        val executive = seated(ForumRole.CHAIR)
        position(executive)
        asUser(executive.account) { modes.choose(DirectorModeChoice.ON) }
        asUser(executive.account) { modes.resolve() }
        val (mode, statements) = sql.record { asUser(executive.account) { modes.resolve() } }
        println("DirectorModeIT statements (${statements.size}):\n${statements.joinToString("\n") { it.take(200) }}")
        assertThat(mode.on).isTrue()
        assertThat(statements.size).isLessThanOrEqualTo(MAX_STATEMENTS)
        val p95 = Latency.p95(warmUp = 5, runs = 20) { assertThat(read(executive)).hasStatusOk() }
        assertThat(p95).isLessThan(BUDGET_MS)
    }

    @Test
    fun `the demo people resolve as the plan says`() {
        DemoTenantSeeder(
            registry,
            settings,
            transactions,
            environment,
            accounts,
            aPassword(),
            mfaSeeding,
            "",
            access,
            orgSeeding,
            operators,
        ).seed()
        demoForums.seed()
        val expected =
            mapOf(
                // BRC and BAC chair, a board member; no position, no role.
                DemoForumSeeder.BOARD_MEMBER to DirectorMode(DirectorModeChoice.AUTO, on = true, available = true, byDefault = true),
                // MCC chair holding the CEO position.
                DemoForumSeeder.DIRECTOR to DirectorMode(DirectorModeChoice.AUTO, on = false, available = true, byDefault = false),
                DemoForumSeeder.SECRETARY to DirectorMode(DirectorModeChoice.AUTO, on = false, available = true, byDefault = false),
                // The admin holds the head of IT's position, whose holder sits on the ExCo: available, never by default.
                DemoForumSeeder.ADMIN to DirectorMode(DirectorModeChoice.AUTO, on = false, available = true, byDefault = false),
                // No committee seat: director mode is not offered.
                "user@demo.example" to DirectorMode(DirectorModeChoice.AUTO, on = false, available = false, byDefault = false),
                "orgadmin@demo.example" to DirectorMode(DirectorModeChoice.AUTO, on = false, available = false, byDefault = false),
            )
        val actual =
            expected.keys.associateWith { email ->
                val id = ActorContext.asSystem("test") { transactions.inTenant(DemoTenant.ID) { accounts.findByEmail(email)!!.id.value } }
                ActorContext.call(ActorScope(Actor.User(id), null)) {
                    TenantContext.call(DemoTenant.ID) { transactions.readInTenant(DemoTenant.ID) { modes.resolve() } }
                }
            }
        assertThat(actual).isEqualTo(expected)
    }

    private companion object {
        const val URI = "/api/v1/me/director-mode"
        const val MAX_STATEMENTS = 5
        const val BUDGET_MS = 50L
    }
}
