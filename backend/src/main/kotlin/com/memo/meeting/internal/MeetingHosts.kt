package com.memo.meeting.internal

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.ForumRef
import com.memo.forum.MeetingPolicy
import com.memo.identity.UserSummaries
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Who holds a meeting (ADR-0085): its committee, with the policies of the type version the meeting pinned, or the person
 * who organises it, with none but the reminder the working day before.
 */
@Component
class MeetingHosts(
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val users: UserSummaries,
) {
    /** The committee of [meeting]; null without one. */
    fun forum(meeting: MeetingRow): ForumRef? = if (meeting.open) null else forum(meeting.committee.forumId)

    /** [forum] of each of [meetings] that has one, by the committee's id, in one read. */
    fun forums(meetings: Collection<MeetingRow>): Map<UUID, ForumRef> {
        val ids = meetings.mapNotNull { it.forumId }.toSet()
        val found = directory.forums(ids)
        return ids.associateWith { checkNotNull(found[it]) { "forum $it" } }
    }

    /** How an email names whose [meeting] it is ("the meeting of …"): the committee, or the organiser. Never its title. */
    fun name(meeting: MeetingRow): String = forum(meeting)?.name ?: users.of(checkNotNull(meeting.organiserId))?.displayName.orEmpty()

    /** How [meeting]'s invitations, replies and reminders go. */
    fun policy(meeting: MeetingRow): MeetingPolicy =
        when (val forum = forum(meeting)) {
            null -> OPEN_POLICY
            else -> policies.version(forum.typeId, meeting.committee.typeVersion)?.meetings ?: MeetingPolicy()
        }

    private fun forum(id: UUID): ForumRef = checkNotNull(directory.forum(id)) { "forum $id" }

    private companion object {
        /** Without a committee nobody set a deadline for replies: the organiser asks again when they want to. */
        val OPEN_POLICY = MeetingPolicy(replyDeadlineWorkingDays = 0, replyReminder = false)
    }
}

/**
 * What the audit keeps of a meeting without a committee (ADR-0085): an auditor sees that it was created, changed or held
 * and by whom, never what it was about. Each text in [TEXTS] is replaced by its SHA-256, under its name and `Sha256`.
 */
internal object OpenMeetingAudit {
    private val TEXTS = setOf("title", "location", "joinUrl", "note", "reason", "statusReason", "message")
    private val LISTS = setOf("skipped", "presenters")

    fun hidden(details: Map<String, Any?>): Map<String, Any?> =
        details.entries.associate { (key, value) ->
            when {
                key in TEXTS && value is String -> "${key}Sha256" to DeclarationRules.sha256(value)
                key in LISTS && value is List<*> -> key to value.map { hidden(it) }
                else -> key to value
            }
        }

    /** A person's id stays; a name or a title does not. */
    private fun hidden(value: Any?): Any? = if (value is String && !ID.matches(value)) DeclarationRules.sha256(value) else value

    private val ID = Regex("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
}

/** [details] of [this] meeting as the audit may keep them: as they are for a committee's, hashed without one. */
internal fun MeetingRow.auditable(details: Map<String, Any?>): Map<String, Any?> = if (open) OpenMeetingAudit.hidden(details) else details
