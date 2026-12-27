package com.memo.meeting

import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.context.event.ApplicationEvents
import org.springframework.test.context.event.RecordApplicationEvents
import java.util.UUID

/**
 * Invitations to a meeting without a committee (ADR-0085): they go to the people invited, name its organiser, and carry the
 * title and the place, as a calendar needs them; a cancellation follows. Handing it over tells other modules both people.
 */
@RecordApplicationEvents
class InvitationsWithoutCommitteeIT : OpenMeetingFixture() {
    @Autowired lateinit var published: ApplicationEvents

    @Test
    fun `the people invited get it for their calendar, and nobody is told of a draft`() {
        val draft = open(send = false)
        runJobs(draft)
        assertThat(kindsMailedTo(invited)).isEmpty()

        val id = open(title = "Harbour lease")
        runJobs(id)
        listOf(invited, second).forEach { assertThat(kindsMailedTo(it)).containsExactly("MEETING_INVITATION") }
        assertThat(kindsMailedTo(outsider)).isEmpty()

        val entry = calendar(id, invited)
        assertThat(entry).contains("SUMMARY:Harbour lease", PLACE, "CN=${organiser.account.displayName}")
        assertThat(entry).doesNotContain(second.account.email, "Prices")
    }

    @Test
    fun `calling it off sends a cancellation to everyone who was invited`() {
        val id = open()
        runJobs(id)
        act(id, "cancel", """{"reason":"No longer needed"}""").ok()
        runJobs(id)
        listOf(invited, second).forEach {
            assertThat(kindsMailedTo(it)).containsExactly("MEETING_INVITATION", "MEETING_CANCELLED")
        }
    }

    @Test
    fun `handing it over publishes who organised it and who does now`() {
        val id = open()
        handOver(id, invited).ok()
        assertThat(published.stream(MeetingOrganiserChanged::class.java).toList())
            .containsExactly(MeetingOrganiserChanged(tenant.id.value, id, organiser.id, invited.id))
    }

    private fun kindsMailedTo(person: Person): List<String> = mails(person).map { it.template }.filter { it.startsWith("MEETING_") }

    /** The calendar file as [person] downloads it, its folded lines joined. */
    private fun calendar(
        id: UUID,
        person: Person,
    ): String {
        val response = read("/api/v1/meetings/$id/calendar.ics", person.session).response
        assertThat(response.status).isEqualTo(200)
        return response.getContentAsString(Charsets.UTF_8).replace("\r\n ", "")
    }
}
