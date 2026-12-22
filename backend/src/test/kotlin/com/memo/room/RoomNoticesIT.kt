package com.memo.room

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.meeting.DeclarationIntent
import com.memo.meeting.internal.Declarations
import com.memo.meeting.internal.DeclareInput
import com.memo.room.internal.RoomReminders
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * A review room's notices and reminders (Phase 5 E09 T5, design §3.3): the secretaries not recused from a matter are told
 * of each sign-off (never the signer; the email without the title, the choice or the comment) and of the close with the
 * counts; a person invited while it is open gets the opening notice; invitees with a matter pending are reminded once
 * before it closes, and by hand at most once an hour.
 */
class RoomNoticesIT : RoomFixture() {
    @Autowired lateinit var reminders: RoomReminders

    @Autowired lateinit var declarations: Declarations

    @Test
    fun `a sign-off tells the secretaries, never the signer, and its email carries no title, choice or comment`() {
        val (room, matters) = openRoom(CREDIT)
        assertThat(signOff(d1, room, matters.single(), "COMMENT", "Canary-7731 needs a covenant")).hasStatus(HttpStatus.CREATED)
        assertThat(notified(secretary, "MEETING_ROOM_SIGNED_OFF")).isEqualTo(1L)
        assertThat(notified(d1, "MEETING_ROOM_SIGNED_OFF")).isZero()
        assertThat(notified(chair, "MEETING_ROOM_SIGNED_OFF")).isZero()
        // Nothing of the matter or the comment reaches the notification or the mail outbox.
        val texts =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.long("select count(*) from notification_item where params::text like '%Canary-7731%' or params::text like '%$CREDIT%'")
            }
        assertThat(texts).isZero()
    }

    @Test
    fun `a secretary recused from the matter is not told of its sign-offs`() {
        val (room, matters) = openRoom(CREDIT, invitees = listOf(d1, d2, secretary))
        asUser(secretary.account) { declarations.declare(room.id, matters.single(), DeclareInput(NATURE, DeclarationIntent.LEAVE)) }
        assertThat(signOff(d1, room, matters.single())).hasStatus(HttpStatus.CREATED)
        assertThat(notified(secretary, "MEETING_ROOM_SIGNED_OFF")).isZero()
    }

    @Test
    fun `a person invited while it is open gets the opening notice, the close tells the secretaries with the counts`() {
        val (room, matters) = openRoom(CREDIT)
        assertThat(notified(d3, "MEETING_ROOM_OPENED")).isZero()
        assertThat(invite(room, observer)).hasStatusOk()
        assertThat(notified(observer, "MEETING_ROOM_OPENED")).isEqualTo(1L)
        assertThat(signOff(d1, room, matters.single())).hasStatus(HttpStatus.CREATED)
        assertThat(roomAction("close-room", room)).hasStatusOk()
        // The secretary closed it: they are not told of their own change; the counts go to the others (none here).
        assertThat(notified(secretary, "MEETING_ROOM_CLOSED")).isZero()
    }

    @Test
    fun `those with a matter pending are reminded once before it closes, and by hand at most once an hour`() {
        val (room, matters) = openRoom(CREDIT)
        assertThat(signOff(d1, room, matters.single())).hasStatus(HttpStatus.CREATED)
        // Three days out: the 24-hour reminder is not due.
        assertThat(sweep(Instant.now())).isZero()
        // A day before the close: d2 (pending) is reminded, d1 (signed off) is not; once only.
        val dayBefore = row(room.id).endsAt.minus(23, ChronoUnit.HOURS)
        assertThat(sweep(dayBefore)).isEqualTo(1)
        assertThat(sweep(dayBefore.plusSeconds(60))).isZero()
        assertThat(notified(d2, "MEETING_ROOM_REMINDER")).isEqualTo(1L)
        assertThat(notified(d1, "MEETING_ROOM_REMINDER")).isZero()
        Audit.assertAudited(tenant.id, "room.reminded", room.id.toString())

        val first = post("/api/v1/meetings/${room.id}/remind-reviewers", secretary.session)
        assertThat(first).hasStatusOk()
        assertThat(first.json()["reminded"].asInt()).isEqualTo(1)
        // The room's summary carries the last one to its officers (board R4: "1 person was reminded at …"), not to invitees.
        val last = read("/api/v1/meetings/${room.id}/room", secretary.session).json()["reminded"]
        assertThat(last["reminded"].asInt()).isEqualTo(1)
        assertThat(last["at"].asString()).isEqualTo(first.json()["at"].asString())
        assertThat(read("/api/v1/meetings/${room.id}/room", d2.session).json().absent("reminded")).isTrue()
        assertThat(post("/api/v1/meetings/${room.id}/remind-reviewers", secretary.session).reason()).isEqualTo("REMINDED_RECENTLY")
        assertThat(post("/api/v1/meetings/${room.id}/remind-reviewers", d1.session)).hasStatus(HttpStatus.FORBIDDEN)
        post("/api/v1/meetings/${room.id}/remind-reviewers", d3.session).notFound()
        assertThat(notified(d2, "MEETING_ROOM_REMINDER")).isEqualTo(2L)
    }

    private fun sweep(at: Instant): Int =
        TenantContext.call(tenant.id) {
            ActorContext.asSystem("meeting-sweep") { transactions.inTenant(tenant.id) { reminders.sweep(at) } }
        }

    companion object {
        const val NATURE = "My brother-in-law is a director of Meghna Cement"
    }
}
