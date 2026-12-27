package com.memo.actions.internal

import com.memo.meeting.MeetingItems
import com.memo.meeting.OpenMeetings
import com.memo.memo.MemoReaders
import org.springframework.stereotype.Component
import java.util.UUID

/** The source of an action without a committee, for a reader who may open it now. */
data class OpenedSource(
    /** The memo's number, or its subject while it has none; the meeting's title. */
    val label: String,
    /** The memo's subject, or the meeting's title. */
    val title: String,
    val memoId: UUID? = null,
    val meetingId: UUID? = null,
    /** The agenda item, when it was asked for and the reader sees it in full. */
    val item: OpenedItem? = null,
) {
    /** The line under the label on the action's page: the memo's subject, or the item's title. */
    val detail: String? get() = if (memoId != null) title else item?.title
}

/** An agenda item of an [OpenedSource]. */
data class OpenedItem(
    val id: UUID,
    val number: String?,
    val title: String,
)

/**
 * What a reader is told of where an action without a committee comes from: the memo's own number and subject, or the
 * meeting's title, with its id, when its own rule lets them open it at this moment; nothing otherwise, and the action then
 * shows its stored label ("A memo", "A meeting"), which names nothing. Read at every request, never copied onto the action.
 */
@Component
class ActionSources(
    private val memos: MemoReaders,
    private val meetings: OpenMeetings,
    private val agendas: MeetingItems,
) {
    /**
     * The sources of [rows] the signed-in reader may open, by action id: one query for the memos and one set for the
     * meetings. [withItems] adds the agenda items, read meeting by meeting: for one action, or one meeting's.
     */
    fun of(
        rows: Collection<ActionRow>,
        withItems: Boolean = false,
    ): Map<UUID, OpenedSource> {
        val open = rows.filter { it.withoutCommittee }
        val (fromMemos, fromMeetings) = open.partition { it.source == ActionSource.MEMO }
        return ofMemos(fromMemos) + ofMeetings(fromMeetings, withItems)
    }

    private fun ofMemos(rows: List<ActionRow>): Map<UUID, OpenedSource> {
        if (rows.isEmpty()) return emptyMap()
        val readable = memos.readable(rows.mapNotNull { it.memoId }.toSet())
        return rows
            .mapNotNull { row ->
                readable[row.memoId]?.let { row.id to OpenedSource(it.reference ?: it.subject, it.subject, memoId = it.id) }
            }.toMap()
    }

    private fun ofMeetings(
        rows: List<ActionRow>,
        withItems: Boolean,
    ): Map<UUID, OpenedSource> {
        if (rows.isEmpty()) return emptyMap()
        val seen = meetings.seen(rows.mapNotNull { it.meetingId }.toSet())
        val items = if (withItems) seen.keys.associateWith(::items) else emptyMap()
        return rows
            .mapNotNull { row ->
                val meeting = seen[row.meetingId]?.meeting ?: return@mapNotNull null
                row.id to
                    OpenedSource(meeting.title, meeting.title, meetingId = meeting.id, item = items[meeting.id]?.get(row.itemId))
            }.toMap()
    }

    /** The items of [meetingId] the reader sees in full, by id. */
    private fun items(meetingId: UUID): Map<UUID, OpenedItem> {
        val seen = meetings.seenItems(meetingId)
        return agendas
            .agenda(meetingId)
            .items
            .filter { it.id in seen }
            .associate { it.id to OpenedItem(it.id, it.number, it.title) }
    }
}
