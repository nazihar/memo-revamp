package com.memo.meeting.internal.formal

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.identity.UserSummaries
import com.memo.meeting.internal.AgendaGuard
import com.memo.meeting.internal.AgendaRows
import com.memo.meeting.internal.ItemRow
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.meeting.internal.MeetingRelation
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.actorOrNull
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode.REQUIRED
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/** A top-level item of the meeting, as it could go along. */
data class CarriedItemResponse(
    @field:Schema(requiredMode = REQUIRED) val id: UUID,
    /** Null when it is a memo the viewer may not see. */
    val title: String?,
    /** Its papers, those of its sub-items included. */
    @field:Schema(requiredMode = REQUIRED) val papers: Int,
    /** Null: it can go along. */
    val staysBehind: StaysBehind?,
    /** Only the people named may read it, or one of its papers, sub-items included: at a committee its officers can too. */
    @field:Schema(requiredMode = REQUIRED) val limited: Boolean,
)

/** What changes when the committee holds the meeting (ADR-0088). */
data class CommitteeTermsResponse(
    /** BECOME before the invitation went out: the meeting itself; CONTINUE after it: a new one that carries on from it. */
    @field:Schema(requiredMode = REQUIRED) val kind: CommitteeRequestKind,
    @field:Schema(requiredMode = REQUIRED) val forumId: UUID,
    @field:Schema(requiredMode = REQUIRED) val committee: String,
    /** How many sit on the committee on the meeting's day (today, for a new one). */
    @field:Schema(requiredMode = REQUIRED) val members: Int,
    @field:Schema(requiredMode = REQUIRED) val chairAgrees: Boolean,
    @field:Schema(requiredMode = REQUIRED) val classificationId: UUID,
    /** The viewer is its secretary: it happens at once. */
    @field:Schema(requiredMode = REQUIRED) val yours: Boolean,
    /** False: the committee has no secretary who could take the meeting. */
    @field:Schema(requiredMode = REQUIRED) val possible: Boolean,
    /** The items, in order. */
    @field:Schema(requiredMode = REQUIRED) val items: List<CarriedItemResponse>,
)

data class CommitteeRequestResponse(
    @field:Schema(requiredMode = REQUIRED) val id: UUID,
    @field:Schema(requiredMode = REQUIRED) val kind: CommitteeRequestKind,
    @field:Schema(requiredMode = REQUIRED) val forumId: UUID,
    @field:Schema(requiredMode = REQUIRED) val committee: String,
    @field:Schema(requiredMode = REQUIRED) val status: CommitteeRequestStatus,
    @field:Schema(requiredMode = REQUIRED) val askedAt: Instant,
    /** Why it was declined. */
    val reason: String?,
    /** The committee's meeting, once accepted, if the viewer may open it. */
    val meetingId: UUID?,
)

/** A meeting linked with this one, which the viewer may open. */
data class LinkedMeetingResponse(
    @field:Schema(requiredMode = REQUIRED) val meetingId: UUID,
    /** "MCC 2/2027", or its title; null when it has neither yet. */
    val name: String?,
    /** Null: held without a committee. */
    val committee: String?,
    @field:Schema(requiredMode = REQUIRED) val startsAt: Instant,
)

data class MeetingCommitteeResponse(
    /** The latest request, for the organiser. */
    val request: CommitteeRequestResponse?,
    /** The committees' meetings that carry on from this one. */
    @field:Schema(requiredMode = REQUIRED) val continuedIn: List<LinkedMeetingResponse>,
    /** The meeting this committee's one carries on from. */
    val continues: LinkedMeetingResponse?,
)

/** A meeting a secretary's committee is asked to hold: what they need to decide, before the meeting opens to them. */
data class WaitingCommitteeRequestResponse(
    @field:Schema(requiredMode = REQUIRED) val id: UUID,
    @field:Schema(requiredMode = REQUIRED) val kind: CommitteeRequestKind,
    @field:Schema(requiredMode = REQUIRED) val forumId: UUID,
    @field:Schema(requiredMode = REQUIRED) val committee: String,
    @field:Schema(requiredMode = REQUIRED) val from: String,
    val message: String?,
    val title: String?,
    @field:Schema(requiredMode = REQUIRED) val startsAt: Instant,
    @field:Schema(requiredMode = REQUIRED) val endsAt: Instant,
    @field:Schema(requiredMode = REQUIRED) val timeZone: String,
    /** What goes along of its agenda. */
    @field:Schema(requiredMode = REQUIRED) val items: Int,
    @field:Schema(requiredMode = REQUIRED) val papers: Int,
    /** The people who stay as guests. */
    @field:Schema(requiredMode = REQUIRED) val guests: List<String>,
    @field:Schema(requiredMode = REQUIRED) val classificationId: UUID,
    /** The number it would take ("MCC 2/2027"), when that is known. */
    val becomes: String?,
    /** Send as If-Match with the answer. */
    @field:Schema(requiredMode = REQUIRED) val version: Long,
)

data class CommitteeAcceptedResponse(
    /** The committee's meeting: the same one, or the new one. */
    @field:Schema(requiredMode = REQUIRED) val meetingId: UUID,
)

/** Requests to make a meeting formal as their organiser and the committee's secretary read them, inside a tenant transaction. */
@Component
class CommitteeRequestReads(
    private val requests: CommitteeRequests,
    private val store: CommitteeRequestStore,
    private val meetings: MeetingStore,
    private val guard: MeetingGuard,
    private val access: MeetingAccess,
    private val hosting: CommitteeHosting,
    private val agendas: AgendaGuard,
    private val carried: CarriedItems,
    private val memos: CarriedMemos,
    private val directory: ForumDirectory,
    private val users: UserSummaries,
) {
    fun terms(
        meetingId: UUID,
        forumId: UUID,
    ): CommitteeTermsResponse {
        val meeting = guard.requireOrganised(meetingId)
        val kind = kindFor(meeting)
        val host = hosting.asked(forumId, meeting) ?: throw MeetingNotFoundException("committee")
        val kept = hosting.kept(meeting, host)
        val secretaries = hosting.secretaries(host)
        val rows = agendas.rows(meetingId)
        return CommitteeTermsResponse(
            kind = kind,
            forumId = forumId,
            committee = host.forum.name,
            members = kept.members.size,
            chairAgrees = host.chairAgrees,
            classificationId = host.level,
            yours = actorOrNull() in secretaries,
            possible = secretaries.isNotEmpty(),
            items = rows?.let { carried(kind, it, host, kept) }.orEmpty(),
        )
    }

    /** The items of [rows] in order, a sub-item only when it stays behind while its item can go. */
    private fun carried(
        kind: CommitteeRequestKind,
        rows: AgendaRows,
        host: Hosting,
        kept: KeptPeople,
    ): List<CarriedItemResponse> {
        val me = checkNotNull(actorOrNull())
        val closed = agendas.closed(rows)

        fun of(item: ItemRow): CarriedItemResponse {
            val open = item.id !in closed
            val papers = if (open) rows.papersOf(item.id) else 0
            return CarriedItemResponse(item.id, item.title.takeIf { open }, papers, behind(kind, item, host, kept, me), limited(rows, item))
        }
        return rows.top().flatMap { item ->
            val own = of(item)
            val subs =
                rows.items
                    .filter { it.parentId == item.id }
                    .sortedBy { it.position }
                    .map(::of)
            listOf(own) +
                when {
                    own.staysBehind == null -> subs.filter { it.staysBehind != null }

                    // In the meeting itself they take the place of the memo that comes off; else they stay with it.
                    kind == CommitteeRequestKind.BECOME -> subs

                    else -> emptyList()
                }
        }
    }

    private fun limited(
        rows: AgendaRows,
        item: ItemRow,
    ): Boolean {
        val family = rows.items.filter { it.id == item.id || it.parentId == item.id }
        val ids = family.map { it.id }.toSet()
        return family.any { it.restrictedTo != null } || rows.papers.any { it.itemId in ids && it.restrictedTo != null }
    }

    fun state(meetingId: UUID): MeetingCommitteeResponse {
        val (_, relation) = guard.requireVisible(meetingId)
        val rows = store.of(meetingId)
        val next = rows.filter { it.kind == CommitteeRequestKind.CONTINUE }.mapNotNull { it.resultMeetingId }
        return MeetingCommitteeResponse(
            request = rows.firstOrNull()?.takeIf { relation == MeetingRelation.ORGANISER }?.let(::response),
            continuedIn = linked(next),
            continues = linked(listOfNotNull(store.continuedBy(meetingId)?.meetingId)).firstOrNull(),
        )
    }

    /** The request [id] the actor just made; 404 on a repeated call once somebody else runs the meeting. */
    fun own(id: UUID): CommitteeRequestResponse {
        val row = checkNotNull(store.find(id))
        val organiser = meetings.find(row.meetingId)?.organiserId
        if (organiser != null && organiser != actorOrNull()) throw MeetingNotFoundException()
        return response(row)
    }

    fun waiting(): List<WaitingCommitteeRequestResponse> {
        val mine =
            actorOrNull()
                ?.let { directory.rolesOf(it) }
                .orEmpty()
                .filterValues { it == ForumRole.SECRETARY }
                .keys
        return requests.waiting(mine).map { (meeting, row, host) -> waiting(meeting, row, host) }
    }

    private fun waiting(
        meeting: MeetingRow,
        row: CommitteeRequestRow,
        host: Hosting,
    ): WaitingCommitteeRequestResponse {
        val kept = hosting.kept(meeting, host)
        val rows = agendas.rows(meeting.id)
        val along =
            rows?.top().orEmpty().filter {
                (row.kind == CommitteeRequestKind.BECOME || it.id in row.itemIds) && behind(row.kind, it, host, kept, row.askedBy) == null
            }
        return WaitingCommitteeRequestResponse(
            id = row.id,
            kind = row.kind,
            forumId = row.forumId,
            committee = host.forum.name,
            from = names(listOf(row.askedBy)).firstOrNull().orEmpty(),
            message = row.message,
            title = meeting.title,
            startsAt = meeting.startsAt,
            endsAt = meeting.endsAt,
            timeZone = meeting.zone.id,
            items = along.size,
            papers = along.sumOf { checkNotNull(rows).papersOf(it.id) },
            guests = names(kept.guests),
            classificationId = host.level,
            becomes = if (row.kind == CommitteeRequestKind.BECOME) hosting.nextLabel(host.forum, meeting.date) else null,
            version = row.version,
        )
    }

    /** Why [item] stays behind: in the meeting itself an item only some may see keeps their names, and only a memo can. */
    private fun behind(
        kind: CommitteeRequestKind,
        item: ItemRow,
        host: Hosting,
        kept: KeptPeople,
        asker: UUID,
    ): StaysBehind? =
        when (kind) {
            CommitteeRequestKind.BECOME -> memos.staysBehind(item, host.forum.id, asker)
            CommitteeRequestKind.CONTINUE -> carried.staysBehind(item, host, kept.audience, asker)
        }

    private fun response(row: CommitteeRequestRow) =
        CommitteeRequestResponse(
            id = row.id,
            kind = row.kind,
            forumId = row.forumId,
            committee = directory.forum(row.forumId)?.name.orEmpty(),
            status = row.status,
            askedAt = row.askedAt,
            reason = row.reason,
            meetingId = linked(listOfNotNull(row.resultMeetingId)).firstOrNull()?.meetingId,
        )

    /** Those of the meetings [ids] the actor may open, by start. */
    private fun linked(ids: Collection<UUID>): List<LinkedMeetingResponse> {
        val rows = meetings.findAll(ids)
        val seen = access.relations(rows)
        val forums = directory.forums(rows.mapNotNull { it.forumId })
        return rows
            .filter { it.id in seen }
            .map { LinkedMeetingResponse(it.id, it.label ?: it.title, forums[it.forumId]?.name, it.startsAt) }
    }

    private fun names(ids: Collection<UUID>): List<String> =
        users
            .of(ids)
            .values
            .map { it.displayName }
            .sortedBy { it.lowercase() }
}

private fun AgendaRows.top() =
    sections.sortedBy { it.position }.flatMap { section ->
        items.filter { it.sectionId == section.id && it.parentId == null }.sortedBy { it.position }
    }

private fun AgendaRows.papersOf(itemId: UUID): Int {
    val family = items.filter { it.id == itemId || it.parentId == itemId }.map { it.id }
    return papers.count { it.itemId in family }
}
