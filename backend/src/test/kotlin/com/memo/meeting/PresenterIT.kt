package com.memo.meeting

import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.web.RefusedException
import com.memo.forum.ForumRole
import com.memo.identity.UserAccount
import com.memo.meeting.internal.Declarations
import com.memo.meeting.internal.DeclareInput
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.attendance.AttendanceController
import com.memo.meeting.internal.attendance.ItemProgressRequest
import com.memo.meeting.internal.attendance.ItemProgressResponse
import com.memo.meeting.internal.attendance.PresenterRole
import com.memo.meeting.internal.rsvp.RsvpAnswer
import com.memo.meeting.internal.rsvp.RsvpInput
import com.memo.testsupport.Audit
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.event.ApplicationEvents
import org.springframework.test.context.event.RecordApplicationEvents
import java.util.UUID

/**
 * The presenter (ADR-0064 amended by ADR-0079, design E07 §1.3; test plan T2 `PresenterIT`): every allowed and forbidden
 * move of the item in progress, through the endpoint's controller as a request reaches it (`If-Match`, `Idempotency-Key`).
 * The committee has a vice-chair here; the meeting runs with "Credit proposal" and "Risk appetite".
 */
@RecordApplicationEvents
class PresenterIT : AttendanceTestSupport() {
    @Autowired lateinit var controller: AttendanceController

    @Autowired lateinit var declarations: Declarations

    @Autowired lateinit var events: ApplicationEvents

    lateinit var vice: UserAccount
    lateinit var manager: UserAccount
    lateinit var guest: UserAccount

    override fun label() = "presenter"

    @BeforeEach
    fun officers() {
        vice = accounts.anActiveUser(transactions, tenant, aPassword()).also { seat(it, ForumRole.VICE_CHAIR) }
        manager = accounts.anActiveUser(transactions, tenant, aPassword())
        asUser(admin) { access.grantCustom(manager.id.value, "Committee managers", setOf(Permission.FORUMS_MANAGE)) }
        guest = accounts.anActiveUser(transactions, tenant, aPassword())
    }

    private fun running(): Pair<MeetingRow, Map<String, UUID>> =
        started { scheduled -> asUser(secretary) { guests.add(scheduled.id, guest.id.value, "Chief Risk Officer") } }

    /** A move as [by]'s request makes it; [ifMatch] as the header carries it. */
    private fun move(
        by: UserAccount,
        meeting: MeetingRow,
        item: UUID,
        ifMatch: String? = null,
        key: String = UUID.randomUUID().toString(),
    ): ItemProgressResponse =
        ActorContext.call(ActorScope(Actor.User(by.id.value), null)) {
            TenantContext.call(tenant.id) { checkNotNull(controller.progress(meeting.id, key, ifMatch, ItemProgressRequest(item)).body) }
        }

    /** What [block] answered: "ok", "404", "403 <reason>", "409 <reason>". */
    private fun answer(block: () -> Any): String =
        when (val e = runCatching(block).exceptionOrNull()) {
            null -> "ok"
            is MeetingNotFoundException -> "404"
            is ForbiddenException -> "403 ${e.reason.orEmpty()}".trim()
            is RefusedException -> "409 ${e.reason}"
            else -> throw AssertionError("unexpected", e)
        }

    private fun moves(meeting: MeetingRow) = transactions.readInTenant(tenant.id) { progressStore.progress(meeting.id) }

    private fun progressedAudits(meeting: MeetingRow) =
        Audit.entries(tenant.id).filter { it.action == "meeting.item.progressed" && it.objectId == meeting.id.toString() }

    @Test
    fun `the chair present moves the meeting on, numbered and audited as CHAIR, seq grows by one per move`() {
        val (meeting, items) = running()
        val credit = items.getValue("Credit proposal")
        val appetite = items.getValue("Risk appetite")
        arrive(meeting, listOf(chair))

        val first = move(chair, meeting, credit, ifMatch = "\"0\"")
        assertThat(first.itemId to first.seq).isEqualTo(credit to 1)
        assertThat(first.by?.role).isEqualTo(PresenterRole.CHAIR)
        assertThat(first.by?.name).isNotBlank()
        val second = move(chair, meeting, appetite, ifMatch = "\"1\"")
        assertThat(second.itemId to second.seq).isEqualTo(appetite to 2)
        assertThat(moves(meeting).map { it.itemId }).containsExactly(credit, appetite)

        val audit = progressedAudits(meeting).last()
        assertThat(audit.actorId).isEqualTo(chair.id.value.toString())
        assertThat(audit.canonical).contains("\"role\":\"CHAIR\"", "\"seq\":2", appetite.toString())
        assertThat(events.stream(ItemProgressed::class.java).filter { it.meetingId == meeting.id }.map { it.itemId to it.seq })
            .containsExactly(credit to 1, appetite to 2)
        // The register shows the item, its number and who moved it, to the audience as well.
        val asMember = asUser(director) { attendanceReads.register(meeting.id) }.itemInProgress
        assertThat(asMember?.itemId to asMember?.seq).isEqualTo(appetite to 2)
        assertThat(asMember?.by?.role).isEqualTo(PresenterRole.CHAIR)
    }

    @Test
    fun `the vice-chair presides only while no chair is present, secretaries and forums manage always may`() {
        val (meeting, items) = running()
        val credit = items.getValue("Credit proposal")
        val appetite = items.getValue("Risk appetite")
        assertThat(answer { move(chair, meeting, credit) }).describedAs("the chair absent").isEqualTo("403 NOT_PRESENTER")
        assertThat(answer { move(vice, meeting, credit) }).describedAs("the vice-chair absent").isEqualTo("403 NOT_PRESENTER")
        arrive(meeting, listOf(vice))
        assertThat(move(vice, meeting, credit).by?.role).describedAs("the chair absent, the vice-chair present").isEqualTo(
            PresenterRole.VICE_CHAIR,
        )
        arrive(meeting, listOf(chair))
        assertThat(answer { move(vice, meeting, appetite) }).describedAs("the chair present").isEqualTo("403 NOT_PRESENTER")
        assertThat(move(chair, meeting, appetite).seq).isEqualTo(2)
        // The chair leaves: the vice-chair presides again.
        record(meeting, chair, AttendanceEventKind.LEFT)
        assertThat(move(vice, meeting, credit).seq).isEqualTo(3)
        assertThat(move(secretary, meeting, appetite).by?.role).isEqualTo(PresenterRole.SECRETARY)
        assertThat(move(manager, meeting, credit).by?.role).describedAs("forums.manage, absent").isEqualTo(PresenterRole.MANAGER)
        assertThat(progressedAudits(meeting).map { Regex("\"role\":\"(\\w+)\"").find(it.canonical)?.groupValues?.get(1) })
            .containsExactly("VICE_CHAIR", "CHAIR", "VICE_CHAIR", "SECRETARY", "MANAGER")
    }

    @Test
    fun `the register's canPresent follows the rule, the vice-chair presiding while the chair is absent included`() {
        val (scheduled, _) = published()

        fun canPresent(
            by: UserAccount,
            meeting: MeetingRow,
        ) = asUser(by) { attendanceReads.register(meeting.id) }.canPresent
        assertThat(listOf(secretary, chair, vice, director).map { canPresent(it, scheduled) })
            .describedAs("not in progress: nobody")
            .containsOnly(false)

        val meeting = asUser(secretary) { meeting(scheduled.id).let { lifecycle.start(it.id, it.version) } }
        val asSeen = { listOf(secretary, manager, chair, vice, director).associate { it.email to canPresent(it, meeting) } }
        assertThat(asSeen()).describedAs("nobody present").isEqualTo(
            mapOf(secretary.email to true, manager.email to true, chair.email to false, vice.email to false, director.email to false),
        )
        arrive(meeting, listOf(vice, director))
        assertThat(asSeen()).describedAs("the vice-chair presiding, the chair absent").isEqualTo(
            mapOf(secretary.email to true, manager.email to true, chair.email to false, vice.email to true, director.email to false),
        )
        arrive(meeting, listOf(chair))
        assertThat(asSeen()).describedAs("the chair present").isEqualTo(
            mapOf(secretary.email to true, manager.email to true, chair.email to true, vice.email to false, director.email to false),
        )
        record(meeting, chair, AttendanceEventKind.LEFT)
        assertThat(canPresent(vice, meeting)).describedAs("the chair left").isTrue()
        assertThat(canPresent(chair, meeting)).isFalse()
    }

    @Test
    fun `members, an alternate standing in, a guest and forum read are refused, present or not, someone outside is not told`() {
        val (meeting, items) =
            started { scheduled ->
                asUser(secretary) { guests.add(scheduled.id, guest.id.value, "Chief Risk Officer") }
                answer(director, scheduled, RsvpInput(RsvpAnswer.APOLOGIES, alternateAttends = true))
            }
        val credit = items.getValue("Credit proposal")
        arrive(meeting, listOf(director2, alternate))
        listOf(director2, alternate, others[0], guest, reader).forEach { account ->
            assertThat(answer { move(account, meeting, credit) }).describedAs(account.email).isEqualTo("403 NOT_PRESENTER")
        }
        assertThat(answer { move(user, meeting, credit) }).isEqualTo("404")
        assertThat(moves(meeting)).isEmpty()
        assertThat(progressedAudits(meeting)).isEmpty()
    }

    @Test
    fun `a chair recused from the item in progress does not preside over it, the vice-chair does, and the chair reads a note`() {
        val (scheduled, items) = published()
        val credit = items.getValue("Credit proposal")
        val appetite = items.getValue("Risk appetite")
        asUser(chair) { declarations.declare(scheduled.id, credit, DeclareInput("My brother is a director of the borrower")) }
        val meeting = asUser(secretary) { meeting(scheduled.id).let { lifecycle.start(it.id, it.version) } }
        arrive(meeting, listOf(chair, vice))
        // Before the item: the chair presides and moves the meeting to it (recusal keeps the item's title).
        val moved = move(chair, meeting, credit)
        assertThat(moved.itemId to moved.by?.role).isEqualTo(credit to PresenterRole.CHAIR)

        val chairSees = asUser(chair) { attendanceReads.register(meeting.id) }
        assertThat(Triple(chairSees.canPresent, chairSees.presentingAs, chairSees.presidingRecused)).isEqualTo(Triple(false, null, true))
        val viceSees = asUser(vice) { attendanceReads.register(meeting.id) }
        assertThat(Triple(viceSees.canPresent, viceSees.presentingAs, viceSees.presidingRecused))
            .isEqualTo(Triple(true, PresenterRole.VICE_CHAIR, false))
        assertThat(answer { move(chair, meeting, appetite) }).describedAs("the chair, recused from the item").isEqualTo("403 NOT_PRESENTER")
        assertThat(move(vice, meeting, appetite).by?.role).isEqualTo(PresenterRole.VICE_CHAIR)

        // The next item: the chair presides again.
        val back = asUser(chair) { attendanceReads.register(meeting.id) }
        assertThat(Triple(back.canPresent, back.presentingAs, back.presidingRecused)).isEqualTo(Triple(true, PresenterRole.CHAIR, false))
        assertThat(answer { move(vice, meeting, credit) }).isEqualTo("403 NOT_PRESENTER")
        assertThat(progressedAudits(meeting).map { Regex("\"role\":\"(\\w+)\"").find(it.canonical)?.groupValues?.get(1) })
            .containsExactly("CHAIR", "VICE_CHAIR")
    }

    @Test
    fun `a stale If-Match is 409 PROGRESS_MOVED with the current item and number, no row, audit or event`() {
        val (meeting, items) = running()
        val credit = items.getValue("Credit proposal")
        val appetite = items.getValue("Risk appetite")
        move(secretary, meeting, credit, ifMatch = "\"0\"")
        arrive(meeting, listOf(chair))

        val stale = runCatching { move(chair, meeting, appetite, ifMatch = "\"0\"") }.exceptionOrNull() as RefusedException
        assertThat(stale.reason).isEqualTo("PROGRESS_MOVED")
        assertThat(stale.details).containsEntry("seq", 1).containsEntry("itemId", credit.toString())
        assertThat(moves(meeting)).hasSize(1)
        assertThat(progressedAudits(meeting)).hasSize(1)
        assertThat(events.stream(ItemProgressed::class.java).filter { it.meetingId == meeting.id }.count()).isEqualTo(1)
        // Without If-Match (an old client) the move goes through, as before E07.
        assertThat(move(chair, meeting, appetite).seq).isEqualTo(2)
    }

    @Test
    fun `moving to the item in progress answers it unchanged, no row, no audit, no event, a repeated key replays the move`() {
        val (meeting, items) = running()
        val credit = items.getValue("Credit proposal")
        val key = UUID.randomUUID().toString()
        val first = move(secretary, meeting, credit, key = key)
        val again = move(secretary, meeting, credit, ifMatch = "\"1\"")
        assertThat(again.itemId to again.seq).isEqualTo(credit to 1)
        // A stale number for the same item is the same no-op: the meeting is where the client wants it.
        assertThat(move(secretary, meeting, credit, ifMatch = "\"0\"").seq).isEqualTo(1)
        assertThat(move(secretary, meeting, credit, key = key)).isEqualTo(first)
        assertThat(moves(meeting)).hasSize(1)
        assertThat(progressedAudits(meeting)).hasSize(1)
        assertThat(events.stream(ItemProgressed::class.java).filter { it.meetingId == meeting.id }.count()).isEqualTo(1)
    }

    @Test
    fun `only while the meeting is in progress, the chair of a scheduled meeting is refused WRONG_STATE, a member 403`() {
        val (scheduled, items) = published()
        val credit = items.getValue("Credit proposal")
        assertThat(answer { move(chair, scheduled, credit) }).isEqualTo("409 WRONG_STATE")
        assertThat(answer { move(vice, scheduled, credit) }).isEqualTo("409 WRONG_STATE")
        assertThat(answer { move(director, scheduled, credit) }).isEqualTo("403 NOT_PRESENTER")
        assertThat(answer { move(secretary, scheduled, credit) }).isEqualTo("409 WRONG_STATE")
    }
}
