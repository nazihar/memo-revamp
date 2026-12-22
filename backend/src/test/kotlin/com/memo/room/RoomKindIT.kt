package com.memo.room

import com.memo.common.web.RefusedException
import com.memo.forum.AgendaSectionKind
import com.memo.forum.OutcomeKind
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.SectionInput
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.signIn
import com.memo.voting.internal.MotionInput
import com.memo.voting.internal.Votes
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * The review room as a meeting (Phase 5 E09 T2, design §1.1–§1.2, §3.1): created through the meetings endpoint with `kind`
 * REVIEW as a draft with one section of matters; its audience is its invitees only (cleared for its level), who read it
 * while it is open and nothing after; uninvited members, `forum.read` and other tenants see nothing of it. Every meeting
 * action refuses it, and the meeting lists leave it out.
 */
class RoomKindIT : RoomFixture() {
    @Autowired lateinit var votes: Votes

    @Test
    fun `a secretary creates a draft room with a title and a closing time in range, and nobody else may`() {
        val created = createRoom()
        assertThat(created).hasStatus(HttpStatus.CREATED)
        val body = created.json()
        assertThat(listOf("kind", "status", "mode").map { body[it].asString() }).containsExactly("REVIEW", "DRAFT", "ONLINE")
        Audit.assertAudited(tenant.id, "room.created", body["id"].asString(), secretary.id.toString())

        assertThat(createRoom(fields = """"closesAt":"${closes(3)}"""").errors()).containsExactly("title:REQUIRED")
        // The committee type's longest stay is 30 days by default.
        assertThat(createRoom(fields = """"title":"$ROOM","closesAt":"${closes(31)}"""").errors()).containsExactly("closesAt:RANGE")
        assertThat(createRoom(by = d1)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(createRoom(by = outsider)).hasStatus(HttpStatus.NOT_FOUND)
        // Without a closing time it closes at the type's longest stay.
        assertThat(createRoom(fields = """"title":"$ROOM"""")).hasStatus(HttpStatus.CREATED)
    }

    @Test
    fun `its agenda is one section of matters, no other section, no standing item or break, no members-only part`() {
        val (room, matters) = draftRoom(CREDIT)
        val draft = asUser(secretary.account) { views.draft(room.id) }
        assertThat(draft.sections).hasSize(1)
        assertThat(draft.sections.single().title).isEqualTo("For review")
        assertThat(matters).hasSize(1)
        assertRefused("REVIEW_ROOM") {
            asUser(secretary.account) {
                sections.add(room.id, version(room), SectionInput("More", AgendaSectionKind.STANDARD, membersOnly = false), null)
            }
        }
        val section = draft.sections.single().id
        val standing =
            runCatching {
                asUser(secretary.account) {
                    items.add(room.id, version(room), ItemInput(ItemKind.BREAK, sectionId = section, minutes = 10))
                }
            }.exceptionOrNull()
        assertThat(standing).isNotNull()
    }

    @Test
    fun `invitees cleared for its level see it while it is open only, members not invited, readers and outsiders never`() {
        val (draft, matters) = draftRoom(CREDIT)
        assertThat(invite(draft, d1, d2)).hasStatusOk()
        // A draft is the officers' only.
        listOf(d1, d2, d3, auditor, outsider).forEach { read("/api/v1/meetings/${draft.id}", it.session).notFound() }
        assertThat(read("/api/v1/meetings/${draft.id}", secretary.session)).hasStatusOk()
        assertThat(read("/api/v1/meetings/${draft.id}/invitees", secretary.session).json()["invitees"].size()).isEqualTo(2)
        assertThat(read("/api/v1/meetings/${draft.id}/invitees", d1.session)).hasStatus(HttpStatus.NOT_FOUND)

        assertThat(roomAction("open-room", draft)).hasStatusOk()
        val room = row(draft.id)
        assertThat(room.label).isEqualTo("BRC R1/${room.date.year}")
        val paper = agenda(d1, room)["sections"][0]["items"][0]["papers"][0]["id"].asString()
        assertThat(open(d1, room, UUID.fromString(paper))).hasStatusOk()
        assertThat(read("/api/v1/meetings/${room.id}/invitees", d1.session)).hasStatus(HttpStatus.FORBIDDEN)
        listOf(d3, auditor, outsider, observer).forEach {
            read("/api/v1/meetings/${room.id}", it.session).notFound()
            agendaOf(it, room).notFound()
        }
        // Another tenant sees nothing of it.
        val other = registry.aTestTenant(transactions, settings, "rooms-other", mfaRequired = false)
        val password = aPassword()
        val stranger = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, stranger.email, password)
        assertThat(
            mvc
                .get()
                .uri("/api/v1/meetings/${room.id}")
                .with(com.memo.testsupport.onHost(other.slug))
                .cookie(session)
                .exchange(),
        ).hasStatus(HttpStatus.NOT_FOUND)

        // Removed, an invitee's access ends at once.
        assertThat(uninvite(room, d2)).hasStatusOk()
        read("/api/v1/meetings/${room.id}", d2.session).notFound()

        assertThat(roomAction("close-room", room)).hasStatusOk()
        read("/api/v1/meetings/${room.id}", d1.session).notFound()
        open(d1, room, UUID.fromString(paper)).notFound()
        assertThat(read("/api/v1/meetings/${room.id}", secretary.session)).hasStatusOk()
        assertThat(matters).hasSize(1)
    }

    @Test
    fun `an invitee must be an active user cleared for the room's level, at most a hundred at once`() {
        val confidential = levels()[1].id
        val created = createRoom(fields = """"title":"$ROOM","classificationId":"$confidential","closesAt":"${closes(3)}"""")
        val room = row(UUID.fromString(created.json()["id"].asString()))
        assertThat(invite(room, d3).errors()).containsExactly("userIds/0:NOT_CLEARED")
        assertThat(invite(room).errors()).containsExactly("userIds:REQUIRED")
        val many = (1..101).joinToString { "\"${UUID.randomUUID()}\"" }
        assertThat(post("/api/v1/meetings/${room.id}/invitees", secretary.session, """{"userIds":[$many]}""").errors())
            .contains("userIds:TOO_MANY")
        assertThat(invite(room, d1, by = d1)).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(invite(room, d1)).hasStatusOk()
        // Inviting again leaves them as they are; an audit entry per change, ids only.
        assertThat(invite(room, d1).json()["invitees"].size()).isEqualTo(1)
        Audit.assertAudited(tenant.id, "room.invitees.changed", room.id.toString(), secretary.id.toString())
    }

    @Test
    fun `every meeting action refuses a room, and the meeting lists leave it out`() {
        val (room, matters) = openRoom(CREDIT)
        assertThat(roomAction("schedule", room).reason()).isEqualTo("REVIEW_ROOM")
        assertThat(roomAction("start", room).reason()).isEqualTo("REVIEW_ROOM")
        assertThat(roomAction("circulate", room).reason()).isEqualTo("NOT_CIRCULATION")
        val item = matters.single()
        assertRefused("REVIEW_ROOM") {
            asUser(secretary.account) { votes.prepare(room.id, item, MotionInput("That it be approved.", OutcomeKind.APPROVED)) }
        }
        // The room actions refuse a meeting.
        val ordinary = meeting()
        assertThat(roomAction("open-room", ordinary).reason()).isEqualTo("NOT_REVIEW_ROOM")
        assertThat(invite(ordinary, d1).reason()).isEqualTo("NOT_REVIEW_ROOM")

        val listed = read("/api/v1/forums/$brc/meetings", secretary.session).json()["items"]
        assertThat((0 until listed.size()).map { listed[it]["id"].asString() })
            .contains(ordinary.id.toString())
            .doesNotContain(room.id.toString())
        val mine = read("/api/v1/me/meetings", d1.session).json()
        assertThat((0 until mine.size()).map { mine[it]["id"].asString() }).doesNotContain(room.id.toString())
        assertThat(read("/api/v1/meetings/${room.id}/calendar.ics", d1.session).response.status).isNotEqualTo(HttpStatus.OK.value())
        val invitations =
            AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from meeting_invitation where meeting_id = ?", room.id) }
        assertThat(invitations)
            .isZero()
        assertThat(row(room.id).status).isEqualTo(MeetingStatus.SCHEDULED)
    }

    private fun assertRefused(
        reason: String,
        block: () -> Any?,
    ) = assertThatThrownBy { block() }.isInstanceOfSatisfying(RefusedException::class.java) { assertThat(it.reason).isEqualTo(reason) }
}
