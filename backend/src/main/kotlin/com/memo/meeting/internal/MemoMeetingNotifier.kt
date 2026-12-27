package com.memo.meeting.internal

import com.memo.memo.MemoAtMeetings
import com.memo.notification.NotificationKind
import com.memo.notification.Notifications
import com.memo.notification.RecipientLookup
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Notices about a memo on the agenda of a meeting without a committee (ADR-0086), in the transaction that calls it. To the
 * memo's people: who organises the meeting and when, never its title. To the meeting's people: the same and no word of the
 * memo, as an inbox is no place for either. The actor is never told of what they did.
 */
@Component
class MemoMeetingNotifier(
    private val recipients: RecipientLookup,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
    private val hosts: MeetingHosts,
    private val memos: MemoAtMeetings,
) {
    /** [people], who may share [memoId], are asked whether the people of [meeting] may read its papers. */
    fun asked(
        meeting: MeetingRow,
        memoId: UUID,
        people: Set<UUID>,
    ) {
        val details =
            mapOf(
                "reference" to
                    memos
                        .standing(memoId)
                        ?.memo
                        ?.reference
                        .orEmpty(),
            )
        people.forEach { notify(it, NotificationKind.MEMO_MEETING_ASKED, meeting, details, "/memos/$memoId") }
    }

    /** Those of [people] who can be told: active, with an address. */
    fun reachable(people: Set<UUID>): Set<UUID> = people.filter { recipients.recipient(it) != null }.toSet()

    /** One notice about a memo on [meeting]'s agenda to each of [people]. */
    fun meeting(
        kind: NotificationKind,
        meeting: MeetingRow,
        people: Set<UUID>,
        details: Map<String, String> = emptyMap(),
    ) = people.forEach { notify(it, kind, meeting, details, "/meetings/${meeting.id}") }

    private fun notify(
        user: UUID,
        kind: NotificationKind,
        meeting: MeetingRow,
        details: Map<String, String>,
        link: String,
    ) {
        val recipient = recipients.recipient(user)?.takeIf { user != actorOrNull() } ?: return
        val tenant = registry.current()
        notifications.notify(
            recipient,
            kind,
            details +
                mapOf(
                    "committee" to hosts.name(meeting),
                    "date" to meeting.date.toString(),
                    "organisation" to tenant?.name.orEmpty(),
                    "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + link),
                ),
            link,
        )
    }
}
