package com.memo.room

import com.memo.common.authz.Permission
import com.memo.meeting.DeclarationIntent
import com.memo.meeting.internal.Declarations
import com.memo.meeting.internal.DeclareInput
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus

/**
 * Who reads others' sign-offs (review S9, the owner's decision of 2026-12-22: "sign-offs visible to the secretaries and
 * chair only; each invitee sees their own"): the tracker, the room's counts and the committee list's `signedOff` are the
 * committee's secretaries' and chair's; a holder of `forums.manage` alone runs the room (it is theirs to manage, invite and
 * remind) but reads none of them. The committee list counts only the matters the officer may read (review N11), and a
 * person removed and invited again is one row (review S5).
 */
class RoomSignOffReadersIT : RoomFixture() {
    @Autowired lateinit var declarations: Declarations

    /** A holder of `forums.manage` with no seat on the committee. */
    private fun manager(): Person =
        person(clearance = 1).also { p ->
            asUser(admin) { access.grantCustom(p.id, "Committee managers", setOf(Permission.FORUMS_MANAGE)) }
        }

    @Test
    fun `the secretary and the chair read others' sign-offs, forums manage alone runs the room without them`() {
        val (room, matters) = openRoom(CREDIT)
        assertThat(signOff(d1, room, matters.single(), "DECLINE", "Canary-5512 too much exposure")).hasStatus(HttpStatus.CREATED)
        val manager = manager()

        val summary = read("/api/v1/meetings/${room.id}/room", manager.session)
        assertThat(summary).hasStatusOk()
        assertThat(summary.json()["mayManage"].asBoolean()).isTrue()
        assertThat(summary.json().absent("counts")).isTrue()
        assertThat(summary.json()["canSeeSignOffs"].asBoolean()).isFalse()
        val tracker = read("/api/v1/meetings/${room.id}/room/sign-offs", manager.session)
        assertThat(tracker).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(tracker.reason()).isEqualTo("SECRETARIES_AND_CHAIR")
        assertThat(tracker.response.contentAsString).doesNotContain("Canary-5512")
        val listed = read("/api/v1/forums/$brc/review-rooms", manager.session).json()["rooms"][0]
        assertThat(listed["invitees"].asInt()).isEqualTo(2)
        assertThat(listed.absent("signedOff")).isTrue()
        // Running it stays theirs.
        assertThat(post("/api/v1/meetings/${room.id}/remind-reviewers", manager.session)).hasStatusOk()
        assertThat(read("/api/v1/meetings/${room.id}/invitees", manager.session)).hasStatusOk()
        // The last reminder (how many were still pending) is the seated officers' too.
        assertThat(read("/api/v1/meetings/${room.id}/room", manager.session).json().absent("reminded")).isTrue()

        listOf(secretary, chair).forEach { seated ->
            val theirs = read("/api/v1/meetings/${room.id}/room/sign-offs", seated.session)
            assertThat(theirs).hasStatusOk()
            assertThat(theirs.response.contentAsString).contains("Canary-5512")
            val mine = read("/api/v1/meetings/${room.id}/room", seated.session).json()
            assertThat(mine["counts"]["decline"].asInt()).isEqualTo(1)
            assertThat(mine["canSeeSignOffs"].asBoolean()).isTrue()
            assertThat(mine["reminded"]["reminded"].asInt()).isEqualTo(1)
            assertThat(read("/api/v1/forums/$brc/review-rooms", seated.session).json()["rooms"][0]["signedOff"].asInt()).isEqualTo(1)
        }
        // An invitee reads their own only.
        read("/api/v1/meetings/${room.id}/room/sign-offs", d1.session).notFound()
        assertThat(read("/api/v1/meetings/${room.id}/room", d2.session).response.contentAsString).doesNotContain("Canary-5512")
    }

    @Test
    fun `the committee list counts sign-offs only on the matters the officer may read`() {
        val (room, matters) = openRoom(CREDIT, LIQUIDITY)
        val (credit, liquidity) = matters
        asUser(secretary.account) { declarations.declare(room.id, credit, DeclareInput(NATURE, DeclarationIntent.LEAVE)) }
        assertThat(signOff(d1, room, credit)).hasStatus(HttpStatus.CREATED)

        fun signedOff(person: Person): Int =
            read("/api/v1/forums/$brc/review-rooms", person.session).json()["rooms"][0]["signedOff"].asInt()
        // The secretary is recused from the only matter signed off on: they learn nothing of it, not even a count.
        assertThat(signedOff(secretary)).isZero()
        assertThat(signedOff(chair)).isEqualTo(1)
        assertThat(signOff(d2, room, liquidity)).hasStatus(HttpStatus.CREATED)
        assertThat(signedOff(secretary)).isEqualTo(1)
        assertThat(signedOff(chair)).isEqualTo(2)
    }

    @Test
    fun `a person removed and invited again is one row of the tracker and of the invitees`() {
        val (room, matters) = openRoom(CREDIT)
        assertThat(signOff(d2, room, matters.single())).hasStatus(HttpStatus.CREATED)
        assertThat(uninvite(room, d2)).hasStatusOk()
        assertThat(invite(room, d2)).hasStatusOk()

        val rows = read("/api/v1/meetings/${room.id}/room/sign-offs", secretary.session).json()["items"][0]["rows"]
        val ofD2 = (0 until rows.size()).map { rows[it] }.filter { it["userId"].asString() == d2.id.toString() }
        assertThat(ofD2).hasSize(1)
        assertThat(ofD2.single()["state"].asString()).isEqualTo("APPROVE")
        val invitees = read("/api/v1/meetings/${room.id}/invitees", secretary.session).json()["invitees"]
        val listed = (0 until invitees.size()).map { invitees[it] }.filter { it["userId"].asString() == d2.id.toString() }
        assertThat(listed).hasSize(1)
        assertThat(listed.single().absent("removedAt")).isTrue()
    }

    private companion object {
        const val NATURE = "My cousin is the borrower's finance director"
    }
}
