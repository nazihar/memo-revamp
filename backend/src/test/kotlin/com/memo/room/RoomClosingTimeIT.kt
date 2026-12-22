package com.memo.room

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.RoomLifecycle
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * A room's closing time is the end of it (review S3, N6, N1): written to the whole minute, so the close timer keyed to the
 * second finds it; from that time nobody signs off or reads it as an invitee, whether or not the close has run (the timer
 * late, the scheduler down): the invitee sees the closed room's own sign-offs only, their lists leave it out, and it is
 * not extended or reminded. The timer still closes it. A draft's invitee learns nothing of it, not even that it is not
 * open.
 */
class RoomClosingTimeIT : RoomFixture() {
    @Autowired lateinit var rooms: RoomLifecycle

    @Test
    fun `a closing time is kept to the whole minute, created, opened and extended`() {
        val (draft) = draftRoom(CREDIT)
        assertThat(invite(draft, d1)).hasStatusOk()
        assertThat(roomAction("open-room", draft, """{"closesAt":"${closes(3)}:30.5"}""")).hasStatusOk()
        val opened = row(draft.id).endsAt
        assertThat(opened).isEqualTo(opened.truncatedTo(ChronoUnit.MINUTES))
        assertThat(roomAction("extend-room", draft, """{"closesAt":"${closes(4)}:59.999"}""")).hasStatusOk()
        val extended = row(draft.id).endsAt
        assertThat(extended).isEqualTo(extended.truncatedTo(ChronoUnit.MINUTES)).isAfter(opened)
        val created = UUID.fromString(createRoom(fields = """"title":"$ROOM","closesAt":"${closes(2)}:07"""").json()["id"].asString())
        assertThat(row(created).endsAt.epochSecond % 60).isZero()
    }

    @Test
    fun `past its closing time an open room is closed to its invitees before the close runs, and the timer closes it`() {
        val (room, matters) = openRoom(CREDIT)
        val item = matters.single()
        assertThat(signOff(d1, room, item)).hasStatus(HttpStatus.CREATED)
        val paper = read("/api/v1/meetings/${room.id}/agenda", d2.session)
        assertThat(paper).hasStatusOk()
        // The closing time passes; the room is still SCHEDULED (no timer ran), and its time carries a fraction of a second.
        commit(
            "update meeting set starts_at = date_trunc('second', now()) - interval '61 minutes', " +
                "ends_at = date_trunc('second', now()) - interval '1 minute' + interval '0.5 second' where id = ?",
            room.id,
        )
        assertThat(row(room.id).status).isEqualTo(MeetingStatus.SCHEDULED)

        assertThat(signOff(d2, room, item).reason()).isEqualTo("ROOM_NOT_OPEN")
        assertThat(signOff(d1, room, item, "DECLINE", "Changed my mind").reason()).isEqualTo("ROOM_NOT_OPEN")
        read("/api/v1/meetings/${room.id}/agenda", d2.session).notFound()
        read("/api/v1/meetings/${room.id}", d2.session).notFound()
        assertThat(read("/api/v1/me/review-rooms", d1.session).json()["rooms"].size()).isZero()
        assertThat(read("/api/v1/forums/$brc/review-rooms", d1.session).json()["rooms"].size()).isZero()
        val mine = read("/api/v1/meetings/${room.id}/room", d1.session).json()
        assertThat(mine["state"].asString()).isEqualTo("CLOSED")
        assertThat(mine["items"].size()).isEqualTo(1)
        read("/api/v1/meetings/${room.id}/room", d2.session).let { assertThat(it.json()["items"].size()).isZero() }
        // The officers see it as closed; it is not extended (review N6) or reminded.
        assertThat(read("/api/v1/meetings/${room.id}/room", secretary.session).json()["state"].asString()).isEqualTo("CLOSED")
        assertThat(roomAction("extend-room", room, """{"closesAt":"${closes(5)}"}""").reason()).isEqualTo("ROOM_NOT_OPEN")
        assertThat(post("/api/v1/meetings/${room.id}/remind-reviewers", secretary.session).reason()).isEqualTo("WRONG_STATE")
        // The closed room's tracker still lists who never signed off.
        val rows = read("/api/v1/meetings/${room.id}/room/sign-offs", secretary.session).json()["items"][0]["rows"]
        val states = (0 until rows.size()).associate { rows[it]["userId"].asString() to rows[it]["state"].asString() }
        assertThat(states).containsEntry(d1.id.toString(), "APPROVE").containsEntry(d2.id.toString(), "PENDING")

        // The timer for its time (keyed to the second) closes it.
        val epoch = row(room.id).endsAt.epochSecond
        assertThat(system { rooms.closeAtDeadline(room.id, Instant.ofEpochSecond(epoch)) }).isTrue()
        assertThat(row(room.id).status).isEqualTo(MeetingStatus.CLOSED)
    }

    @Test
    fun `a draft's invitee learns nothing of it, not even that it is not open`() {
        val (draft, matters) = draftRoom(CREDIT)
        assertThat(invite(draft, d1)).hasStatusOk()
        signOff(d1, draft, matters.single()).notFound()
        read("/api/v1/meetings/${draft.id}/room", d1.session).notFound()
        // Its officers knew it: not open.
        assertThat(signOff(secretary, draft, matters.single()).reason()).isEqualTo("ROOM_NOT_OPEN")
    }

    private fun <T> system(block: () -> T): T =
        TenantContext.call(tenant.id) { ActorContext.asSystem("room-close") { transactions.inTenant(tenant.id, block) } }
}
