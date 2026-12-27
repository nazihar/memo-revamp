package com.memo.meeting

import com.memo.forum.ForumDirectory
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingRelation
import com.memo.meeting.internal.MeetingStore
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/**
 * What a notice's second line may say of a meeting the actor sees now (ADR-0074): its name (its label, "BRC 3/2026",
 * else its committee's name; its title without a committee, ADR-0085), when it starts and in which zone, and whether the
 * actor is invited as a guest. Never an item, a paper or a place.
 */
data class MeetingNoticeFacts(
    val meetingId: UUID,
    val name: String,
    val startsAt: Instant,
    val timeZone: ZoneId,
    val guest: Boolean,
)

/**
 * The meetings of notices the actor reads (ADR-0074), by the meeting page's rule ([MeetingAccess.relations]: clearance,
 * officers, the audience, `forum.read`): those they do not see now are left out. One read of the meetings and one of the
 * actor's audience rows for a page. Inside a tenant transaction.
 */
@Component
class MeetingNotices(
    private val store: MeetingStore,
    private val access: MeetingAccess,
    private val forums: ForumDirectory,
) {
    fun visible(meetingIds: Collection<UUID>): Map<UUID, MeetingNoticeFacts> {
        val rows = store.findAll(meetingIds.toSet())
        if (rows.isEmpty()) return emptyMap()
        val relations = access.relations(rows)
        val names = forums.forums(rows.filter { it.label == null }.mapNotNull { it.forumId }.toSet())
        return rows
            .mapNotNull { row ->
                relations[row.id]?.let { relation ->
                    val name = row.label ?: row.title.takeIf { row.open } ?: names[row.forumId]?.name.orEmpty()
                    row.id to MeetingNoticeFacts(row.id, name, row.startsAt, row.zone, relation in INVITED)
                }
            }.toMap()
    }

    private companion object {
        val INVITED = setOf(MeetingRelation.GUEST, MeetingRelation.INVITED)
    }
}
