package com.memo.demo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.demo.DemoMeetingSeeder.Companion.BOARD_MEMBER
import com.memo.demo.DemoMeetingSeeder.Companion.DIRECTOR
import com.memo.demo.DemoMeetingSeeder.Companion.FOR_DECISION
import com.memo.demo.DemoMeetingSeeder.Companion.SECRETARY
import com.memo.demo.DemoMeetingSeeder.Companion.ZONE
import com.memo.forum.SubmissionPurpose
import com.memo.identity.SessionSeeding
import com.memo.meeting.AgendaSeeding
import com.memo.meeting.AttendanceEventKind
import com.memo.meeting.AttendanceMode
import com.memo.meeting.AttendanceSeeding
import com.memo.meeting.CirculationForm
import com.memo.meeting.DeclarationIntent
import com.memo.meeting.DeclarationSeeding
import com.memo.meeting.MeetingSeeding
import com.memo.meeting.MeetingStatus
import com.memo.meeting.RulingOutcome
import com.memo.meeting.SeedItem
import com.memo.voting.SeedChoice
import com.memo.voting.VotingSeeding
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Phase 5 E05 T10 demo data, for [DemoMeetingSeeder]:
 *  - the Board Risk Committee's "Special meeting, limits and remuneration", held on the day of seeding (it started an hour
 *    before and ended when the seeder ended it), with three votes: an open ballot carried with Demo Director's dissent, a
 *    secret ballot carried (counts only; the committee type allows secret ballots since this seed), and an open ballot
 *    carried while Demo Director stayed for the discussion without voting (declared, the chair ruled "stay but do not
 *    vote");
 *  - the Board of Directors' three circulations out for votes, a week to the deadline: a circular resolution, a written
 *    consent and an approval, each with one ballot in (Demo Board Member's), the rest waiting.
 * Through the same services as the API, as the people who would act; each ballot with a fresh second factor, as a person
 * confirming a code ([SessionSeeding]). The demo has no second director (the plan's `director2@`): Demo Director stays
 * without voting here (E05 T10 log).
 *
 * Fills gaps (review S3, N9): the special meeting and each circulation are seeded in one transaction each, so a step that
 * fails (a committee type left with a version open, so no secret ballot or written consent) leaves nothing behind and the
 * next run seeds it whole; the special meeting is looked up by title, and a circulation is seeded again, a week from that
 * run, whenever none with its title is out for votes (the last one's deadline passed).
 */
@Component
class DemoVotingSeeder(
    private val meetings: MeetingSeeding,
    private val agendas: AgendaSeeding,
    private val declarations: DeclarationSeeding,
    private val attendance: AttendanceSeeding,
    private val votes: VotingSeeding,
    private val e05: DemoMeetingAttendanceSeeder,
    private val transactions: TenantTransactions,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    fun seed(
        ids: Map<String, UUID>,
        risk: UUID,
        board: UUID,
    ) {
        val secretary = ids.getValue(SECRETARY)
        if (asUser(secretary) { meetings.find(risk, SPECIAL_TITLE) } == null) whole("the special meeting") { special(ids, risk) }
        CIRCULATIONS.forEach { c ->
            val statuses = asUser(secretary) { meetings.statuses(board, c.title) }
            if (MeetingStatus.SCHEDULED !in statuses) whole("the circulation \"${c.title}\"") { circulation(ids, board, c) }
        }
    }

    /**
     * [step] in one tenant transaction (each service call inside joins it): it is seeded whole or not at all, and the next
     * run tries again. A failure is logged as an error and the other steps go on.
     */
    @Suppress("TooGenericExceptionCaught")
    private fun whole(
        what: String,
        step: () -> Unit,
    ) {
        try {
            transactions.inTenant(DemoTenant.ID, step)
        } catch (e: RuntimeException) {
            log.error("Demo voting: {} not seeded, nothing of it kept; the next run tries again", what, e)
        }
    }

    /** The risk committee's special meeting, held today with its three votes (see the class). */
    private fun special(
        ids: Map<String, UUID>,
        risk: UUID,
    ) {
        val secretary = ids.getValue(SECRETARY)
        val chair = ids.getValue(BOARD_MEMBER)
        val director = ids.getValue(DIRECTOR)
        val chairman = e05.seatHolder(secretary, risk, "BOD")
        if (chairman == null) {
            log.warn("Demo voting: no Chairman on the risk committee, the special meeting is not seeded")
            return
        }
        val start = LocalDateTime.now(clock.withZone(ZONE)).truncatedTo(ChronoUnit.MINUTES).minusHours(1)
        val meeting =
            asUser(secretary) {
                val id = meetings.create(risk, SPECIAL_TITLE, start, start.plusHours(2), ZONE.id, ROOM)
                ITEMS.forEach { (title, sought) ->
                    agendas.item(id, SeedItem(FOR_DECISION, title, SubmissionPurpose.DECISION, minutes = 20, resolutionSought = sought))
                }
                agendas.agreedOnBehalf(id, "By email on ${start.toLocalDate()}")
                meetings.schedule(id)
                agendas.publish(id, null)
                id
            }
        val item = { title: String -> checkNotNull(asUser(secretary) { declarations.item(meeting, title) }) { "item $title" } }
        // Demo Director stays for the liquidity plan's discussion but does not vote; the chair rules so before the meeting.
        val declared =
            asUser(director) { declarations.declare(meeting, item(LIQUIDITY), LIQUIDITY_INTEREST, DeclarationIntent.STAY_NO_VOTE) }
        asUser(chair) { declarations.rule(meeting, declared, RulingOutcome.STAY_NO_VOTE) }

        val at = { minutes: Long -> start.plusMinutes(minutes).atZone(ZONE).toInstant() }
        asUser(secretary) {
            attendance.start(meeting)
            listOf(secretary, chair, chairman, director).forEachIndexed { i, user ->
                attendance.record(meeting, user, AttendanceEventKind.ARRIVED, at(i.toLong() - ARRIVALS), AttendanceMode.IN_PERSON)
            }
        }
        val voters = listOf(chair, chairman, director)
        vote(ids, meeting, item(EXPOSURE), at(EXPOSURE_AT), EXPOSURE_MOTION, false, voters.zip(DISSENT).toMap())
        vote(ids, meeting, item(REMUNERATION), at(REMUNERATION_AT), REMUNERATION_MOTION, true, voters.zip(SECRET).toMap())
        vote(
            ids,
            meeting,
            item(LIQUIDITY),
            at(LIQUIDITY_AT),
            LIQUIDITY_MOTION,
            false,
            mapOf(
                chair to SeedChoice.FOR,
                chairman to SeedChoice.FOR,
            ),
        )
        asUser(secretary) { attendance.end(meeting) }
        log.info("Demo voting: the risk committee's special meeting held with three votes")
    }

    /** [itemId] in progress from [at]; a vote prepared, opened, cast by [ballots] and closed by the secretary. */
    @Suppress("LongParameterList")
    private fun vote(
        ids: Map<String, UUID>,
        meeting: UUID,
        itemId: UUID,
        at: Instant,
        motion: String,
        secret: Boolean,
        ballots: Map<UUID, SeedChoice>,
    ) {
        val secretary = ids.getValue(SECRETARY)
        val vote =
            asUser(secretary) {
                attendance.progress(meeting, itemId, at)
                votes.prepare(meeting, itemId, motion, secret).also { votes.open(it) }
            }
        ballots.forEach { (user, choice) -> asFresh(user) { votes.cast(vote, choice) } }
        asUser(secretary) { votes.close(vote) }
    }

    /** A board circulation of [c], out for votes with Demo Board Member's ballot in. */
    private fun circulation(
        ids: Map<String, UUID>,
        board: UUID,
        c: Circulation,
    ) {
        val secretary = ids.getValue(SECRETARY)
        val deadline =
            LocalDateTime
                .now(clock.withZone(ZONE))
                .toLocalDate()
                .plusDays(DEADLINE_DAYS)
                .atTime(DEADLINE_TIME)
        val id =
            asUser(secretary) {
                val id = meetings.createCirculation(board, c.form, c.title, deadline, ZONE.id)
                agendas.item(id, SeedItem(FOR_RESOLUTION, c.item, SubmissionPurpose.DECISION, resolutionSought = c.motion))
                val item = checkNotNull(declarations.item(id, c.item)) { "item ${c.item}" }
                votes.prepare(id, item, c.motion)
                agendas.agreedOnBehalf(id, "By email on ${deadline.toLocalDate().minusDays(DEADLINE_DAYS)}")
                meetings.circulate(id)
                id
            }
        val item = checkNotNull(asUser(secretary) { declarations.item(id, c.item) }) { "item ${c.item}" }
        val vote = checkNotNull(asUser(secretary) { votes.voteOn(id, item) }) { "vote on ${c.item}" }
        asFresh(ids.getValue(BOARD_MEMBER)) { votes.cast(vote, SeedChoice.FOR) }
        log.info("Demo voting: the board's circulation \"{}\" out for votes", c.title)
    }

    private fun <T> asUser(
        user: UUID,
        block: () -> T,
    ): T = ActorContext.call(ActorScope(Actor.User(user), null)) { TenantContext.call(DemoTenant.ID, block) }

    /** As [user] who has just confirmed a code: a ballot's step-up. */
    private fun <T> asFresh(
        user: UUID,
        block: () -> T,
    ): T = SessionSeeding.freshlySignedIn(DemoTenant.ID.value, user, clock) { asUser(user, block) }

    /** A board circulation the demo has. */
    data class Circulation(
        val form: CirculationForm,
        val title: String,
        val item: String,
        val motion: String,
    )

    companion object {
        const val SPECIAL_TITLE = "Special meeting, limits and remuneration"
        const val EXPOSURE = "Single-borrower limit, Jamuna Cement"
        const val REMUNERATION = "Chief Risk Officer's remuneration"
        const val LIQUIDITY = "Liquidity contingency funding plan"
        const val EXPOSURE_MOTION = "That the committee approves an exposure of BDT 900 million to Jamuna Cement Ltd for a year."
        const val REMUNERATION_MOTION = "That the committee approves the Chief Risk Officer's remuneration for 2027."
        const val LIQUIDITY_MOTION = "That the committee approves the liquidity contingency funding plan."
        const val LIQUIDITY_INTEREST = "I sit on the board of a bank named in the plan as a provider of standby funding."
        const val CIRCULAR_TITLE = "Circular resolution: interim dividend"
        const val CONSENT_TITLE = "Written consent: statutory auditors"
        const val APPROVAL_TITLE = "Approval: annual report timetable"

        val ITEMS =
            listOf(
                EXPOSURE to "That the committee approves the exposure above the single-borrower limit.",
                REMUNERATION to "That the committee approves the remuneration package.",
                LIQUIDITY to "That the committee approves the plan.",
            )

        val CIRCULATIONS =
            listOf(
                Circulation(
                    CirculationForm.CIRCULAR_RESOLUTION,
                    CIRCULAR_TITLE,
                    "Interim dividend of 10 per cent",
                    "That the board declares an interim cash dividend of 10 per cent for 2026.",
                ),
                Circulation(
                    CirculationForm.WRITTEN_CONSENT,
                    CONSENT_TITLE,
                    "Reappointment of the statutory auditors",
                    "That the board consents to recommend the reappointment of the statutory auditors for 2027.",
                ),
                Circulation(
                    CirculationForm.APPROVAL,
                    APPROVAL_TITLE,
                    "Annual report timetable",
                    "That the board approves the timetable for the 2026 annual report.",
                ),
            )

        private const val ROOM = "Board Room, Level 12, Head Office"

        /** The one section a circulation's agenda starts with. */
        private const val FOR_RESOLUTION = "For resolution"

        /** The arrivals from four minutes before the start; then the three items, twenty minutes apart. */
        private const val ARRIVALS = 4L
        private const val EXPOSURE_AT = 5L
        private const val REMUNERATION_AT = 25L
        private const val LIQUIDITY_AT = 45L
        private val DISSENT = listOf(SeedChoice.FOR, SeedChoice.FOR, SeedChoice.AGAINST)
        private val SECRET = listOf(SeedChoice.FOR, SeedChoice.FOR, SeedChoice.AGAINST)
        private const val DEADLINE_DAYS = 7L
        private val DEADLINE_TIME: LocalTime = LocalTime.of(17, 0)
    }
}
