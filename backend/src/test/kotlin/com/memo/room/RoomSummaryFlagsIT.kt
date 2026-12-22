package com.memo.room

import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import java.util.UUID

/**
 * The room summary's flags for the screens (web review B1, B2, S5):
 * - `canSeeSignOffs`: the caller may read the tracker;
 * - `mySignOff`: the caller is an invitee with their own sign-off part, an invited officer included;
 * - each matter's `changedInRevision`: the revision in which its papers last changed, so "the documents changed since"
 *   flags only the sign-offs given on other papers of that matter.
 * Also the lists' `timeZone` (web review S14) and a closed room's own sign-offs in the agenda's order (web review N3).
 */
class RoomSummaryFlagsIT : RoomFixture() {
    @Test
    fun `an invited chair signs off from the officers' view, the secretary not invited has no sign-off part`() {
        val (room, matters) = openRoom(CREDIT, invitees = listOf(d1, chair))

        val chairs = read("/api/v1/meetings/${room.id}/room", chair.session).json()
        assertThat(chairs["canSeeSignOffs"].asBoolean()).isTrue()
        assertThat(chairs["mySignOff"].asBoolean()).isTrue()
        assertThat(chairs["items"][0]["mayReview"].asBoolean()).isTrue()
        assertThat(signOff(chair, room, matters.single())).hasStatus(HttpStatus.CREATED)
        assertThat(read("/api/v1/meetings/${room.id}/room", chair.session).json()["items"][0]["mine"]["choice"].asString())
            .isEqualTo("APPROVE")

        val secretarys = read("/api/v1/meetings/${room.id}/room", secretary.session).json()
        assertThat(secretarys["canSeeSignOffs"].asBoolean()).isTrue()
        assertThat(secretarys["mySignOff"].asBoolean()).isFalse()

        val invitees = read("/api/v1/meetings/${room.id}/room", d1.session).json()
        assertThat(invitees["canSeeSignOffs"].asBoolean()).isFalse()
        assertThat(invitees["mySignOff"].asBoolean()).isTrue()
        // The lists carry the room's clock (web review S14).
        assertThat(read("/api/v1/me/review-rooms", d1.session).json()["rooms"][0]["timeZone"].asString()).isEqualTo(DHAKA)
        assertThat(read("/api/v1/forums/$brc/review-rooms", secretary.session).json()["rooms"][0]["timeZone"].asString()).isEqualTo(DHAKA)

        // Closed: the chair keeps their own sign-off part; an invitee who gave none has nothing to show.
        assertThat(roomAction("close-room", row(room.id))).hasStatusOk()
        val closed = read("/api/v1/meetings/${room.id}/room", chair.session).json()
        assertThat(closed["mySignOff"].asBoolean()).isTrue()
        assertThat(closed["items"][0]["mayReview"].asBoolean()).isFalse()
        assertThat(read("/api/v1/meetings/${room.id}/room", d1.session).json()["mySignOff"].asBoolean()).isFalse()
    }

    @Test
    fun `a matter's papers changed in a later revision flag that matter only`() {
        val (draft) = draftRoom(CREDIT, LIQUIDITY)
        assertThat(invite(draft, d1)).hasStatusOk()
        assertThat(roomAction("open-room", draft)).hasStatusOk()
        val room = row(draft.id)
        val (credit, liquidity) =
            read(
                "/api/v1/meetings/${room.id}/room",
                d1.session,
            ).json()["items"].list().map { it["itemId"].asString() }
        // Liquidity first: the closed summary still lists them in the agenda's order (web review N3).
        listOf(liquidity, credit).forEach { assertThat(signOff(d1, room, UUID.fromString(it))).hasStatus(HttpStatus.CREATED) }

        fun changed(person: Person): Map<String, Int> =
            read("/api/v1/meetings/${room.id}/room", person.session).json()["items"].list().associate {
                it["itemId"].asString() to it["changedInRevision"].asInt()
            }
        assertThat(changed(d1)).containsExactlyInAnyOrderEntriesOf(mapOf(credit to 1, liquidity to 1))

        // Revision 2 adds a paper to the credit matter only.
        paper(row(room.id), UUID.fromString(credit), upload(row(room.id), "addendum.pdf"))
        asUser(secretary.account) { publisher.publish(room.id, version(row(room.id)), "An addendum to the proposal", true) }
        assertThat(changed(d1)).containsExactlyInAnyOrderEntriesOf(mapOf(credit to 2, liquidity to 1))
        val tracker = read("/api/v1/meetings/${room.id}/room/sign-offs", secretary.session).json()["items"]
        assertThat(tracker.list().associate { it["itemId"].asString() to it["changedInRevision"].asInt() })
            .containsExactlyInAnyOrderEntriesOf(mapOf(credit to 2, liquidity to 1))
        // Both sign-offs were given on revision 1: only the credit one was given on other papers.
        val mine =
            read("/api/v1/meetings/${room.id}/room", d1.session).json()["items"].list().associate {
                it["itemId"].asString() to
                    it["mine"]["revision"].asInt()
            }
        assertThat(mine).containsExactlyInAnyOrderEntriesOf(mapOf(credit to 1, liquidity to 1))

        assertThat(roomAction("close-room", row(room.id))).hasStatusOk()
        val closed = read("/api/v1/meetings/${room.id}/room", d1.session).json()
        assertThat(closed["items"].list().map { it["itemId"].asString() }).containsExactly(credit, liquidity)
        assertThat(closed["items"].list().map { it["changedInRevision"].asInt() }).containsExactly(2, 1)
    }
}
