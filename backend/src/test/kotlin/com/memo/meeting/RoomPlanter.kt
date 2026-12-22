package com.memo.meeting

import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.ItemChange
import com.memo.meeting.internal.ItemInput
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.testsupport.Person
import com.memo.testsupport.ageSessionFactors
import org.assertj.core.api.Assertions.assertThat
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * A review room of the committee of [PaperFixture], planted for the leak suites (Phase 5 E09, the ROOM surface of
 * [PaperSurfaceRegistry]) as the room tests' `RoomFixture` makes one: created by the secretary through the meetings
 * endpoint (`kind` REVIEW, closing in three days), its matters in its one section with a paper each, then changed
 * (restricted, hidden, classified), its invitees added and the room opened through the room's endpoints.
 */
class RoomPlanter(
    private val f: PaperFixture,
    private val store: MeetingStore,
) {
    /** A matter: its title, its paper's title and content, and the change made to it once its paper is on it. */
    class Matter(
        val title: String,
        val paperTitle: String,
        val content: ByteArray,
        val change: ItemChange? = null,
    )

    /** An open room: its id, and its matters and their papers in the order given. */
    class Room(
        val id: UUID,
        val matters: List<UUID>,
        val papers: List<UUID>,
    )

    fun open(
        title: String,
        matters: List<Matter>,
        invitees: List<Person>,
    ): Room {
        val closes = LocalDateTime.now(DHAKA).plusDays(DAYS_OPEN).truncatedTo(ChronoUnit.MINUTES)
        val body = """{"kind":"REVIEW","timeZone":"${DHAKA.id}","title":${f.json.writeValueAsString(title)},"closesAt":"$closes"}"""
        val created = f.post("/api/v1/forums/${f.brc}/meetings", f.secretary.session, body)
        assertThat(created).hasStatus(HttpStatus.CREATED)
        val id = with(f) { UUID.fromString(created.json()["id"].asString()) }
        f.asUser(f.secretary.account) { f.starts.start(id, AgendaOrigin.TEMPLATE, null) }
        val section =
            f.asUser(f.secretary.account) {
                f.views
                    .draft(id)
                    .sections
                    .single()
                    .id
            }
        val items = mutableListOf<UUID>()
        val papers = mutableListOf<UUID>()
        matters.forEachIndexed { n, matter ->
            val input = ItemInput(ItemKind.ITEM, sectionId = section, title = matter.title, minutes = MINUTES)
            val item = f.asUser(f.secretary.account) { f.items.add(id, f.version(row(id)), input) }
            papers += f.paper(row(id), item, f.upload(row(id), "matter-$n.pdf", matter.content), matter.paperTitle)
            items += item
        }
        val ids = invitees.joinToString(",") { "\"${it.id}\"" }
        assertThat(f.post("/api/v1/meetings/$id/invitees", f.secretary.session, """{"userIds":[$ids]}""")).hasStatusOk()
        // A restriction must name people in the room's audience, so the changes follow the invitations.
        matters.zip(items).forEach { (matter, item) -> matter.change?.let { f.change(row(id), item, it) } }
        val headers = mapOf("If-Match" to "\"${row(id).version}\"", "Idempotency-Key" to UUID.randomUUID().toString())
        assertThat(f.send(HttpMethod.POST, "/api/v1/meetings/$id/open-room", f.secretary, "{}", headers)).hasStatusOk()
        return Room(id, items, papers)
    }

    /** [person] signs off on [item] of [room] over HTTP, their second factor made fresh first. */
    fun signOff(
        person: Person,
        room: Room,
        item: UUID,
        choice: String,
        comment: String? = null,
    ): MvcTestResult {
        ageSessionFactors(person.session, issuedAt = Instant.now())
        val text = comment?.let { ""","comment":${f.json.writeValueAsString(it)}""" }.orEmpty()
        return f.post("/api/v1/meetings/${room.id}/items/$item/sign-offs", person.session, """{"choice":"$choice"$text}""")
    }

    fun row(id: UUID): MeetingRow = f.transactions.readInTenant(f.tenant.id) { checkNotNull(store.find(id)) }

    /**
     * Every read and change of the room module's ROOM surface on [room] as [person] (design E09 §3): the room page, the
     * officers' tracker, a sign-off on [matter], "My review rooms" and the committee's rooms. Their answers, whatever the
     * status; a caller checks them.
     */
    fun calls(
        room: Room,
        matter: UUID,
        person: Person,
    ): List<MvcTestResult> =
        listOf(
            f.read("/api/v1/meetings/${room.id}/room", person.session),
            f.read("/api/v1/meetings/${room.id}/room/sign-offs", person.session),
            signOff(person, room, matter, "COMMENT", "A comment of the probe"),
            f.read("/api/v1/me/review-rooms", person.session),
            f.read("/api/v1/forums/${f.brc}/review-rooms", person.session),
            f.read("/api/v1/meetings/${room.id}/agenda", person.session),
        )

    private companion object {
        val DHAKA: ZoneId = ZoneId.of("Asia/Dhaka")
        const val DAYS_OPEN = 3L
        const val MINUTES = 15
    }
}
