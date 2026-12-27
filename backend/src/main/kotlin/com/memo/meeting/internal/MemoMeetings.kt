package com.memo.meeting.internal

import com.memo.identity.UserSummaries
import com.memo.meeting.MeetingStatus
import com.memo.meeting.OpenMeetings
import com.memo.memo.MemoAtMeetings
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/** "Shall they see this memo?": people of a meeting who cannot read it, for one who may share it. Never the meeting's title. */
data class MemoMeetingRequestResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val organiser: PersonResponse,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val people: List<PersonResponse>,
    /** How many papers of the memo they would read. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val papers: Int,
)

/** A meeting without a committee the memo is on, for its people; and for the memo's other readers if the organiser allows it. */
data class MemoMeetingResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    /** For the people of the meeting: the link to it. */
    val meetingId: UUID?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val title: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: MeetingStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    /** The item's number on the agenda, for the people of the meeting. */
    val number: String?,
    /** What was agreed on it, once shared. */
    val agreed: String?,
)

data class MemoMeetingsResponse(
    /** For the memo's author, co-authors and approvers. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val requests: List<MemoMeetingRequestResponse>,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetings: List<MemoMeetingResponse>,
    /** Its papers, for someone about to take it to a meeting. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val papers: Int,
)

/** The meetings without a committee a memo is on, as its page shows them (ADR-0086, board 6). Inside a tenant transaction. */
@Service
class MemoMeetings(
    private val memos: MemoAtMeetings,
    private val store: ItemMemoStore,
    private val access: ItemMemoAccess,
    private val meetings: MeetingStore,
    private val relations: MeetingAccess,
    private val open: OpenMeetings,
    private val guard: AgendaGuard,
    private val seen: SeenItems,
    private val users: UserSummaries,
) {
    /** For a reader of [memoId]; 404 for anyone else. */
    fun of(memoId: UUID): MemoMeetingsResponse {
        val held = memos.forAgenda(memoId) ?: throw MeetingNotFoundException("memo")
        val rows = store.ofMemo(memoId).values
        val byId = meetings.findAll(rows.map { it.meetingId }.toSet()).associateBy { it.id }
        val dated = rows.mapNotNull { row -> byId[row.meetingId]?.let { row to it } }.sortedBy { it.second.startsAt }
        val papers = memos.standing(memoId)?.files?.size ?: 0
        return MemoMeetingsResponse(
            requests = if (held.mayShare) requests(dated, papers) else emptyList(),
            meetings = listed(dated),
            papers = papers,
        )
    }

    private fun requests(
        dated: List<Pair<ItemMemoRow, MeetingRow>>,
        papers: Int,
    ): List<MemoMeetingRequestResponse> =
        dated
            .filter { (row, meeting) -> AgendaChanges.of(meeting.status) != AgendaChanges.NONE && row.withdrawnAt == null }
            .mapNotNull { (row, meeting) ->
                val waiting = access.people(meeting, listOf(row)).getValue(row.itemId).waiting
                val organiserId = checkNotNull(meeting.organiserId)
                val names = users.names(waiting + organiserId)
                val people = waiting.map { PersonResponse(it, names[it].orEmpty()) }.sortedBy { it.name }
                MemoMeetingRequestResponse(
                    itemId = row.itemId,
                    organiser = PersonResponse(organiserId, names[organiserId].orEmpty()),
                    startsAt = meeting.startsAt,
                    timeZone = meeting.zone.id,
                    people = people,
                    papers = papers,
                ).takeIf { people.isNotEmpty() }
            }

    private fun listed(dated: List<Pair<ItemMemoRow, MeetingRow>>): List<MemoMeetingResponse> {
        val mine = relations.relations(dated.map { it.second })
        val agreed = open.agreedOn(dated.map { it.first.itemId })
        return dated.filter { it.second.status != MeetingStatus.CANCELLED }.mapNotNull { (row, meeting) ->
            val here = mine[meeting.id] != null && row.itemId in seen.items(meeting)
            val wording = agreed[row.itemId]?.takeIf { here || it.showOnMemo }
            MemoMeetingResponse(
                itemId = row.itemId,
                meetingId = meeting.id.takeIf { here },
                title = meeting.title.orEmpty(),
                status = meeting.status,
                startsAt = meeting.startsAt,
                timeZone = meeting.zone.id,
                number = if (here) number(meeting, row.itemId, mine[meeting.id]) else null,
                agreed = wording?.text,
            ).takeIf { here || wording != null }
        }
    }

    /** The item's number as the draft has it: for the organiser always, for the others once the agenda is out. */
    private fun number(
        meeting: MeetingRow,
        itemId: UUID,
        relation: MeetingRelation?,
    ): String? =
        guard
            .rows(meeting.id)
            ?.takeIf { relation?.runs == true || it.agenda.currentRevision > 0 }
            ?.let { AgendaRules.numbers(it.sections, it.items)[itemId] }
}
