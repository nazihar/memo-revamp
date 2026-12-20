package com.memo.meeting

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.forum.OutcomeKind
import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.minutes.ReleaseFixture
import com.memo.minutes.internal.DecisionRow
import com.memo.minutes.internal.DecisionStore
import com.memo.minutes.internal.EntryRow
import com.memo.minutes.internal.ReleasePass
import com.memo.minutes.internal.ReleaseTrigger
import com.memo.minutes.internal.VoteMode
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Person
import com.memo.testsupport.sendJson
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Circulations of the Board Risk Committee of [ReleaseFixture] (Phase 5 E05, T6): created through the meetings endpoint
 * with `kind` CIRCULATION, memos escalated and placed on them, sent out and withdrawn through their endpoints. T7's votes
 * do not exist yet, so a circulation's decisions are planted as its votes would record them, and the system ends it as T7
 * will when its last vote closes; the `minutes-release` job is run by hand.
 */
abstract class CirculationFixture : ReleaseFixture() {
    @Autowired lateinit var circulations: Circulations

    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var decisionStore: DecisionStore

    /** Posts a circulation of the committee as [by]: a circular resolution due in a week, or [fields]. */
    fun createCirculation(
        by: Person = secretary,
        fields: String = """"form":"CIRCULAR_RESOLUTION","title":"$TITLE","deadline":"${deadline(DEADLINE_DAYS)}"""",
    ): MvcTestResult = post("/api/v1/forums/$brc/meetings", by.session, """{"kind":"CIRCULATION","timeZone":"$DHAKA",$fields}""")

    /** A time [days] from now on the committee's clock, to the minute. */
    fun deadline(days: Long): LocalDateTime = LocalDateTime.now(ZoneId.of(DHAKA)).plusDays(days).truncatedTo(ChronoUnit.MINUTES)

    /** A draft circulation with memos of [subjects] escalated and placed on it in that order, the chair agreeing to it. */
    fun circulation(vararg subjects: String): Pair<MeetingRow, List<Placed>> {
        val id = UUID.fromString(createCirculation().json()["id"].asString())
        asUser(secretary.account) { starts.start(id, AgendaOrigin.TEMPLATE, null) }
        val placed =
            subjects.map { s ->
                escalated(s).let { (memo, submission) -> Placed(s, memo, submission, place(row(id), submission)) }
            }
        asUser(chair.account) { chairing.agree(id, version(row(id)), false, null) }
        return row(id) to placed
    }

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

    /** The system ends [c] (T7 will, when its last vote closes), then the release job runs as db-scheduler runs it. */
    fun ended(c: MeetingRow): ReleasePass {
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("voting") { transactions.inTenant(tenant.id) { circulations.end(c.id) } }
        }
        val pass = job(c.id, ReleaseTrigger.HELD)
        check(pass.failed.isEmpty()) { "release failed: ${pass.failed}" }
        TenantContext.call(tenant.id) { ActorContext.asSystem("minutes-release") { minutesRelease.closeCirculation(c.id) } }
        return pass
    }

    /** A resolution APPROVED on [p] of [c] at [decidedAt], as its vote would record it (no snapshot of a room). */
    fun planted(
        c: MeetingRow,
        p: Placed,
        decidedAt: Instant = Instant.now().truncatedTo(ChronoUnit.MICROS),
    ): UUID {
        val id = UUID.randomUUID()
        val head = DecisionRow(id, c.id, p.item, brc, p.submission, p.memo, 1, null, null, null, 0)
        val entry =
            EntryRow(
                decisionId = id,
                seq = 1,
                outcomeKind = OutcomeKind.APPROVED,
                outcomeLabel = "Approved",
                resolution = true,
                text = "It was RESOLVED by circulation that ${p.subject} be approved.",
                conditions = emptyList(),
                validUntil = null,
                deferTo = null,
                referToForumId = null,
                referReason = null,
                voteMode = VoteMode.VOTE,
                votesFor = 4,
                votesAgainst = 0,
                votesAbstain = 0,
                dissent = emptyList(),
                abstentions = emptyList(),
                tookNoPart = emptyList(),
                snapshotId = UUID.randomUUID(),
                ratificationRequired = false,
                ratifiesDecisionId = null,
                decidedAt = decidedAt,
                consentBatchId = null,
                correction = false,
                reason = null,
                recordedBy = secretary.id,
                recordedAt = decidedAt,
            )
        transactions.inTenant(tenant.id) { check(decisionStore.insert(head, entry)) }
        return id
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
