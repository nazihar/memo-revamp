package com.memo.voting.internal

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.meeting.Meetings
import com.memo.meeting.Recusals
import com.memo.notification.NotificationKind
import com.memo.notification.Notifications
import com.memo.notification.RecipientLookup
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.stereotype.Component

/**
 * Tells people about votes (design §8), in the transaction that calls it (ADR-0030): the body names the committee and the
 * meeting's date and links to the meeting, never the item or the motion (threat I8). Nobody recused from the item is told.
 */
@Component
class VoteNotifier(
    private val meetings: Meetings,
    private val directory: ForumDirectory,
    private val recusals: Recusals,
    private val recipients: RecipientLookup,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
) {
    /** [vote] was cancelled because someone who had voted declared (ADR-0076): the secretaries not recused from its item. */
    fun cancelledByDeclaration(vote: VoteRow) {
        val meeting = meetings.find(vote.meetingId) ?: return
        val forum = directory.forum(vote.forumId) ?: return
        val recused = recusals.recusedFrom(vote.itemId)
        val secretaries =
            directory
                .membersOn(forum.id)
                .filter { it.role == ForumRole.SECRETARY }
                .map { it.userId }
                .toSet() - recused
        val tenant = registry.current()
        val link = "/meetings/${meeting.id}"
        val params =
            mapOf(
                "committee" to forum.name,
                "date" to
                    meeting.startsAt
                        .atZone(meeting.timeZone)
                        .toLocalDate()
                        .toString(),
                "organisation" to tenant?.name.orEmpty(),
                "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + link),
            )
        recipients.recipients(secretaries).values.forEach { recipient ->
            notifications.notify(recipient, NotificationKind.VOTE_CANCELLED_BY_RECUSAL, params, link)
        }
    }
}
