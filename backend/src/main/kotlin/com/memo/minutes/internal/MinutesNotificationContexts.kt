package com.memo.minutes.internal

import com.memo.meeting.MeetingNotices
import com.memo.notification.NotificationContext
import com.memo.notification.NotificationContextSource
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The second line of minutes notices (ADR-0074): the meeting's name, for a meeting the reader sees now ([MeetingNotices]).
 * Never a word of the minutes, a comment or an item.
 */
@Component
class MinutesNotificationContexts(
    private val meetings: MeetingNotices,
) : NotificationContextSource {
    override val kinds: Set<NotificationKind> =
        NotificationKind.entries.filter { it.name.startsWith(PREFIX) }.toSet() + NotificationKind.DECISIONS_RELEASE_FAILED

    override fun contexts(
        reader: UUID,
        items: List<NotificationRef>,
    ): Map<UUID, NotificationContext> {
        val meetingOf = items.mapNotNull { item -> item.linkedId(LINK)?.let { item.id to it } }.toMap()
        val facts = meetings.visible(meetingOf.values)
        return meetingOf.mapNotNull { (id, meeting) -> facts[meeting]?.let { id to NotificationContext(meeting = it.name) } }.toMap()
    }

    private companion object {
        const val PREFIX = "MINUTES_"
        const val LINK = "/meetings/"
    }
}
