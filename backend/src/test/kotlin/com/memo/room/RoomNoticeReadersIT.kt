package com.memo.room

import com.memo.forum.ForumRole
import com.memo.forum.internal.MemberInput
import com.memo.meeting.DeclarationIntent
import com.memo.meeting.internal.Declarations
import com.memo.meeting.internal.DeclareInput
import com.memo.meeting.internal.ItemChange
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.query
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus

/**
 * Who a room's notices reach (review S1, S2, N4, N14): only people whose clearance reaches the room's level (a secretary
 * below a room classified above the committee, or an invitee whose clearance was lowered, hears nothing of it); a
 * sign-off only the secretaries who see the matter in full; and the closing counts per secretary, over the matters they
 * see in full and are not recused from, pending counted as the tracker counts it (an invitee kept from a matter is not
 * pending on it).
 */
class RoomNoticeReadersIT : RoomFixture() {
    @Autowired lateinit var declarations: Declarations

    private fun secretaryOf(clearance: Int): Person =
        person(clearance = clearance).also { p ->
            asUser(admin) { members.add(brc, MemberInput(userId = p.id, role = ForumRole.SECRETARY)) }
        }

    @Test
    fun `a room above a person's clearance tells them nothing, a secretary or an invitee`() {
        val low = secretaryOf(clearance = 0)
        val (draft, matters) = draftRoom(CREDIT, classificationId = levels()[1].id)
        assertThat(invite(draft, d1, d2)).hasStatusOk()
        assertThat(roomAction("open-room", draft)).hasStatusOk()
        val room = row(draft.id)
        read("/api/v1/meetings/${room.id}/room", low.session).notFound()

        assertThat(signOff(d1, room, matters.single())).hasStatus(HttpStatus.CREATED)
        assertThat(notified(secretary, "MEETING_ROOM_SIGNED_OFF")).isEqualTo(1L)
        assertThat(notified(low, "MEETING_ROOM_SIGNED_OFF")).isZero()

        clear(d2.id, 0)
        assertThat(roomAction("extend-room", room, """{"closesAt":"${closes(5)}"}""")).hasStatusOk()
        assertThat(notified(d1, "MEETING_ROOM_EXTENDED")).isEqualTo(1L)
        assertThat(notified(d2, "MEETING_ROOM_EXTENDED")).isZero()

        assertThat(roomAction("close-room", room, by = chair)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(roomAction("close-room", room)).hasStatusOk()
        assertThat(notified(low, "MEETING_ROOM_CLOSED")).isZero()
    }

    @Test
    fun `the closing counts are each secretary's own, without a matter they are recused from or people kept from one`() {
        val recused = secretaryOf(clearance = 1)
        val other = secretaryOf(clearance = 1)
        val (draft, matters) = draftRoom(CREDIT, LIQUIDITY)
        val (credit, liquidity) = matters
        assertThat(invite(draft, d1, d2)).hasStatusOk()
        // Only d1 reads the liquidity matter: d2 is never pending on it.
        change(row(draft.id), liquidity, ItemChange(LIQUIDITY, restrictedTo = listOf(d1.id)))
        assertThat(roomAction("open-room", draft)).hasStatusOk()
        val room = row(draft.id)
        asUser(recused.account) { declarations.declare(room.id, credit, DeclareInput(NATURE, DeclarationIntent.LEAVE)) }
        assertThat(signOff(d1, room, credit, "DECLINE", "Not on these terms")).hasStatus(HttpStatus.CREATED)
        assertThat(signOff(d2, room, credit)).hasStatus(HttpStatus.CREATED)
        assertThat(notified(recused, "MEETING_ROOM_SIGNED_OFF")).isZero()
        assertThat(notified(other, "MEETING_ROOM_SIGNED_OFF")).isEqualTo(2L)

        assertThat(roomAction("close-room", room)).hasStatusOk()
        // The recused secretary: the liquidity matter only, nobody signed off, d1 pending (d2 is kept from it).
        assertThat(closing(recused)).containsExactly("0", "0", "0", "1")
        // The other: both matters, one approval and one decline on the credit matter, d1 pending on the liquidity one.
        assertThat(closing(other)).containsExactly("1", "0", "1", "1")
    }

    /** [person]'s closing notice's counts: approve, comment, decline and pending. */
    private fun closing(person: Person): List<String> {
        val params =
            AppRoleJdbc
                .inTransaction(tenant.id) { c ->
                    c.query("select params::text from notification_item where user_id = ? and kind = 'MEETING_ROOM_CLOSED'", person.id) {
                        it.getString(1)
                    }
                }.single()
        val json = this.json.readTree(params)
        return listOf("approve", "comment", "decline", "pending").map { json[it].asString() }
    }

    private companion object {
        const val NATURE = "I sit on the borrower's board"
    }
}
