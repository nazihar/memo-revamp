package com.memo.meeting

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.web.RefusedException
import com.memo.forum.ResolutionNumberPart
import com.memo.forum.ResolutionNumbering
import com.memo.forum.ResolutionPartKind
import com.memo.forum.SubmissionStatus
import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.CirculationLifecycle
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.minutes.internal.CircularLine
import com.memo.minutes.internal.MinutesDraftSource
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.AppRoleJdbc.update
import com.memo.testsupport.Audit
import com.memo.testsupport.MeetingEventsRecorder
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * A circulation's life on the meeting side (Phase 5 E05, T6): created through the meetings endpoint with `kind`
 * CIRCULATION, a form the type allows and a deadline; circulated, revision 1 is published without notice, the members are
 * asked to declare their interests, no invitation or calendar file goes out, and it is numbered `BRC C1/yyyy` while
 * meetings keep their own series; it is not revised; ended, its resolutions are numbered in agenda order with C1, released
 * to their memos and final, and it closes without minutes; withdrawn, it is cancelled and its submissions go back to the
 * tray. Another tenant can do none of it.
 */
class CirculationLifecycleIT : CirculationFixture() {
    @Autowired lateinit var circulationLifecycle: CirculationLifecycle

    @Autowired lateinit var draftSource: MinutesDraftSource

    @Test
    fun `a circulation takes a form the type allows and a deadline a day to the type's longest away, and no meeting action`() {
        val created = createCirculation()
        assertThat(created).hasStatus(HttpStatus.CREATED)
        val body = created.json()
        assertThat(listOf("kind", "form", "status", "mode").map { body[it].asString() })
            .containsExactly("CIRCULATION", "CIRCULAR_RESOLUTION", "DRAFT", "ONLINE")
        Audit.assertAudited(tenant.id, "meeting.created", body["id"].asString(), secretary.id.toString())

        val title = """"title":"$TITLE""""
        assertThat(
            createCirculation(fields = """$title,"deadline":"${deadline(DEADLINE_DAYS)}"""").errors(),
        ).containsExactly("form:REQUIRED")
        // A board committee does not act by written consent (only a board does, by default).
        assertThat(createCirculation(fields = """"form":"WRITTEN_CONSENT",$title,"deadline":"${deadline(DEADLINE_DAYS)}"""").errors())
            .containsExactly("form:FORM_NOT_ALLOWED")
        assertThat(createCirculation(fields = """"form":"APPROVAL",$title,"deadline":"${deadline(0).plusHours(12)}"""").errors())
            .containsExactly("deadline:RANGE")
        assertThat(createCirculation(fields = """"form":"APPROVAL",$title,"deadline":"${deadline(TOO_LONG)}"""").errors())
            .containsExactly("deadline:RANGE")
        assertThat(
            createCirculation(fields = """"form":"APPROVAL"""").errors(),
        ).containsExactlyInAnyOrder("title:REQUIRED", "deadline:REQUIRED")
        // A meeting still needs its times and mode.
        assertThat(post("/api/v1/forums/$brc/meetings", secretary.session, """{"kind":"ORDINARY"}""").errors())
            .containsExactlyInAnyOrder("startsAt:REQUIRED", "endsAt:REQUIRED", "mode:REQUIRED")

        // Nothing on it: not sent. A meeting's actions are not a circulation's, and the reverse.
        val draft = row(UUID.fromString(body["id"].asString()))
        asUser(secretary.account) { starts.start(draft.id, AgendaOrigin.TEMPLATE, null) }
        assertThat(circulate(draft).reason()).isEqualTo("NO_ITEMS")
        assertThat(change("schedule", draft, "{}").reason()).isEqualTo("CIRCULATION")
        val ordinary = meeting()
        assertThat(circulate(ordinary).reason()).isEqualTo("NOT_CIRCULATION")
    }

    @Test
    fun `circulated, it publishes revision 1 quietly as BRC C1, asks the members to declare, and is never revised`() {
        val first = meeting()
        addItem(first, "Capital plan")
        publish(first)
        assertThat(row(first.id).label).isEqualTo("BRC 1/${first.date.year}")
        val (draft, placed) = circulation(CREDIT, LIQUIDITY)

        assertThat(circulate(draft)).hasStatusOk()
        val sent = row(draft.id)
        assertThat(sent.status).isEqualTo(MeetingStatus.SCHEDULED)
        assertThat(sent.label).isEqualTo("BRC C1/${sent.date.year}")
        assertThat(asUser(secretary.account) { views.draft(sent.id) }.currentRevision).isEqualTo(1)
        assertThat(MeetingEventsRecorder.CHANGED.filter { it.meetingId == sent.id }.map { it.change })
            .contains(MeetingChange.NUMBERED, MeetingChange.CIRCULATED)
        Audit.assertAudited(tenant.id, "circulation.circulated", sent.id.toString(), secretary.id.toString())
        // The declaration prompt to the members; no notice of the agenda, no invitation, no calendar file.
        assertThat(listOf(chair, vice, director, colleague).map { notified(it, DECLARATIONS_DUE) }).containsOnly(1L)
        assertThat(notified(secretary, DECLARATIONS_DUE)).isZero()
        assertThat(listOf(director, colleague).sumOf { notified(it, "MEETING_AGENDA_PUBLISHED") + notified(it, "MEETING_INVITATION") })
            .isZero()
        assertThat(rowsOf("meeting_invitation", sent.id)).isZero()
        assertThat(read("/api/v1/meetings/${sent.id}/calendar.ics", director.session)).hasStatus(HttpStatus.NOT_FOUND)

        // Gone out: neither revised nor changed.
        assertThat(refusal { publisher.publish(sent.id, version(sent), "A change", true) }).isEqualTo("CIRCULATED")
        assertThat(refusal { addItem(sent, "Late item") }).isEqualTo("CIRCULATED")
        assertThat(refusal { items.remove(sent.id, placed[0].item, version(sent)) }).isEqualTo("CIRCULATED")
        assertThat(circulate(sent).reason()).isEqualTo("WRONG_STATE")

        // The next meeting keeps the meetings' series.
        val next = meeting()
        addItem(next, "Liquidity report")
        publish(next)
        assertThat(row(next.id).label).isEqualTo("BRC 2/${next.date.year}")
    }

    @Test
    fun `ended, its resolutions are numbered in agenda order with C1, released, final and closed, then noted by the next meeting`() {
        numberedByMeeting()
        val (draft, placed) = circulation(CREDIT, LIQUIDITY)
        assertThat(circulate(draft)).hasStatusOk()
        val (credit, liquidity) = placed
        // The second item is decided first: numbers follow the agenda.
        planted(draft, liquidity)
        planted(draft, credit)

        val pass = ended(draft)
        val year = row(draft.id).date.year

        assertThat(pass.numbered).hasSize(2)
        assertThat(row(draft.id).status).isEqualTo(MeetingStatus.CLOSED)
        assertThat(numberOf(credit.item)).isEqualTo("BRC/$year/C1/001")
        assertThat(numberOf(liquidity.item)).isEqualTo("BRC/$year/C1/002")
        listOf(credit, liquidity).map { decision(it.item).decision }.forEach {
            assertThat(it.releasedAt).describedAs("released").isNotNull()
            assertThat(it.finalAt).describedAs("final").isNotNull()
        }
        assertThat(rowsOf("minutes", draft.id)).describedAs("no minutes").isZero()
        assertThat(MeetingEventsRecorder.CHANGED.filter { it.meetingId == draft.id }.map { it.change })
            .contains(MeetingChange.ENDED, MeetingChange.CLOSED)
        Audit.assertAudited(tenant.id, "circulation.closed", draft.id.toString(), null)
        // Closed: nothing more happens to it, and it cannot be withdrawn.
        assertThat(withdraw(row(draft.id)).reason()).isEqualTo("WRONG_STATE")

        // The committee's next meeting notes them in its minutes (the `circulars` block), in agenda order.
        val next = running("Capital plan")
        endMeeting(next.meeting)
        val noted = transactions.readInTenant(tenant.id) { checkNotNull(draftSource.read(next.meeting.id)) }.circulars
        assertThat(noted).containsExactly(
            CircularLine("BRC/$year/C1/001", "BRC C1/$year", CREDIT, "APPROVED"),
            CircularLine("BRC/$year/C1/002", "BRC C1/$year", LIQUIDITY, "APPROVED"),
        )
    }

    @Test
    fun `withdrawn, it is cancelled and its submissions go back to the tray, sent or not, and a meeting is not withdrawn`() {
        val (draft, placed) = circulation(CREDIT)
        assertThat(circulate(draft)).hasStatusOk()

        assertThat(withdraw(draft)).hasStatusOk()

        assertThat(row(draft.id).status).isEqualTo(MeetingStatus.CANCELLED)
        val back = asUser(secretary.account) { submissions.get(brc, placed.single().submission) }
        assertThat(back.status to back.meetingId).isEqualTo(SubmissionStatus.ACCEPTED to null)
        Audit.assertAudited(tenant.id, "circulation.withdrawn", draft.id.toString(), secretary.id.toString())
        assertThat(MeetingEventsRecorder.CHANGED.filter { it.meetingId == draft.id }.map { it.change }).contains(MeetingChange.CANCELLED)

        // A draft one too (DRAFT → CANCELLED); a meeting is cancelled, not withdrawn.
        val (unsent, _) = circulation(LIQUIDITY)
        assertThat(withdraw(unsent)).hasStatusOk()
        assertThat(row(unsent.id).status).isEqualTo(MeetingStatus.CANCELLED)
        assertThat(withdraw(meeting()).reason()).isEqualTo("NOT_CIRCULATION")
        assertThat(withdraw(unsent, by = director)).hasStatus(HttpStatus.FORBIDDEN)
    }

    @Test
    fun `another tenant neither circulates, withdraws nor reads a circulation or its number series`() {
        val (draft, _) = circulation(CREDIT)
        assertThat(circulate(draft)).hasStatusOk()
        val other = registry.aTestTenant(transactions, settings, "circulation-other", mfaRequired = false)
        val stranger = accounts.anActiveUser(transactions, other, aPassword(), tenantAdmin = true)
        val sent = row(draft.id)

        listOf<() -> Any>(
            { circulationLifecycle.circulate(sent.id, sent.version, null) },
            { lifecycle.cancel(sent.id, sent.version, "Withdrawn") },
            { reads.get(sent.id) },
        ).forEach { call ->
            assertThatThrownBy {
                ActorContext.call(ActorScope(Actor.User(stranger.id.value), null)) {
                    TenantContext.call(other.id) { transactions.inTenant<Any>(other.id, call) }
                }
            }.isInstanceOf(MeetingNotFoundException::class.java)
        }
        AppRoleJdbc.inTransaction(other.id) { c ->
            assertThat(c.long("select count(*) from meeting where tenant_id = ?", tenant.id.value)).isZero()
            assertThat(c.long("select count(*) from meeting_counter where tenant_id = ?", tenant.id.value)).isZero()
            assertThat(c.update("update meeting_counter set last = 9 where tenant_id = ? and series = 'CIRCULATION'", tenant.id.value))
                .isZero()
        }
        assertThat(row(draft.id).status).isEqualTo(MeetingStatus.SCHEDULED)
    }

    /** The 409 reason of [block] as the secretary. */
    private fun refusal(block: () -> Any): String? =
        (runCatching { asUser(secretary.account, block) }.exceptionOrNull() as? RefusedException)?.reason

    /** Version 2 of the committee's type numbers resolutions `BRC/2026/3/001`, with the meeting's number. */
    private fun numberedByMeeting() {
        val type = asUser(admin) { forums.get(brc) }.typeId
        val draft = asUser(admin) { typeVersions.newDraft(type) }
        val parts =
            listOf(
                ResolutionNumberPart(ResolutionPartKind.COMMITTEE_CODE),
                ResolutionNumberPart(ResolutionPartKind.TEXT, text = "/"),
                ResolutionNumberPart(ResolutionPartKind.YEAR, digits = 4),
                ResolutionNumberPart(ResolutionPartKind.TEXT, text = "/"),
                ResolutionNumberPart(ResolutionPartKind.MEETING_NUMBER),
                ResolutionNumberPart(ResolutionPartKind.TEXT, text = "/"),
                ResolutionNumberPart(ResolutionPartKind.SEQUENCE, digits = 3),
            )
        val settings = draft.settings.copy(minutes = draft.settings.minutes.copy(resolutionNumbering = ResolutionNumbering(parts)))
        val saved = asUser(admin) { typeVersions.replace(type, draft.number, draft.revision, settings) }
        asUser(admin) { typeVersions.submit(type, draft.number, saved.revision) }
        asUser(checker) { typeVersions.approve(type, draft.number, null) }
    }

    private companion object {
        const val DECLARATIONS_DUE = "MEETING_DECLARATIONS_DUE"
        const val TOO_LONG = 31L
    }
}
