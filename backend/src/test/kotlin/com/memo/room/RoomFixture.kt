package com.memo.room

import com.memo.meeting.PaperFixture
import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.RoomCloseTimer
import com.memo.testsupport.Person
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Review rooms of the Board Risk Committee of [PaperFixture] (Phase 5 E09): created through the meetings endpoint with
 * `kind` REVIEW, matters added with a paper each, invitees added and the room opened, extended, closed and withdrawn
 * through their endpoints by the secretary. The close timer is the test's to run (test contexts share the scheduler).
 */
abstract class RoomFixture : PaperFixture() {
    @Autowired lateinit var meetingStore: MeetingStore

    @Autowired lateinit var closeTimer: RoomCloseTimer

    @BeforeEach
    fun timerOff() {
        closeTimer.jobs = false
    }

    @AfterEach
    fun timerBack() {
        closeTimer.jobs = true
    }

    /** Posts a review room of the committee as [by]: closing in three days, or [fields]. */
    fun createRoom(
        by: Person = secretary,
        fields: String = """"title":"$ROOM","closesAt":"${closes(3)}"""",
    ): MvcTestResult = post("/api/v1/forums/$brc/meetings", by.session, """{"kind":"REVIEW","timeZone":"$DHAKA",$fields}""")

    /** A time [days] from now on the committee's clock, to the minute. */
    fun closes(days: Long): LocalDateTime = LocalDateTime.now(ZoneId.of(DHAKA)).plusDays(days).truncatedTo(ChronoUnit.MINUTES)

    /**
     * A draft room with [matters] in its one section, each with a paper; the room and the matters' ids. [classificationId]:
     * the room's level (none: the committee's).
     */
    fun draftRoom(
        vararg matters: String = arrayOf(CREDIT),
        classificationId: UUID? = null,
    ): Pair<MeetingRow, List<UUID>> {
        val level = classificationId?.let { ""","classificationId":"$it"""" }.orEmpty()
        val id = UUID.fromString(createRoom(fields = """"title":"$ROOM","closesAt":"${closes(3)}"$level""").json()["id"].asString())
        asUser(secretary.account) { starts.start(id, AgendaOrigin.TEMPLATE, null) }
        val items =
            matters.map { title ->
                val item = matter(row(id), title)
                paper(row(id), item, upload(row(id), "$title.pdf"))
                item
            }
        return row(id) to items
    }

    /** An open room with [matters] and [invitees]. */
    fun openRoom(
        vararg matters: String = arrayOf(CREDIT),
        invitees: List<Person> = listOf(d1, d2),
    ): Pair<MeetingRow, List<UUID>> {
        val (draft, items) = draftRoom(*matters)
        assertThat(invite(draft, *invitees.toTypedArray())).hasStatusOk()
        assertThat(roomAction("open-room", draft)).hasStatusOk()
        return row(draft.id) to items
    }

    /** A matter in the room's one section. */
    fun matter(
        room: MeetingRow,
        title: String,
    ): UUID =
        asUser(secretary.account) {
            val section =
                views
                    .draft(room.id)
                    .sections
                    .single()
                    .id
            items.add(room.id, version(room), ItemInput(ItemKind.ITEM, sectionId = section, title = title, minutes = 15))
        }

    fun invite(
        room: MeetingRow,
        vararg people: Person,
        by: Person = secretary,
    ): MvcTestResult {
        val ids = people.joinToString { "\"${it.id}\"" }
        return post("/api/v1/meetings/${room.id}/invitees", by.session, """{"userIds":[$ids]}""")
    }

    fun uninvite(
        room: MeetingRow,
        person: Person,
        by: Person = secretary,
    ): MvcTestResult =
        mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/meetings/${room.id}/invitees/${person.id}", by.session, "", emptyMap())

    /** POSTs [action] on [room] at its current version. */
    fun roomAction(
        action: String,
        room: MeetingRow,
        body: String = "{}",
        by: Person = secretary,
    ): MvcTestResult =
        mvc.sendJson(
            HttpMethod.POST,
            tenant,
            "/api/v1/meetings/${room.id}/$action",
            by.session,
            body,
            mapOf("If-Match" to "\"${row(room.id).version}\"", "Idempotency-Key" to UUID.randomUUID().toString()),
        )

    /** [person] signs off on [item] of [room] over HTTP (a fresh session: their second factor is fresh). */
    fun signOff(
        person: Person,
        room: MeetingRow,
        item: UUID,
        choice: String = "APPROVE",
        comment: String? = null,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult {
        val body = if (comment == null) """{"choice":"$choice"}""" else """{"choice":"$choice","comment":"$comment"}"""
        return post("/api/v1/meetings/${room.id}/items/$item/sign-offs", person.session, body, key)
    }

    fun row(id: UUID): MeetingRow = transactions.readInTenant(tenant.id) { checkNotNull(meetingStore.find(id)) }

    /** The 409 reason of a refused answer. */
    fun MvcTestResult.reason(): String? = json()["reason"]?.asString()

    fun MvcTestResult.notFound() = assertThat(this).hasStatus(HttpStatus.NOT_FOUND)

    companion object {
        const val ROOM = "Credit proposals of December"
        const val DHAKA = "Asia/Dhaka"
        const val CREDIT = "Credit facility for Meghna Cement"
        const val LIQUIDITY = "Revised liquidity policy"
    }
}
