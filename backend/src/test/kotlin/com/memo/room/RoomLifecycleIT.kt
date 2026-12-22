package com.memo.room

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.forum.RoomPolicy
import com.memo.forum.internal.ForumTypeLifecycle
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.RoomLifecycle
import com.memo.testsupport.Audit
import com.memo.testsupport.MeetingEventsRecorder
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.time.ZoneId

/**
 * A review room's life (Phase 5 E09 T3, design §1.3): opened with a matter, a paper and invitees, it publishes revision 1
 * without the chair's agreement, takes its number in its own series and prompts its invitees to declare; extended, the old
 * timer does nothing and the new one closes it; closed by hand or at the time, or withdrawn, nothing moves it again. The
 * committee type's room policy bounds the closing time and is checked as the type is.
 */
class RoomLifecycleIT : RoomFixture() {
    @Autowired lateinit var rooms: RoomLifecycle

    @Autowired lateinit var typeVersions: ForumTypeLifecycle

    @Test
    fun `opened, it publishes revision 1 without the chair, numbers it R1 and asks the invitees to declare`() {
        val (draft) = draftRoom(CREDIT, LIQUIDITY)
        assertThat(roomAction("open-room", draft).reason()).isEqualTo("NO_INVITEES")
        assertThat(invite(draft, d1, d2)).hasStatusOk()
        assertThat(roomAction("open-room", draft, """{"closesAt":"${closes(31)}"}""").errors()).containsExactly("closesAt:RANGE")
        assertThat(roomAction("close-room", draft).reason()).isEqualTo("WRONG_STATE")

        assertThat(roomAction("open-room", draft, """{"closesAt":"${closes(3)}"}""")).hasStatusOk()
        val room = row(draft.id)
        assertThat(room.status).isEqualTo(MeetingStatus.SCHEDULED)
        assertThat(room.label).isEqualTo("BRC R1/${room.date.year}")
        assertThat(room.endsAt).isEqualTo(closes(3).atZone(ZoneId.of(DHAKA)).toInstant())
        assertThat(asUser(secretary.account) { views.draft(room.id) }.currentRevision).isEqualTo(1)
        assertThat(MeetingEventsRecorder.CHANGED.filter { it.meetingId == room.id }.map { it.change })
            .contains(MeetingChange.NUMBERED, MeetingChange.ROOM_OPENED)
        Audit.assertAudited(tenant.id, "room.opened", room.id.toString(), secretary.id.toString())
        assertThat(listOf(d1, d2).map { notified(it, "MEETING_DECLARATIONS_DUE") }).containsOnly(1L)
        assertThat(listOf(d1, d2).map { notified(it, "MEETING_ROOM_OPENED") }).containsOnly(1L)
        assertThat(notified(d3, "MEETING_ROOM_OPENED")).isZero()
        assertThat(roomAction("open-room", room).reason()).isEqualTo("WRONG_STATE")

        // Meetings keep their own series.
        val (other) = draftRoom(CREDIT)
        assertThat(invite(other, d1)).hasStatusOk()
        assertThat(roomAction("open-room", other)).hasStatusOk()
        assertThat(row(other.id).label).isEqualTo("BRC R2/${room.date.year}")
    }

    @Test
    fun `a room with no paper is not opened`() {
        val id = java.util.UUID.fromString(createRoom().json()["id"].asString())
        asUser(secretary.account) { starts.start(id, com.memo.meeting.internal.AgendaOrigin.TEMPLATE, null) }
        matter(row(id), CREDIT)
        assertThat(invite(row(id), d1)).hasStatusOk()
        assertThat(roomAction("open-room", row(id)).reason()).isEqualTo("NO_PAPERS")
    }

    @Test
    fun `extended, the old closing time does nothing and the new one closes it at the deadline`() {
        val (room) = openRoom(CREDIT)
        val first = row(room.id).endsAt
        assertThat(roomAction("extend-room", room, """{"closesAt":"${closes(2)}"}""").errors()).containsExactly("closesAt:RANGE")
        assertThat(roomAction("extend-room", room, """{"closesAt":"${closes(40)}"}""").errors()).containsExactly("closesAt:RANGE")
        assertThat(roomAction("extend-room", room, """{"closesAt":"${closes(5)}"}""")).hasStatusOk()
        val later = row(room.id).endsAt
        assertThat(later).isAfter(first)
        Audit.assertAudited(tenant.id, "room.extended", room.id.toString(), secretary.id.toString())
        assertThat(notified(d1, "MEETING_ROOM_EXTENDED")).isEqualTo(1L)

        // The old timer: the time moved. The new one before its time: not yet.
        assertThat(system { rooms.closeAtDeadline(room.id, first) }).isFalse()
        assertThat(system { rooms.closeAtDeadline(room.id, later) }).isFalse()
        assertThat(row(room.id).status).isEqualTo(MeetingStatus.SCHEDULED)

        // Its time passed (the sweep finds it): closed by DEADLINE, the invitees' reading ends.
        pastClose(room.id)
        assertThat(system { rooms.closeOverdue() }).isEqualTo(1)
        assertThat(row(room.id).status).isEqualTo(MeetingStatus.CLOSED)
        val closed = Audit.assertAudited(tenant.id, "room.closed", room.id.toString())
        assertThat(closed.toString()).contains("DEADLINE")
        read("/api/v1/meetings/${room.id}", d1.session).notFound()
        assertThat(notified(secretary, "MEETING_ROOM_CLOSED")).isEqualTo(1L)
        // Nothing moves it again.
        listOf("open-room", "extend-room", "close-room").forEach {
            assertThat(roomAction(it, room, """{"closesAt":"${closes(6)}"}""").reason()).isEqualTo("WRONG_STATE")
        }
        assertThat(roomAction("withdraw", room, """{"reason":"Too late"}""").reason()).isEqualTo("WRONG_STATE")
        assertThat(system { rooms.closeOverdue() }).isZero()
    }

    @Test
    fun `closed by hand or withdrawn, its invitees stop reading it, a draft withdrawn tells nobody`() {
        val (room) = openRoom(CREDIT)
        assertThat(roomAction("close-room", room, by = d1)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(roomAction("close-room", room, by = chair)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(roomAction("close-room", room)).hasStatusOk()
        assertThat(row(room.id).status).isEqualTo(MeetingStatus.CLOSED)
        assertThat(Audit.assertAudited(tenant.id, "room.closed", room.id.toString(), secretary.id.toString()).toString()).contains("HAND")

        val (open) = openRoom(CREDIT)
        assertThat(roomAction("withdraw", open, """{"reason":"Superseded by a meeting"}""")).hasStatusOk()
        assertThat(row(open.id).status).isEqualTo(MeetingStatus.CANCELLED)
        val withdrawn = Audit.assertAudited(tenant.id, "room.withdrawn", open.id.toString(), secretary.id.toString())
        // The reason is kept as its hash only.
        assertThat(withdrawn.toString()).doesNotContain("Superseded by a meeting")
        assertThat(notified(d1, "MEETING_ROOM_WITHDRAWN")).isEqualTo(1L)
        read("/api/v1/meetings/${open.id}", d1.session).notFound()

        val (draft) = draftRoom(CREDIT)
        assertThat(invite(draft, d3)).hasStatusOk()
        assertThat(roomAction("withdraw", draft, """{"reason":"Not needed"}""")).hasStatusOk()
        assertThat(notified(d3, "MEETING_ROOM_WITHDRAWN")).isZero()
    }

    @Test
    fun `the committee type's room policy is checked and kept with each version`() {
        val type = asUser(admin) { forums.get(brc) }.typeId
        val draft = asUser(admin) { typeVersions.newDraft(type) }
        assertThat(draft.settings.rooms).isEqualTo(RoomPolicy())
        val bad = draft.settings.copy(rooms = RoomPolicy(maxDays = 91, reminderHours = 169))
        val problems = runCatching { asUser(admin) { typeVersions.replace(type, draft.number, draft.revision, bad) } }.exceptionOrNull()
        assertThat(problems.toString()).contains("rooms/maxDays", "rooms/reminderHours")
        val good = draft.settings.copy(rooms = RoomPolicy(maxDays = 7, reminderHours = 0, stepUpToSignOff = false))
        val saved = asUser(admin) { typeVersions.replace(type, draft.number, draft.revision, good) }
        assertThat(saved.settings.rooms).isEqualTo(good.rooms)
    }

    private fun <T> system(block: () -> T): T =
        TenantContext.call(tenant.id) { ActorContext.asSystem("room-close") { transactions.inTenant(tenant.id, block) } }

    /** Moves [id]'s closing time a minute into the past, as the app role (test set-up the API cannot make). */
    private fun pastClose(id: java.util.UUID) {
        commit(
            "update meeting set starts_at = date_trunc('second', now()) - interval '61 minutes', " +
                "ends_at = date_trunc('second', now()) - interval '1 minute' where id = ?",
            id,
        )
    }
}
