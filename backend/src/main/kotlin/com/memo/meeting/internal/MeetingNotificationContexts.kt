package com.memo.meeting.internal

import com.memo.meeting.MeetingNotices
import com.memo.notification.NotificationContext
import com.memo.notification.NotificationContextSource
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRef
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The second line of meeting notices (ADR-0074): the meeting's name, when it starts and in which zone, and "as a guest",
 * for a meeting the reader sees now (the meeting page's rule, [MeetingNotices]). Nothing of an item: a recused member's
 * notice says no more than its first line.
 */
@Component
class MeetingNotificationContexts(
    private val meetings: MeetingNotices,
) : NotificationContextSource {
    override val kinds: Set<NotificationKind> = NotificationKind.entries.filter { it.name.startsWith(PREFIX) }.toSet()

    override fun contexts(
        reader: UUID,
        items: List<NotificationRef>,
    ): Map<UUID, NotificationContext> {
        val meetingOf = items.mapNotNull { item -> item.linkedId(LINK)?.let { item.id to it } }.toMap()
        val facts = meetings.visible(meetingOf.values)
        return meetingOf
            .mapNotNull { (id, meeting) ->
                facts[meeting]?.let { f ->
                    id to
                        NotificationContext(
                            meeting = f.name,
                            startsAt = f.startsAt,
                            timeZone = f.timeZone.id,
                            guest = f.guest.takeIf { it },
                        )
                }
            }.toMap()
    }

    private companion object {
        const val PREFIX = "MEETING_"
        const val LINK = "/meetings/"
    }
}
