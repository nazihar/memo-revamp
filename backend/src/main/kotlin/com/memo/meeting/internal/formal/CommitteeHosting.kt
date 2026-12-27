package com.memo.meeting.internal.formal

import com.memo.forum.AddressableForums
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.ForumRef
import com.memo.forum.ForumRole
import com.memo.forum.ForumStatus
import com.memo.meeting.internal.AgendaPeople
import com.memo.meeting.internal.AudienceStore
import com.memo.meeting.internal.ItemRow
import com.memo.meeting.internal.MeetingCounterStore
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import org.springframework.stereotype.Component
import java.time.LocalDate
import java.util.UUID

/** [forum] as the host of a meeting that had no committee (ADR-0088): what its type asks, and at which level. */
data class Hosting(
    val forum: ForumRef,
    /** The published version of its type, which the meeting pins. */
    val typeVersion: Int,
    /** The higher of the meeting's level and the committee's. */
    val level: UUID,
    /** Its chair agrees an agenda before it goes out. */
    val chairAgrees: Boolean,
)

/** Who of the people at a meeting without a committee stays when a committee holds it: [guests], or not ([gone]). */
data class KeptPeople(
    /** On the committee on the meeting's day. */
    val members: Set<UUID>,
    /** Not on it, active and cleared: the organiser too. */
    val guests: List<UUID>,
    /** Closed accounts, and people not cleared for the committee's level. */
    val gone: List<UUID>,
) {
    /** Everyone the committee's meeting is for. */
    val audience: Set<UUID> get() = members + guests
}

/** What changes when a committee holds a meeting (ADR-0088), for the dialog, the secretary's card and the change itself. */
@Component
class CommitteeHosting(
    private val addressable: AddressableForums,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val guard: MeetingGuard,
    private val people: AgendaPeople,
    private val audience: AudienceStore,
    private val meetings: MeetingStore,
    private val counters: MeetingCounterStore,
) {
    /** The committee [forumId] as the host of [meeting], if the organiser may turn to it: active and within their level. */
    fun asked(
        forumId: UUID,
        meeting: MeetingRow,
    ): Hosting? = addressable.find(forumId)?.let { of(it, meeting) }

    /** The committee of a request already made as the host of [meeting]; null when it is dissolved meanwhile. */
    fun now(
        forumId: UUID,
        meeting: MeetingRow,
    ): Hosting? = directory.forum(forumId)?.takeIf { it.status == ForumStatus.ACTIVE }?.let { of(it, meeting) }

    private fun of(
        forum: ForumRef,
        meeting: MeetingRow,
    ): Hosting? =
        policies.published(forum.typeId)?.let { type ->
            Hosting(
                forum = forum,
                typeVersion = type.version,
                level = people.higher(meeting.classificationId, guard.forumLevel(forum, type.version)),
                chairAgrees = type.agenda.chairAgreement,
            )
        }

    /** The committee's secretaries in office who could run a meeting at the host's level. */
    fun secretaries(host: Hosting): Set<UUID> {
        val seated = directory.membersOn(host.forum.id).filter { it.role == ForumRole.SECRETARY }.map { it.userId }
        return people.active(seated) - people.uncleared(seated, host.level)
    }

    /** The people of [meeting] as [host]'s meeting on [date] would keep them. */
    fun kept(
        meeting: MeetingRow,
        host: Hosting,
        date: LocalDate = meeting.date,
    ): KeptPeople {
        val members = directory.membersOn(host.forum.id, date).map { it.userId }.toSet()
        val others = (listOfNotNull(meeting.organiserId) + audience.guests(meeting.id).map { it.userId }).distinct() - members
        val stay = people.active(others) - people.uncleared(others, host.level)
        return KeptPeople(members, others.filter { it in stay }, others - stay)
    }

    /**
     * The number a meeting of [forum] on [date] would take ("MCC 2/2027"); null while another meeting of the committee
     * could take it first.
     */
    fun nextLabel(
        forum: ForumRef,
        date: LocalDate,
    ): String? {
        val waiting = meetings.openOfForum(forum.id).any { it.number == null && it.kind.sits && it.date.year == date.year }
        return if (waiting) null else "${forum.code} ${counters.last(forum.id, date.year) + 1}/${date.year}"
    }
}

/** Why an item stays behind when a meeting carries on in a committee's (ADR-0088). */
enum class StaysBehind {
    /** It is a memo that was never submitted: its author submits it first. */
    MEMO_NOT_SUBMITTED,

    /** Only people who do not go along may see it. */
    NOBODY_LEFT,
}

/** What of an agenda can go along to a committee's meeting. */
@Component
class CarriedItems(
    private val people: AgendaPeople,
) {
    /** Why [item] cannot go along to [host]'s meeting for [audience]; null when it can. */
    fun staysBehind(
        item: ItemRow,
        host: Hosting,
        audience: Set<UUID>,
    ): StaysBehind? {
        val named = item.restrictedTo
        return when {
            item.memoId != null -> StaysBehind.MEMO_NOT_SUBMITTED
            named != null && (named.filter { it in audience } - people.uncleared(named, host.level)).isEmpty() -> StaysBehind.NOBODY_LEFT
            else -> null
        }
    }
}
