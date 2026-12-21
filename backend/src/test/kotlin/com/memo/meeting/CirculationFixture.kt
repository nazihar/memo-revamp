package com.memo.meeting

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.forum.ForumRole
import com.memo.forum.OutcomeKind
import com.memo.forum.VotingPolicy
import com.memo.forum.internal.ForumTypeSettings
import com.memo.forum.internal.MemberEdit
import com.memo.forum.internal.MemberInput
import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.minutes.ReleaseFixture
import com.memo.minutes.internal.ReleasePass
import com.memo.minutes.internal.ReleaseTrigger
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.FreshFactor
import com.memo.testsupport.Person
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.sendJson
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.BallotRow
import com.memo.voting.internal.Ballots
import com.memo.voting.internal.CirculationSweep
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.VoteRow
import com.memo.voting.internal.VoteState
import com.memo.voting.internal.VoteStore
import com.memo.voting.internal.Votes
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.sql.DriverManager
import java.time.Duration
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Circulations of the Board Risk Committee of [ReleaseFixture] (Phase 5 E05, T6–T7): created through the meetings endpoint
 * with `kind` CIRCULATION, memos escalated and placed on them with a motion each (T7), sent out and withdrawn through their
 * endpoints, and voted on by its four voting members with a fresh second factor; the last ballot closes a vote, and the
 * last vote's close ends the circulation. The `minutes-release` job and the circulation sweep are run by hand.
 */
abstract class CirculationFixture : ReleaseFixture() {
    @Autowired lateinit var circulations: Circulations

    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var votes: Votes

    @Autowired lateinit var ballots: Ballots

    @Autowired lateinit var voteStore: VoteStore

    @BeforeEach
    fun sweepOff() {
        CirculationSweep.jobs = false
        // The Board committee preset's quorum asks a majority of those counted to be independent (T7 checks it).
        transactions.readInTenant(tenant.id) { memberStore.members(brc) }.forEach { seat ->
            asUser(admin) {
                members.edit(brc, seat.id, seat.version, MemberEdit(seat.voting, setOf("independent"), null, seat.termEndsOn, null))
            }
        }
    }

    @AfterEach
    fun sweepBack() {
        CirculationSweep.jobs = true
    }

    /** The committee's voting members. */
    fun voters(): List<Person> = listOf(chair, vice, director, colleague)

    /** Another independent voting member of the committee. */
    fun independent(): Person =
        person().also { p ->
            asUser(admin) { members.add(brc, MemberInput(userId = p.id, role = ForumRole.MEMBER, attributes = setOf("independent"))) }
        }

    /** Publishes the next version of the committee's type with [change] made to its settings (reviewed by [checker]). */
    fun publishSettings(change: (ForumTypeSettings) -> ForumTypeSettings) {
        val type = asUser(admin) { forums.get(brc) }.typeId
        val draft = asUser(admin) { typeVersions.newDraft(type) }
        val saved = asUser(admin) { typeVersions.replace(type, draft.number, draft.revision, change(draft.settings)) }
        asUser(admin) { typeVersions.submit(type, draft.number, saved.revision) }
        asUser(checker) { typeVersions.approve(type, draft.number, null) }
    }

    /** Publishes the next version of the committee's type with [change] made to its voting policy. */
    fun publishVoting(change: (VotingPolicy) -> VotingPolicy) = publishSettings { it.copy(voting = change(it.voting)) }

    /** Posts a circulation of the committee as [by]: a circular resolution due in a week, or [fields]. */
    fun createCirculation(
        by: Person = secretary,
        fields: String = """"form":"CIRCULAR_RESOLUTION","title":"$TITLE","deadline":"${deadline(DEADLINE_DAYS)}"""",
    ): MvcTestResult = post("/api/v1/forums/$brc/meetings", by.session, """{"kind":"CIRCULATION","timeZone":"$DHAKA",$fields}""")

    /** A time [days] from now on the committee's clock, to the minute. */
    fun deadline(days: Long): LocalDateTime = LocalDateTime.now(ZoneId.of(DHAKA)).plusDays(days).truncatedTo(ChronoUnit.MINUTES)

    /**
     * A draft circulation of [form] due in [days] with memos of [subjects] escalated and placed on it in that order (each
     * listing [interested] as having an interest), a motion prepared on each unless not [motions], the chair agreeing to it.
     */
    fun circulation(
        vararg subjects: String,
        motions: Boolean = true,
        form: String = "CIRCULAR_RESOLUTION",
        days: Long = DEADLINE_DAYS,
        interested: List<Person> = emptyList(),
    ): Pair<MeetingRow, List<Placed>> {
        val fields = """"form":"$form","title":"$TITLE","deadline":"${deadline(days)}""""
        val id = UUID.fromString(createCirculation(fields = fields).json()["id"].asString())
        asUser(secretary.account) { starts.start(id, AgendaOrigin.TEMPLATE, null) }
        val placed =
            subjects.map { s ->
                escalated(s, *interested.toTypedArray()).let { (memo, submission) ->
                    Placed(s, memo, submission, place(row(id), submission))
                }
            }
        if (motions) placed.forEach { prepare(id, it) }
        asUser(chair.account) { chairing.agree(id, version(row(id)), false, null) }
        return row(id) to placed
    }

    /** The secretary's motion on [p] of the draft circulation [id]: that its subject be approved. */
    fun prepare(
        id: UUID,
        p: Placed,
    ): VoteRow =
        asUser(secretary.account) { votes.prepare(id, p.item, MotionInput("That ${p.subject} be approved.", OutcomeKind.APPROVED)) }

    fun circulate(
        c: MeetingRow,
        body: String = "{}",
        by: Person = secretary,
    ): MvcTestResult = change("circulate", c, body, by)

    fun withdraw(
        c: MeetingRow,
        by: Person = secretary,
    ): MvcTestResult = change("withdraw", c, """{"reason":"Superseded by a special meeting"}""", by)

    /** POSTs [action] on [c] at its current version. */
    fun change(
        action: String,
        c: MeetingRow,
        body: String,
        by: Person = secretary,
    ): MvcTestResult =
        mvc.sendJson(
            HttpMethod.POST,
            tenant,
            "/api/v1/meetings/${c.id}/$action",
            by.session,
            body,
            mapOf("If-Match" to "\"${row(c.id).version}\"", "Idempotency-Key" to UUID.randomUUID().toString()),
        )

    fun row(id: UUID): MeetingRow = transactions.readInTenant(tenant.id) { checkNotNull(meetingStore.find(id)) }

    /** The vote on [p] of [c]. */
    fun voteOn(
        c: MeetingRow,
        p: Placed,
    ): VoteRow = transactions.readInTenant(tenant.id) { voteStore.ofMeetings(listOf(c.id)).single { it.itemId == p.item } }

    /** [person]'s ballot of [choice] on [voteId], their second factor fresh. */
    fun ballot(
        person: Person,
        voteId: UUID,
        choice: BallotChoice = BallotChoice.FOR,
    ): BallotRow =
        FreshFactor.signedIn(tenant.id.value, person.id, Duration.ZERO) { asUser(person.account) { ballots.cast(voteId, choice) } }

    /** Every voting member votes FOR on [p] of [c]: the last ballot closes its vote, CARRIED. */
    fun decide(
        c: MeetingRow,
        p: Placed,
    ) {
        val vote = voteOn(c, p)
        voters().forEach { ballot(it, vote.id) }
        check(transactions.readInTenant(tenant.id) { voteStore.find(vote.id) }?.state == VoteState.CLOSED) { "not closed" }
    }

    /**
     * Every voting member votes FOR on each vote of [c] still open: the last close ends it; then the release job runs as
     * db-scheduler runs it.
     */
    fun ended(c: MeetingRow): ReleasePass {
        transactions
            .readInTenant(tenant.id) { voteStore.ofMeetings(listOf(c.id), listOf(VoteState.OPEN)) }
            .forEach { vote -> voters().forEach { ballot(it, vote.id) } }
        check(row(c.id).status == MeetingStatus.HELD) { "the circulation did not end: ${row(c.id).status}" }
        val pass = job(c.id, ReleaseTrigger.HELD)
        check(pass.failed.isEmpty()) { "release failed: ${pass.failed}" }
        TenantContext.call(tenant.id) { ActorContext.asSystem("minutes-release") { minutesRelease.closeCirculation(c.id) } }
        return pass
    }

    /**
     * [voteId]'s deadline a minute ago, as the table's owner with its guard trigger off for that one transaction (on again
     * before it commits, so no other session sees it off): the deadline passed, the sweep not yet run.
     */
    fun pastDeadline(voteId: UUID) =
        DriverManager.getConnection(TestDatabase.jdbcUrl, "memo_migrator", TestDatabase.migratorPassword).use { conn ->
            conn.autoCommit = false
            conn.createStatement().use { it.execute("alter table voting_vote disable trigger voting_vote_guard") }
            conn.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.toString())
                it.execute()
            }
            val updated =
                conn.prepareStatement("update voting_vote set deadline_at = now() - interval '1 minute' where id = ?").use {
                    it.setObject(1, voteId)
                    it.executeUpdate()
                }
            check(updated == 1) { "no deadline moved" }
            conn.createStatement().use { it.execute("alter table voting_vote enable trigger voting_vote_guard") }
            conn.commit()
        }

    /** How many rows of [table] belong to [meetingId]. */
    fun rowsOf(
        table: String,
        meetingId: UUID,
    ): Long = AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from $table where meeting_id = ?", meetingId) }

    /** The 409 reason of a refused answer. */
    fun MvcTestResult.reason(): String? = json()["reason"]?.asString()

    companion object {
        const val TITLE = "Circular resolutions of December"
        const val DHAKA = "Asia/Dhaka"
        const val DEADLINE_DAYS = 7L
        const val CREDIT = "Credit facility for Meghna Cement"
        const val LIQUIDITY = "Revised liquidity policy"
    }
}
