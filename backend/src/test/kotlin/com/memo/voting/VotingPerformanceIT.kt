package com.memo.voting

import com.memo.common.tenant.TenantContext
import com.memo.forum.OutcomeKind
import com.memo.forum.SecretBallot
import com.memo.forum.VotingPolicy
import com.memo.forum.internal.ForumTypeLifecycle
import com.memo.meeting.AttendanceMode
import com.memo.meeting.MeetingVolume
import com.memo.meeting.MeetingVolumeIT
import com.memo.meeting.MeetingVolumeSupport
import com.memo.meeting.internal.AgendaNoticeScheduler
import com.memo.meeting.internal.MeetingLifecycle
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.attendance.Attendance
import com.memo.meeting.internal.invite.InvitationScheduler
import com.memo.minutes.internal.MinutesJobs
import com.memo.minutes.internal.MinutesReleaseScheduler
import com.memo.testsupport.FreshFactor
import com.memo.testsupport.Latency
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.voting.internal.BallotChoice
import com.memo.voting.internal.Ballots
import com.memo.voting.internal.CirculationSweep
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.SweepPass
import com.memo.voting.internal.VoteClosing
import com.memo.voting.internal.VoteReads
import com.memo.voting.internal.VoteRow
import com.memo.voting.internal.VoteState
import com.memo.voting.internal.VoteStore
import com.memo.voting.internal.Votes
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.MethodOrderer
import org.junit.jupiter.api.Order
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.TestMethodOrder
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.time.Instant
import java.util.UUID

/**
 * E05's budgets (Phase 5 E05 T10, design E05 §7) at the design's volume: [MeetingVolume] with its attendance rows and
 * [VotingVolume] over it (a closed vote on every item for decision of every held meeting, 200 a committee a year, with the
 * ballots of a 15-member board: 52,000 votes and 690,000 ballots at 3,600 meetings; a circulation out on every committee
 * with four open votes; the weekly `load` stage sets
 * `MEETING_VOLUME`, and the test is skipped without it), measured through the services each endpoint calls. Every
 * statement a path runs is recorded and `EXPLAIN ANALYZE`d: none may scan a voting table, or one of the meeting volume's
 * large tables, sequentially. Budgets have 2x headroom for shared CI runners; the p95 values are printed for the epic log.
 *
 * The focal meeting (the first committee's next one, 60 items) is started for the test with its members in the room, and
 * two votes are opened on it through the services: a secret ballot that 15 members cast, and an open one that ten did.
 * The writes (a ballot, and the close of the 15-ballot secret vote) run in a transaction that is rolled back, so each run
 * casts the same ballot or closes the same vote; the rollback is timed with them (a commit is not).
 */
@EnabledIfEnvironmentVariable(named = "MEETING_VOLUME", matches = "[1-9][0-9]*")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation::class)
class VotingPerformanceIT : MeetingVolumeSupport() {
    @Autowired lateinit var json: JsonMapper

    @Autowired lateinit var typeVersions: ForumTypeLifecycle

    @Autowired lateinit var votes: Votes

    @Autowired lateinit var ballots: Ballots

    @Autowired lateinit var closing: VoteClosing

    @Autowired lateinit var voteReads: VoteReads

    @Autowired lateinit var voteStore: VoteStore

    @Autowired lateinit var sweep: CirculationSweep

    @Autowired lateinit var lifecycle: MeetingLifecycle

    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var attendance: Attendance

    @Autowired lateinit var invitationJobs: InvitationScheduler

    @Autowired lateinit var agendaJobs: AgendaNoticeScheduler

    @Autowired lateinit var minutesJobs: MinutesJobs

    @Autowired lateinit var releaseJobs: MinutesReleaseScheduler

    override val large: List<String> = MeetingVolumeIT.LARGE + E05_LARGE + VotingVolume.TABLES

    /** The first committee's last held meeting (50 items, its votes closed) and its next one, in progress. */
    private lateinit var held: UUID
    private lateinit var focal: UUID

    /** The focal meeting's members in the room, in seat order. */
    private lateinit var present: List<UUID>

    /** The focal meeting's open votes: a secret ballot with [CAST_SECRET] ballots, an open one with [CAST_OPEN]. */
    private lateinit var secretVote: VoteRow
    private lateinit var openVote: VoteRow

    @BeforeAll
    fun generate() {
        // Nothing here waits for the jobs, and other test contexts share the scheduler.
        jobs(false)
        generate("votingvol", e05 = true)
        held = volume.held
        focal = volume.focal
        val started = System.nanoTime()
        val stages =
            VotingVolume(
                tenant.id.value,
                people,
                focal,
                allowSecretBallots(),
                json.writeValueAsString(VotingPolicy().meeting),
                json.writeValueAsString(VotingPolicy().circular),
            ).generate()
        println("VotingPerformanceIT generated the votes in ${(System.nanoTime() - started) / NANOS_PER_MILLI} ms: $stages")
        transactions.readInTenant(tenant.id) {
            val rows = VotingVolume.TABLES.associateWith { tenantDsl.current().fetchValue("select count(*) from $it") }
            val states = tenantDsl.current().fetch("select kind, state, secret, count(*) from voting_vote group by 1, 2, 3 order by 1, 2")
            println("VotingPerformanceIT rows: $rows; votes by kind, state and secrecy: ${states.map { it.intoList() }}")
        }
        startFocal()
        val (first, second) = focalItems()
        secretVote = opened(first, MotionInput(MOTION, OutcomeKind.APPROVED, secret = true))
        present.take(CAST_SECRET).forEachIndexed { i, member -> cast(member, secretVote.id, choice(i)) }
        openVote = opened(second, MotionInput(MOTION, OutcomeKind.APPROVED))
        present.take(CAST_OPEN).forEachIndexed { i, member -> cast(member, openVote.id, choice(i)) }
    }

    @AfterAll
    fun jobsBack() = jobs(true)

    @Test
    @Order(1)
    fun `the meeting's votes answer within budget`() {
        val closed = asUser(people.secretary) { voteReads.meetingVotes(held) }.votes
        assertThat(closed).hasSizeGreaterThan(HELD_VOTES)
        assertThat(closed.map { it.state }).contains(VoteState.CLOSED)
        measure("meeting votes (held, ${closed.size} votes, secretary)", MEETING_VOTES_BUDGET_MS, people.secretary) {
            voteReads.meetingVotes(held)
        }
        measure("meeting votes (held, director)", MEETING_VOTES_BUDGET_MS, people.director) { voteReads.meetingVotes(held) }
        val running = asUser(people.director) { voteReads.meetingVotes(focal) }.votes
        assertThat(running.mapNotNull { it.voted }).containsExactlyInAnyOrder(CAST_SECRET, CAST_OPEN)
        measure("meeting votes (in progress, two open, director)", MEETING_VOTES_BUDGET_MS, people.director) {
            voteReads.meetingVotes(focal)
        }
    }

    @Test
    @Order(2)
    fun `a vote answers within budget, closed and open`() {
        val openBallot = closedOn(held, secret = false)
        assertThat(asUser(people.director) { voteReads.vote(openBallot) }.result?.ballots).isNotEmpty
        measure("vote (closed, open ballot, director)", VOTE_BUDGET_MS, people.director) { voteReads.vote(openBallot) }
        val secretBallot = closedOn(held, secret = true)
        assertThat(asUser(people.director) { voteReads.vote(secretBallot) }.result?.ballots).isNull()
        measure("vote (closed, secret ballot, director)", VOTE_BUDGET_MS, people.director) { voteReads.vote(secretBallot) }
        val progress = asUser(people.secretary) { voteReads.vote(secretVote.id) }.progress
        assertThat(progress?.voted).isEqualTo(CAST_SECRET)
        assertThat(progress?.voters).isNotEmpty
        measure("vote (open, secret, $CAST_SECRET cast, secretary)", VOTE_BUDGET_MS, people.secretary) { voteReads.vote(secretVote.id) }
        assertThat(asUser(people.director) { voteReads.vote(secretVote.id) }.me.eligible).isTrue()
        measure("vote (open, secret, director)", VOTE_BUDGET_MS, people.director) { voteReads.vote(secretVote.id) }
    }

    @Test
    @Order(3)
    fun `the votes waiting for me answer within budget`() {
        val mine = asUser(people.director) { voteReads.mine(null, PAGE) }.items
        // The focal meeting's two, and the circulations' of the director's three committees.
        assertThat(mine.map { it.voteId }).contains(secretVote.id, openVote.id)
        assertThat(mine.count { it.deadlineAt != null }).isEqualTo(MeetingVolume.DIRECTOR_FORUMS * VotingVolume.CIRCULATION_ITEMS)
        measure("my votes (director, ${mine.size} waiting, three committees)", MINE_BUDGET_MS, people.director) {
            voteReads.mine(null, PAGE)
        }
        val member = present[CAST_SECRET]
        assertThat(asUser(member) { voteReads.mine(null, PAGE) }.items.map { it.voteId }).contains(secretVote.id, openVote.id)
        measure("my votes (a member of the first committee)", MINE_BUDGET_MS, member) { voteReads.mine(null, PAGE) }
        measure("my votes (secretary of $FORUMS)", MINE_BUDGET_MS, people.secretary) { voteReads.mine(null, PAGE) }
    }

    @Test
    @Order(4)
    fun `a ballot answers within budget`() {
        val voter = present[CAST_SECRET]
        // As the endpoint answers: the vote read for its secrecy (the idempotency key's fingerprint), then the ballot.
        measureRolledBack("ballot (secret, ${CAST_SECRET + 1}th of the meeting)", BALLOT_BUDGET_MS, voter) {
            FreshFactor.signedIn(tenant.id.value, voter, Duration.ZERO) {
                voteStore.find(secretVote.id)
                ballots.cast(secretVote.id, BallotChoice.FOR)
            }
        }
        measureRolledBack("ballot (open, ${CAST_OPEN + 1}th of the meeting)", BALLOT_BUDGET_MS, voter) {
            FreshFactor.signedIn(tenant.id.value, voter, Duration.ZERO) {
                voteStore.find(openVote.id)
                ballots.cast(openVote.id, BallotChoice.AGAINST)
            }
        }
    }

    @Test
    @Order(5)
    fun `closing a secret ballot of 15 answers within budget`() {
        val closed = rolledBack(people.secretary) { closing.close(secretVote.id, secretVote.version) }
        assertThat(closed?.state).isEqualTo(VoteState.CLOSED)
        assertThat(closed?.result?.let { it.votesFor + it.votesAgainst + it.votesAbstain }).isEqualTo(CAST_SECRET)
        measureRolledBack("close (secret, $CAST_SECRET ballots, ${present.size} present)", CLOSE_BUDGET_MS, people.secretary) {
            closing.close(secretVote.id, secretVote.version)
        }
    }

    @Test
    @Order(6)
    fun `a pass of the circulation sweep with nothing due answers within budget`() {
        val now = Instant.now()
        // Nothing past its deadline; the circulations closing within a week are looked at, none within its reminder hours.
        val closingWithinWeek =
            asUser(people.admin) {
                tenantDsl.current().fetchValue(
                    """
                    select count(*) from voting_vote
                    where state = 'OPEN' and kind = 'CIRCULATION' and deadline_at <= now() + interval '7 days'
                    """,
                ) as Long
            }
        assertThat(closingWithinWeek).isPositive()
        assertThat(inTenant { sweep.sweep(now) }).isEqualTo(SweepPass(0, 0, 0))
        // As the job runs it: in the tenant context, each step in a transaction of its own.
        repeat(WARM_UP) { inTenant { sweep.sweep(Instant.now()) } }
        val statements = inTenant { recorder.record { sweep.sweep(Instant.now()) }.second }
        plans("circulation sweep (nothing due, $closingWithinWeek closing within a week)", statements, people.admin)
        budget(
            "circulation sweep (nothing due, one tenant)",
            Latency.p95(0, RUNS) { inTenant { sweep.sweep(Instant.now()) } },
            SWEEP_BUDGET_MS,
        )
    }

    /**
     * [measure] for a write in a transaction that is rolled back: the plans of the statements it runs (no sequential scan
     * of a large table; explained in a transaction that is rolled back too), then its p95, the rollback included, under 2x
     * [budget].
     */
    private fun measureRolledBack(
        name: String,
        budget: Long,
        user: UUID,
        call: () -> Any,
    ) {
        repeat(WARM_UP) { rolledBack(user, call) }
        val statements = checkNotNull(rolledBack(user) { recorder.record(call).second })
        rolledBack(user) { plans(name, statements, user, write = true) }
        budget(name, Latency.p95(0, RUNS) { rolledBack(user, call) }, budget)
    }

    /** [call] as [user] in a write transaction that is then rolled back; its result. */
    private fun <T> rolledBack(
        user: UUID,
        call: () -> T,
    ): T? {
        var result: T? = null
        try {
            asUser(user, write = true) {
                result = call()
                throw RolledBack()
            }
        } catch (_: RolledBack) {
            // As intended: nothing of the call stays.
        }
        return result
    }

    private class RolledBack : RuntimeException("rolled back by the test")

    /** [block] in the tenant's context without an actor or a transaction, as a db-scheduler task runs. */
    private fun <T> inTenant(block: () -> T): T = TenantContext.call(tenant.id, block)

    /**
     * Version 2 of the committees' type, allowing secret ballots (NEVER by default), made by the admin and approved by
     * another; its number (the volume pins the focal meeting to it).
     */
    private fun allowSecretBallots(): Int {
        val type = asUser(people.admin) { forums.get(focalForum) }.typeId
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true).id.value
        val draft = asUser(people.admin, write = true) { typeVersions.newDraft(type) }
        val settings = draft.settings.copy(voting = draft.settings.voting.copy(secretBallot = SecretBallot.ALLOWED))
        val saved = asUser(people.admin, write = true) { typeVersions.replace(type, draft.number, draft.revision, settings) }
        asUser(people.admin, write = true) { typeVersions.submit(type, draft.number, saved.revision) }
        asUser(checker, write = true) { typeVersions.approve(type, draft.number, null) }
        return draft.number
    }

    /** The focal meeting started (it began 40 minutes ago) with its members who sent no apologies, the chair and the director. */
    private fun startFocal() {
        val row = checkNotNull(asUser(people.secretary) { meetingStore.find(focal) })
        asUser(people.secretary, write = true) { lifecycle.start(focal, row.version) }
        // Those who sent apologies stay away (E05's replies: one in five).
        present = (1..MeetingVolume.FOCAL_MEMBERS).filter { it % APOLOGIES_EVERY != APOLOGIES_AT }.map(::member)
        asUser(people.secretary, write = true) {
            attendance.arrivals(
                focal,
                present + people.chair + people.secretary + people.director,
                AttendanceMode.IN_PERSON,
                Instant.now().minus(Duration.ofMinutes(ARRIVED_AGO)),
            )
        }
    }

    /**
     * Two submissions of the focal meeting everyone reads and nobody declared an interest in (not restricted, at the low
     * level, no sub-item): the votes are taken on them.
     */
    private fun focalItems(): Pair<UUID, UUID> {
        val items =
            asUser(people.secretary) {
                tenantDsl
                    .current()
                    .fetch(
                        """
                        select mi.id from meeting_item mi
                        where mi.meeting_id = ? and mi.kind = 'SUBMISSION' and mi.parent_id is null and mi.restricted_to is null
                          and mi.classification_id = ? and not mi.title_hidden
                          and not exists (select 1 from meeting_declaration d where d.item_id = mi.id)
                        order by mi.position limit 2
                        """,
                        focal,
                        levels.low,
                    ).map { it.get(0, UUID::class.java) }
            }
        assertThat(items).hasSize(2)
        return items[0] to items[1]
    }

    /** A vote prepared and opened on [item] of the focal meeting by the secretary. */
    private fun opened(
        item: UUID,
        input: MotionInput,
    ): VoteRow {
        val prepared = asUser(people.secretary, write = true) { votes.prepare(focal, item, input) }
        return asUser(people.secretary, write = true) { votes.open(prepared.id, prepared.version) }.vote
    }

    /** [member]'s ballot of [choice] on [voteId], their second factor fresh. */
    private fun cast(
        member: UUID,
        voteId: UUID,
        choice: BallotChoice,
    ) {
        FreshFactor.signedIn(tenant.id.value, member, Duration.ZERO) { asUser(member, write = true) { ballots.cast(voteId, choice) } }
    }

    /** The i-th ballot's choice: mostly for, one in five against, one in seven abstaining. */
    private fun choice(i: Int): BallotChoice =
        when {
            i % AGAINST_EVERY == 1 -> BallotChoice.AGAINST
            i % ABSTAIN_EVERY == 2 -> BallotChoice.ABSTAIN
            else -> BallotChoice.FOR
        }

    /** A closed vote of [meetingId] (an open or a [secret] ballot) on an item the director reads. */
    private fun closedOn(
        meetingId: UUID,
        secret: Boolean,
    ): UUID =
        asUser(people.secretary) {
            tenantDsl.current().fetchValue(
                """
                select v.id from voting_vote v join meeting_item mi on mi.id = v.item_id
                where v.meeting_id = ? and v.state = 'CLOSED' and v.secret = ? and mi.restricted_to is null
                  and mi.classification_id = ? and not mi.title_hidden
                order by v.id limit 1
                """,
                meetingId,
                secret,
                levels.low,
            ) as UUID
        }

    private fun member(u: Int): UUID = volume.generated("mvu1-$u")

    private fun jobs(on: Boolean) {
        invitationJobs.jobs = on
        agendaJobs.jobs = on
        minutesJobs.jobs = on
        releaseJobs.jobs = on
        CirculationSweep.jobs = on
    }

    private companion object {
        const val MOTION = "That the credit facility of BDT 500 million be approved."
        const val CAST_SECRET = 15
        const val CAST_OPEN = 10
        const val PAGE = 50
        const val HELD_VOTES = 10
        const val APOLOGIES_EVERY = 5
        const val APOLOGIES_AT = 3
        const val ARRIVED_AGO = 35L
        const val AGAINST_EVERY = 5
        const val ABSTAIN_EVERY = 7

        // Design E05 §7.
        const val BALLOT_BUDGET_MS = 150L
        const val VOTE_BUDGET_MS = 50L
        const val MEETING_VOTES_BUDGET_MS = 80L
        const val MINE_BUDGET_MS = 100L
        const val CLOSE_BUDGET_MS = 200L
        const val SWEEP_BUDGET_MS = 50L

        /** E05's large tables (design E05 §8), as [com.memo.meeting.InvitationVolumeIT] checks them. */
        val E05_LARGE = MeetingVolume.E05_TABLES - listOf("forum_member", "notification_mail_outbox", "meeting_item_progress")
    }
}
