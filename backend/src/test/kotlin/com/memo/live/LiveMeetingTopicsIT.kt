package com.memo.live

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.identity.UserAccount
import com.memo.live.internal.ByeReason
import com.memo.live.internal.LiveHub
import com.memo.live.internal.LiveTopics
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.minutes.DecisionFixture.Companion.APPETITE
import com.memo.minutes.DecisionFixture.Companion.CREDIT
import com.memo.testsupport.LiveCapture
import com.memo.testsupport.SseEvent
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import com.memo.voting.VotingFixture
import com.memo.voting.internal.BallotChoice
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.util.UUID

/**
 * The meeting topics (E07 T2, design E07 §1.2, §4; test plan T2 `LiveMeetingTopicsIT`) on the BRC meeting in progress,
 * the director recused from the credit proposal:
 *  - who gets which topics at open: the user's own always; the meeting's for its audience (404 otherwise, before any byte);
 *    the officers' for secretaries not recused from any item;
 *  - every change of a running meeting reaches the stream once after commit as its kind of §1.2, with only its fields;
 *  - the recused director's stream over the whole scripted meeting carries only the meeting and the current item's ids,
 *    no canary, and never the notes.
 * Streams are opened on the hub straight ([LiveCapture]); the HTTP open is checked through MockMvc's async request.
 */
class LiveMeetingTopicsIT : VotingFixture() {
    @Autowired internal lateinit var topics: LiveTopics

    @Autowired internal lateinit var hub: LiveHub

    @Autowired lateinit var mockMvc: MockMvc

    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var mapper: JsonMapper

    override fun label() = "live-topics"

    @AfterEach
    fun closeStreams() {
        hub.streams.filter { it.owner.tenant == tenant.id }.forEach { it.close(ByeReason.SHUTDOWN, 1_000) }
        await().atMost(Duration.ofSeconds(10)).until { hub.streams.none { it.owner.tenant == tenant.id } }
    }

    private fun topicsOf(
        account: UserAccount,
        meetingId: UUID?,
    ): List<String> =
        ActorContext.call(ActorScope(Actor.User(account.id.value), null)) {
            TenantContext.call(tenant.id) { topics.of(account.id.value, meetingId).map { it.toString() } }
        }

    private fun capture(
        account: UserAccount,
        meetingId: UUID,
    ): LiveCapture {
        val granted =
            ActorContext.call(ActorScope(Actor.User(account.id.value), null)) {
                TenantContext.call(tenant.id) { topics.of(account.id.value, meetingId) }
            }
        return LiveCapture(hub, tenant.id, account.id.value, granted).settle()
    }

    private fun session(account: UserAccount): Cookie {
        val password = aPassword()
        transactions.inTenant(tenant.id) { accounts.setPassword(account.id, password) }
        return mvc.signIn(tenant, account.email, password)
    }

    private fun openOverHttp(
        session: Cookie,
        meetingId: UUID,
    ): MvcResult =
        mockMvc
            .perform(
                get("/api/v1/live")
                    .param("meeting", meetingId.toString())
                    .with(onHost(tenant.slug))
                    .cookie(session)
                    .accept(MediaType.TEXT_EVENT_STREAM),
            ).andReturn()

    @Test
    fun `the audience gets the meeting's topic, the secretaries not recused its officers' too, and nobody else either`() {
        val d = deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }
        val m = d.meeting.id
        val recusedSecretary = secondSecretary()
        asUser(recusedSecretary) {
            declarations.declare(
                m,
                d.appetite,
                com.memo.meeting.internal
                    .DeclareInput("A family member is a director"),
            )
        }

        assertThat(topicsOf(others[0], null)).containsExactly("user:${others[0].id.value}")
        assertThat(topicsOf(others[0], m)).containsExactly("user:${others[0].id.value}", "meeting:$m")
        assertThat(topicsOf(secretary, m)).containsExactly("user:${secretary.id.value}", "meeting:$m", "officers:$m")
        assertThat(topicsOf(chair, m)).describedAs("the chair keeps no notes").containsExactly("user:${chair.id.value}", "meeting:$m")
        assertThat(topicsOf(director, m)).describedAs("recused: ids only").containsExactly("user:${director.id.value}", "meeting:$m")
        assertThat(topicsOf(recusedSecretary, m))
            .describedAs("a secretary recused from an item: no notes hints")
            .containsExactly("user:${recusedSecretary.id.value}", "meeting:$m")
        assertThat(topicsOf(reader, m)).describedAs("forum.read").containsExactly("user:${reader.id.value}", "meeting:$m")
        assertThatThrownBy { topicsOf(user, m) }.describedAs("outside the meeting").isInstanceOf(MeetingNotFoundException::class.java)
        assertThatThrownBy { topicsOf(user, UUID.randomUUID()) }.isInstanceOf(MeetingNotFoundException::class.java)

        // Another tenant's user asking for this meeting: the same 404, never another tenant's topic.
        val other = registry.aTestTenant(transactions, settings, "live-other", mfaRequired = false)
        val stranger = accounts.anActiveUser(transactions, other, aPassword()).id.value
        assertThatThrownBy {
            ActorContext.call(ActorScope(Actor.User(stranger), null)) { TenantContext.call(other.id) { topics.of(stranger, m) } }
        }.isInstanceOf(MeetingNotFoundException::class.java)
    }

    @Test
    fun `over HTTP, someone outside gets 404 before any byte, a member's hello lists user and meeting, a secretary's officers too`() {
        val d = deciding()
        val outsider = openOverHttp(session(user), d.meeting.id)
        assertThat(outsider.response.status).isEqualTo(404)
        assertThat(outsider.request.isAsyncStarted).isFalse()
        assertThat(outsider.response.contentAsString).doesNotStartWith(":").doesNotContain("event:")

        val member = openOverHttp(session(others[0]), d.meeting.id)
        assertThat(member.request.isAsyncStarted).isTrue()
        assertThat(member.response.contentType).startsWith("text/event-stream")
        assertThat(hello(member)).contains("\"topics\":[\"user\",\"meeting\"]")

        val officer = openOverHttp(session(secretary), d.meeting.id)
        assertThat(hello(officer)).contains("\"topics\":[\"user\",\"meeting\",\"officers\"]")
    }

    private fun hello(result: MvcResult): String = LiveCapture.parse(result.response.contentAsString).first { it.name == "hello" }.data

    @Test
    fun `an agenda revision and the meeting's start reach the audience as meeting agenda and meeting state`() {
        val (scheduled, _) = published()
        capture(others[0], scheduled.id).use { member ->
            val agendas = member.hints().count { it.name == "meeting.agenda" }
            asUser(secretary) {
                val section =
                    drafts
                        .draft(scheduled.id)
                        .sections
                        .single { it.title == "For decision" }
                        .id
                agendaItems.add(
                    scheduled.id,
                    drafts.draft(scheduled.id).version,
                    ItemInput(ItemKind.ITEM, sectionId = section, title = "Capital plan", minutes = 10),
                )
                publisher.publish(scheduled.id, drafts.draft(scheduled.id).version, "Revision two", true)
            }
            val agenda =
                member
                    .await("meeting.agenda", count = agendas + 1)
                    .filter { it.name == "meeting.agenda" }
                    .drop(agendas)
                    .single()
            assertThat(body(agenda)).isEqualTo(mapOf("meetingId" to scheduled.id.toString(), "revision" to 2))
            val now = meeting(scheduled.id)
            val states = member.hints().count { it.name == "meeting.state" }
            asUser(secretary) { lifecycle.start(now.id, now.version) }
            val state =
                member
                    .await("meeting.state", count = states + 1)
                    .filter { it.name == "meeting.state" }
                    .drop(states)
                    .first()
            assertThat(body(state)).isEqualTo(mapOf("meetingId" to scheduled.id.toString()))
        }
    }

    @Test
    fun `a running meeting's changes arrive once after commit with their fields only, the recused director learns no item and no canary`() {
        val d = deciding { meeting, items -> declareOn(meeting, items.getValue(CREDIT), director) }
        val m = d.meeting.id
        val member = capture(others[0], m)
        val recused = capture(director, m)
        val officer = capture(secretary, m)
        val all = listOf(member, recused, officer)

        step(all, "meeting.attendance") { arrive(d.meeting, voting) }
        step(all, "meeting.progress") { asUser(secretary) { attendance.progress(m, d.credit) } }
        step(all, "meeting.declarations") {
            asUser(director2) {
                declarations.declare(
                    m,
                    d.appetite,
                    com.memo.meeting.internal
                        .DeclareInput(CANARY_NATURE),
                )
            }
        }
        val vote = step(all, "meeting.votes") { opened(m, d.credit, motion(CANARY_MOTION)) }
        step(all, "meeting.votes") { cast(others[0], vote.id, BallotChoice.FOR) }
        step(all, "meeting.decisions") { closeVote(vote.id) }
        val second = step(all, "meeting.votes") { opened(m, d.appetite, motion(CANARY_MOTION)) }
        step(all, "meeting.votes") { asUser(secretary) { votes.cancel(second.id, voteRow(second.id).version, "Worded wrongly") } }
        step(listOf(officer), "meeting.notes") { asUser(secretary) { notes.save(m, d.appetite, 0, CANARY_NOTES) } }

        val progress = member.hints().single { it.name == "meeting.progress" }
        assertThat(body(progress)).isEqualTo(mapOf("meetingId" to m.toString(), "itemId" to d.credit.toString(), "seq" to 1))
        val notesHint = officer.hints().single { it.name == "meeting.notes" }
        assertThat(body(notesHint)).isEqualTo(mapOf("meetingId" to m.toString(), "itemId" to d.appetite.toString(), "seq" to 1))
        listOf(member, recused).forEach { capture ->
            assertThat(capture.hints().map { it.name }).doesNotContain("meeting.notes")
        }
        // Every hint carries only its kind's fields; the recused director's stream no id but the meeting's, the current
        // item's and its own stream's, and no canary, as no one's does.
        all.forEach { capture ->
            capture.hints().forEach { hint ->
                assertThat(body(hint).keys).describedAs(hint.toString()).isSubsetOf(FIELDS.getValue(hint.name))
                if (hint.name != "user.notifications") assertThat(body(hint)["meetingId"]).isEqualTo(m.toString())
            }
            assertThat(capture.text).doesNotContain(CANARY_MOTION, CANARY_NOTES, CANARY_NATURE, CREDIT, APPETITE)
        }
        val streamId = LiveCapture.parse(recused.text).first { it.name == "hello" }.let { body(it)["streamId"] as String }
        val ids = UUID_FORM.findAll(recused.text).map { it.value }.toSet()
        assertThat(ids).isSubsetOf(setOf(m.toString(), d.credit.toString(), streamId))
        assertThat(ids).doesNotContain(vote.id.toString(), second.id.toString(), director.id.value.toString(), d.appetite.toString())
        all.forEach { it.close() }
    }

    /**
     * Runs [action] and waits for one more hint named [kind] on every one of [captures]; then, after a quiet spell, checks
     * that the action brought exactly one hint of that kind.
     */
    private fun <T> step(
        captures: List<LiveCapture>,
        kind: String,
        action: () -> T,
    ): T {
        val before = captures.map { c -> c.hints().count { it.name == kind } }
        val result = action()
        captures.zip(before).forEach { (capture, count) -> capture.await(kind, count + 1) }
        Thread.sleep(QUIET.toMillis())
        captures.zip(before).forEach { (capture, count) ->
            assertThat(capture.hints().count { it.name == kind }).describedAs("$kind once").isEqualTo(count + 1)
        }
        return result
    }

    @Suppress("UNCHECKED_CAST")
    private fun body(event: SseEvent): Map<String, Any?> = mapper.readValue(event.data, Map::class.java) as Map<String, Any?>

    private companion object {
        const val CANARY_MOTION = "CANARY-LIVE-MOTION that the facility be approved"
        const val CANARY_NOTES = "CANARY-LIVE-NOTES the chair asked about the collateral"
        const val CANARY_NATURE = "CANARY-LIVE-NATURE my cousin owns the borrower"
        val QUIET: Duration = Duration.ofMillis(300)
        val UUID_FORM = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

        /** The fields each kind may carry (design E07 §1.2). */
        val FIELDS =
            mapOf(
                "meeting.state" to setOf("meetingId", "version"),
                "meeting.agenda" to setOf("meetingId", "revision"),
                "meeting.attendance" to setOf("meetingId"),
                "meeting.progress" to setOf("meetingId", "itemId", "seq"),
                "meeting.declarations" to setOf("meetingId"),
                "meeting.votes" to setOf("meetingId"),
                "meeting.decisions" to setOf("meetingId"),
                "meeting.notes" to setOf("meetingId", "itemId", "seq"),
                // The user's own bell (E07 T3), when a step notifies them: no field at all.
                "user.notifications" to emptySet(),
            )
    }
}
