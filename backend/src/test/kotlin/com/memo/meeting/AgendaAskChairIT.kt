package com.memo.meeting

import com.memo.common.authz.ForbiddenException
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.web.RefusedException
import com.memo.forum.AgendaPolicy
import com.memo.forum.AgendaSectionKind
import com.memo.forum.AgendaTemplateSection
import com.memo.forum.ForumRole
import com.memo.forum.SubmissionPurpose
import com.memo.forum.internal.ForumInput
import com.memo.forum.internal.ForumMembers
import com.memo.forum.internal.ForumTypeLifecycle
import com.memo.forum.internal.ForumTypePreset
import com.memo.forum.internal.ForumTypes
import com.memo.forum.internal.Forums
import com.memo.forum.internal.MemberInput
import com.memo.identity.UserAccount
import com.memo.meeting.internal.AgendaChair
import com.memo.meeting.internal.AgendaDraftResponse
import com.memo.meeting.internal.AgendaDraftViews
import com.memo.meeting.internal.AgendaItems
import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.AgendaSections
import com.memo.meeting.internal.AgendaStart
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.MeetingInput
import com.memo.meeting.internal.MeetingLifecycle
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.meeting.internal.MeetingPlace
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.SectionInput
import com.memo.meeting.internal.TimesInput
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.util.UUID

/**
 * The agenda builder's server part (feature updates, item 30): a section says what its new items are for, from the
 * committee's standard agenda; and a secretary asks the chair to agree the agenda, which keeps who was asked and when,
 * tells them, and is refused where there is nothing to ask.
 */
class AgendaAskChairIT : MemoIntegrationTest() {
    @Autowired lateinit var forumTypes: ForumTypes

    @Autowired lateinit var typeVersions: ForumTypeLifecycle

    @Autowired lateinit var forums: Forums

    @Autowired lateinit var members: ForumMembers

    @Autowired lateinit var lifecycle: MeetingLifecycle

    @Autowired lateinit var starts: AgendaStart

    @Autowired lateinit var sections: AgendaSections

    @Autowired lateinit var items: AgendaItems

    @Autowired lateinit var views: AgendaDraftViews

    @Autowired lateinit var chairing: AgendaChair

    private lateinit var checker: UserAccount
    private lateinit var secretary: Person
    private lateinit var chair: Person
    private lateinit var director: Person

    @BeforeEach
    fun people() {
        checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        secretary = person()
        chair = person()
        director = person()
    }

    @Test
    fun `asking the chair keeps who was asked and when, tells them, and can be done again after their comments`() {
        val meeting = meeting(committee())
        assertThat(draft(meeting).chairRequest).isNull()

        val before = Instant.now().minusSeconds(1)
        ask(meeting)

        val asked = checkNotNull(draft(meeting).chairRequest)
        assertThat(asked.of.id).isEqualTo(chair.id)
        assertThat(asked.by?.id).isEqualTo(secretary.id)
        assertThat(asked.at).isBetween(before, Instant.now().plusSeconds(1))
        assertThat(notified(chair)).isEqualTo(1)
        assertThat(notified(director) + notified(secretary)).isZero()
        Audit.assertAudited(tenant.id, "meeting.agenda.chair_asked", meeting.id.toString(), secretary.id.toString())
        // The chair reads when they were asked.
        assertThat(asUser(chair.account) { views.draft(meeting.id) }.chairRequest?.at).isEqualTo(asked.at)

        asUser(chair.account) { chairing.comment(meeting.id, "Please put the credit review first") }
        ask(meeting)
        assertThat(notified(chair)).isEqualTo(2)

        // Once agreed there is nothing to ask.
        asUser(chair.account) { chairing.agree(meeting.id, draft(meeting).version, false, null) }
        refused("ALREADY_AGREED") { ask(meeting) }
        assertThat(notified(chair)).isEqualTo(2)
    }

    @Test
    fun `only the secretary asks, on the version they read, and another organisation's meeting is not found`() {
        val meeting = meeting(committee())
        val version = draft(meeting).version
        // A member does not see a meeting that is not scheduled yet.
        assertThatThrownBy { asUser(director.account) { chairing.ask(meeting.id, version) } }
            .isInstanceOf(MeetingNotFoundException::class.java)
        assertThatThrownBy { asUser(chair.account) { chairing.ask(meeting.id, version) } }.isInstanceOf(ForbiddenException::class.java)
        assertThatThrownBy { asUser(secretary.account) { chairing.ask(UUID.randomUUID(), version) } }
            .isInstanceOf(MeetingNotFoundException::class.java)

        // A second press carries the version of the first: refused, and the chair is told once.
        val uri = "/api/v1/meetings/${meeting.id}/agenda/chair-request"
        assertThat(send(uri, null)).hasStatus(HttpStatus.PRECONDITION_REQUIRED)
        assertThat(send(uri, version)).hasStatusOk()
        assertThat(send(uri, version)).hasStatus(HttpStatus.PRECONDITION_FAILED)
        assertThatThrownBy { asUser(secretary.account) { chairing.ask(meeting.id, version) } }
            .isInstanceOf(ConcurrentModificationException::class.java)
        assertThat(notified(chair)).isEqualTo(1)
    }

    @Test
    fun `there is nobody to ask without a chair, and nothing to ask where the committee's agendas need no agreement`() {
        val open = meeting(committee(AgendaPolicy(chairAgreement = false)))
        refused("NOT_REQUIRED") { ask(open) }
        val vacant = meeting(committee(withChair = false))
        refused("NO_CHAIR") { ask(vacant) }
    }

    @Test
    fun `an item takes its section's purpose, which comes from the standard agenda and can be changed`() {
        val template =
            AgendaPolicy(
                sections =
                    listOf(
                        AgendaTemplateSection("Strategy", purpose = SubmissionPurpose.DISCUSSION),
                        // Stored before sections had a purpose: the usual one.
                        AgendaTemplateSection("For decision", receivesSubmissions = true),
                        AgendaTemplateSection("Together", kind = AgendaSectionKind.CONSENT),
                        AgendaTemplateSection("Reports"),
                    ),
            )
        val meeting = meeting(committee(template))
        val started = draft(meeting)
        assertThat(started.sections.map { it.purpose }).containsExactly(
            SubmissionPurpose.DISCUSSION,
            SubmissionPurpose.DECISION,
            SubmissionPurpose.DECISION,
            SubmissionPurpose.INFORMATION,
        )

        val strategy = started.sections[0].id
        add(meeting, ItemInput(ItemKind.ITEM, sectionId = strategy, title = "Digital plan"))
        // One that says its own purpose keeps it.
        add(meeting, ItemInput(ItemKind.ITEM, sectionId = strategy, title = "Budget", purpose = SubmissionPurpose.DECISION))
        assertThat(draft(meeting).sections[0].items.map { it.title to it.purpose })
            .containsExactly("Digital plan" to SubmissionPurpose.DISCUSSION, "Budget" to SubmissionPurpose.DECISION)

        // Changed on the meeting's section: items already there keep theirs; renaming it does not lose it.
        change(meeting) { sections.update(meeting.id, strategy, it, SectionInput("Strategy", purpose = SubmissionPurpose.INFORMATION)) }
        change(meeting) { sections.update(meeting.id, strategy, it, SectionInput("Strategy day")) }
        add(meeting, ItemInput(ItemKind.ITEM, sectionId = strategy, title = "Market view"))
        val after = draft(meeting).sections[0]
        assertThat(after.title to after.purpose).isEqualTo("Strategy day" to SubmissionPurpose.INFORMATION)
        assertThat(after.items.map { it.purpose })
            .containsExactly(SubmissionPurpose.DISCUSSION, SubmissionPurpose.DECISION, SubmissionPurpose.INFORMATION)
    }

    private fun committee(
        agenda: AgendaPolicy? = null,
        withChair: Boolean = true,
    ): UUID {
        val n = ++made
        val type =
            asUser(admin) {
                forumTypes.create("AC$n", "Committee type $n", ForumTypePreset.BOARD_COMMITTEE, publish = agenda == null)
            }.type.id
        if (agenda != null) {
            val draft = asUser(admin) { typeVersions.get(type, 1) }
            val saved = asUser(admin) { typeVersions.replace(type, 1, draft.revision, draft.settings.copy(agenda = agenda)) }
            asUser(admin) { typeVersions.submit(type, 1, saved.revision) }
            asUser(checker) { typeVersions.approve(type, 1, null) }
        }
        val id = asUser(admin) { forums.create(ForumInput("ask-chair-$n", "AC$n", "Committee $n", "Risk", type)) }.id
        asUser(admin) { members.add(id, MemberInput(userId = secretary.id, role = ForumRole.SECRETARY)) }
        if (withChair) asUser(admin) { members.add(id, MemberInput(userId = chair.id, role = ForumRole.CHAIR)) }
        asUser(admin) { members.add(id, MemberInput(userId = director.id)) }
        return id
    }

    /** A draft meeting of [forum], its agenda started from the committee's standard one. */
    private fun meeting(forum: UUID): MeetingRow {
        val day = LocalDate.now().plusDays(DAYS_AHEAD)
        return asUser(secretary.account) {
            val created =
                lifecycle.create(
                    forum,
                    MeetingInput(MeetingKind.ORDINARY, MeetingPlace(null, MeetingMode.IN_PERSON, "Board room", null, null), null),
                    TimesInput(day.atTime(LocalTime.of(10, 0)), day.atTime(LocalTime.of(13, 0)), "Asia/Dhaka"),
                )
            starts.start(created.id, AgendaOrigin.TEMPLATE, null)
            created
        }
    }

    private fun draft(meeting: MeetingRow): AgendaDraftResponse = asUser(secretary.account) { views.draft(meeting.id) }

    private fun ask(meeting: MeetingRow) = change(meeting) { chairing.ask(meeting.id, it) }

    private fun add(
        meeting: MeetingRow,
        input: ItemInput,
    ) = change(meeting) { items.add(meeting.id, it, input) }

    private fun change(
        meeting: MeetingRow,
        block: (Long) -> Unit,
    ) {
        val version = draft(meeting).version
        asUser(secretary.account) { block(version) }
    }

    private fun send(
        uri: String,
        version: Long?,
    ) = mvc.sendJson(HttpMethod.POST, tenant, uri, secretary.session, "{}", version?.let { mapOf("If-Match" to "\"$it\"") }.orEmpty())

    private fun notified(person: Person): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.long("select count(*) from notification_item where user_id = ? and kind = 'MEETING_AGREEMENT_ASKED'", person.id)
        }

    private fun refused(
        reason: String,
        block: () -> Any?,
    ) = assertThatThrownBy { block() }.isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo(reason) }

    private companion object {
        const val DAYS_AHEAD = 40L
        var made = 0
    }
}
