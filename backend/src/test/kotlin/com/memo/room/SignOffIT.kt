package com.memo.room

import com.memo.meeting.DeclarationIntent
import com.memo.meeting.internal.Declarations
import com.memo.meeting.internal.DeclareInput
import com.memo.room.internal.SignOffInput
import com.memo.room.internal.SignOffs
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.Audit
import com.memo.testsupport.FreshFactor
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.time.Duration
import java.util.UUID

/**
 * Sign-offs (Phase 5 E09 T4, design §1.2–§1.3, §3): an invitee who sees a matter in full signs off with a fresh second
 * factor; a later one supersedes it and the tracker shows the history; the same key twice is one sign-off; recused or
 * not invited, refused; closed, frozen, and the invitee keeps their own sign-offs only. The tracker is the officers'.
 */
class SignOffIT : RoomFixture() {
    @Autowired lateinit var signOffs: SignOffs

    @Autowired lateinit var declarations: Declarations

    @Test
    fun `an invitee approves, then declines with a comment, the latest stands and the tracker shows both`() {
        val (room, matters) = openRoom(CREDIT)
        val item = matters.single()
        val approved = signOff(d1, room, item)
        assertThat(approved).hasStatus(HttpStatus.CREATED)
        assertThat(approved.json()["revision"].asInt()).isEqualTo(1)
        val audit = Audit.assertAudited(tenant.id, "room.signoff", room.id.toString(), d1.id.toString())
        assertThat(audit.toString()).contains("APPROVE")

        assertThat(signOff(d1, room, item, "DECLINE").errors()).containsExactly("comment:REQUIRED")
        assertThat(signOff(d1, room, item, "DECLINE", "Collateral is thin")).hasStatus(HttpStatus.CREATED)
        // The comment is kept on the sign-off and its hash only in the audit.
        assertThat(Audit.entries(tenant.id).filter { it.action == "room.signoff" }.joinToString()).doesNotContain("Collateral is thin")

        val tracker = read("/api/v1/meetings/${room.id}/room/sign-offs", secretary.session).json()["items"][0]["rows"]
        val rows = (0 until tracker.size()).associate { tracker[it]["userId"].asString() to tracker[it] }
        assertThat(rows.getValue(d1.id.toString())["state"].asString()).isEqualTo("DECLINE")
        assertThat(rows.getValue(d1.id.toString())["comment"].asString()).isEqualTo("Collateral is thin")
        assertThat(rows.getValue(d1.id.toString())["history"].size()).isEqualTo(1)
        assertThat(rows.getValue(d2.id.toString())["state"].asString()).isEqualTo("PENDING")

        val summary = read("/api/v1/meetings/${room.id}/room", d1.session).json()
        assertThat(summary["state"].asString()).isEqualTo("OPEN")
        assertThat(summary["items"][0]["mine"]["choice"].asString()).isEqualTo("DECLINE")
        assertThat(summary.absent("counts")).isTrue()
        val counts = read("/api/v1/meetings/${room.id}/room", secretary.session).json()["counts"]
        assertThat(listOf("approve", "decline", "pending").map { counts[it].asInt() }).containsExactly(0, 1, 1)
        // The tracker is not an invitee's.
        read("/api/v1/meetings/${room.id}/room/sign-offs", d1.session).notFound()
    }

    @Test
    fun `the same key twice is one sign-off, a stale second factor is refused unless the type asks for none`() {
        val (room, matters) = openRoom(CREDIT)
        val item = matters.single()
        val key = UUID.randomUUID().toString()
        assertThat(signOff(d1, room, item, key = key)).hasStatus(HttpStatus.CREATED)
        assertThat(signOff(d1, room, item, key = key)).hasStatus(HttpStatus.CREATED)
        assertThat(rows(room.id)).isEqualTo(1L)

        val stale =
            runCatching {
                FreshFactor.signedIn(tenant.id.value, d2.id, Duration.ofHours(2)) {
                    asUser(d2.account) { signOffs.signOff(room.id, item, SignOffInput(SignOffChoice.APPROVE, null), null) }
                }
            }.exceptionOrNull()
        assertThat(stale.toString()).contains("StepUpRequired")
        assertThat(rows(room.id)).isEqualTo(1L)
    }

    @Test
    fun `a recused invitee or a secretary not invited is refused, others see nothing, a closed room is frozen`() {
        val (room, matters) = openRoom(CREDIT, LIQUIDITY)
        val (credit, liquidity) = matters
        asUser(d2.account) { declarations.declare(room.id, credit, DeclareInput(NATURE, DeclarationIntent.LEAVE)) }
        assertThat(signOff(d2, room, credit)).hasStatus(HttpStatus.FORBIDDEN)
        assertThat(signOff(d2, room, liquidity)).hasStatus(HttpStatus.CREATED)
        assertThat(signOff(secretary, room, credit)).hasStatus(HttpStatus.FORBIDDEN)
        signOff(d3, room, credit).notFound()
        signOff(outsider, room, credit).notFound()
        val tracker = read("/api/v1/meetings/${room.id}/room/sign-offs", secretary.session).json()["items"]
        val creditRows = tracker[0]["rows"]
        val d2Row = (0 until creditRows.size()).map { creditRows[it] }.single { it["userId"].asString() == d2.id.toString() }
        assertThat(d2Row["state"].asString()).isEqualTo("RECUSED")

        assertThat(roomAction("close-room", room)).hasStatusOk()
        assertThat(signOff(d1, room, credit).reason()).isEqualTo("ROOM_NOT_OPEN")
        signOff(d3, room, credit).notFound()
        val mine = read("/api/v1/meetings/${room.id}/room", d2.session).json()
        assertThat(mine["state"].asString()).isEqualTo("CLOSED")
        assertThat(mine.absent("title")).isTrue()
        assertThat(mine["items"].size()).isEqualTo(1)
        assertThat(mine["items"][0].absent("title")).isTrue()
        // Enough to say where and when it closed (T6/T7's closed page): the committee, the clock and the time.
        assertThat(mine["forumId"].asString()).isEqualTo(brc.toString())
        assertThat(mine["committee"].asString()).isEqualTo("Board Risk Committee")
        assertThat(mine["timeZone"].asString()).isEqualTo(DHAKA)
        assertThat(mine["endedAt"].asString()).isEqualTo(mine["closesAt"].asString())
        read("/api/v1/meetings/${room.id}/room", d3.session).notFound()
    }

    @Test
    fun `withdrawn once open, an invitee keeps their sign-offs and when, never the reason, and a withdrawn draft is nobody's`() {
        val (room, matters) = openRoom(CREDIT)
        assertThat(signOff(d1, room, matters.single())).hasStatus(HttpStatus.CREATED)
        val open = read("/api/v1/meetings/${room.id}/room", d1.session).json()
        assertThat(open["title"].asString()).isNotBlank()
        assertThat(open.absent("endedAt")).isTrue()
        assertThat(read("/api/v1/me/review-rooms", d1.session).json()["rooms"][0]["title"].asString()).isEqualTo(open["title"].asString())

        assertThat(roomAction("withdraw", room, """{"reason":"The borrower withdrew the request"}""")).hasStatusOk()
        val mine = read("/api/v1/meetings/${room.id}/room", d1.session)
        assertThat(mine.json()["state"].asString()).isEqualTo("WITHDRAWN")
        assertThat(mine.json().absent("title")).isTrue()
        assertThat(mine.json()["endedAt"].asString()).isNotBlank()
        assertThat(mine.json()["items"][0]["mine"]["choice"].asString()).isEqualTo("APPROVE")
        assertThat(mine.response.contentAsString).doesNotContain("borrower")
        // d2 was invited and gave nothing: the state, no sign-offs. Others see nothing.
        assertThat(read("/api/v1/meetings/${room.id}/room", d2.session).json()["items"].size()).isZero()
        read("/api/v1/meetings/${room.id}/room", d3.session).notFound()
        assertThat(read("/api/v1/meetings/${room.id}/room", secretary.session).json()["state"].asString()).isEqualTo("WITHDRAWN")

        val (draft) = draftRoom(CREDIT)
        assertThat(invite(draft, d1)).hasStatusOk()
        assertThat(roomAction("withdraw", draft, """{"reason":"Not needed"}""")).hasStatusOk()
        read("/api/v1/meetings/${draft.id}/room", d1.session).notFound()
    }

    @Test
    fun `my review rooms list the open rooms I am invited to with what is pending, and the committee's list is the officers'`() {
        val (room, matters) = openRoom(CREDIT, LIQUIDITY)
        assertThat(signOff(d1, room, matters[0])).hasStatus(HttpStatus.CREATED)
        val mine = read("/api/v1/me/review-rooms", d1.session).json()["rooms"]
        assertThat(mine.size()).isEqualTo(1)
        assertThat(mine[0]["pending"].asInt()).isEqualTo(1)
        assertThat(mine[0]["committee"].asString()).isEqualTo("Board Risk Committee")
        assertThat(read("/api/v1/me/review-rooms", d3.session).json()["rooms"].size()).isZero()

        val (draft) = draftRoom(CREDIT)
        val officers = read("/api/v1/forums/$brc/review-rooms", secretary.session).json()["rooms"]
        assertThat((0 until officers.size()).map { officers[it]["meetingId"].asString() }).contains(room.id.toString(), draft.id.toString())
        val invitee = read("/api/v1/forums/$brc/review-rooms", d1.session).json()["rooms"]
        assertThat((0 until invitee.size()).map { invitee[it]["meetingId"].asString() }).containsExactly(room.id.toString())
        assertThat(invitee[0].absent("invitees")).isTrue()
        assertThat(read("/api/v1/forums/$brc/review-rooms", d3.session).json()["rooms"].size()).isZero()
        read("/api/v1/forums/$brc/review-rooms", outsider.session).notFound()
    }

    @Test
    fun `two sign-offs superseding the same one, one wins, the other is a conflict`() {
        val (room, matters) = openRoom(CREDIT)
        val item = matters.single()
        assertThat(signOff(d1, room, item)).hasStatus(HttpStatus.CREATED)
        val first =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.long("select count(*) from room_signoff where supersedes_id is null and meeting_id = ?", room.id)
            }
        assertThat(first).isEqualTo(1L)
        // A second first sign-off (as a race would make it) breaks the unique index: a conflict, nothing written.
        val raced =
            runCatching {
                transactions.inTenant(tenant.id) {
                    tenantDsl.current().execute(
                        "insert into room_signoff (id, tenant_id, meeting_id, item_id, user_id, revision, choice, created_at) " +
                            "values (?, ?, ?, ?, ?, 1, 'APPROVE', now())",
                        UUID.randomUUID(),
                        tenant.id.value,
                        room.id,
                        item,
                        d1.id,
                    )
                }
            }.exceptionOrNull()
        assertThat(raced).isNotNull()
        assertThat(rows(room.id)).isEqualTo(1L)
    }

    private fun rows(meetingId: UUID): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c -> c.long("select count(*) from room_signoff where meeting_id = ?", meetingId) }

    companion object {
        const val NATURE = "My brother-in-law is a director of Meghna Cement"
    }
}
