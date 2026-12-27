package com.memo.meeting

import com.memo.meeting.internal.AgreedReads
import com.memo.meeting.internal.AgreedStore
import com.memo.meeting.internal.AudienceStore
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.meeting.internal.MeetingRelation
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.SeenItems
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/**
 * A meeting without a committee as other modules see it (ADR-0085). Its [title] is for the people of the meeting only: never
 * in an email, an audit entry or a list someone else reads.
 */
data class OpenMeetingRef(
    val id: UUID,
    val title: String,
    /** Who runs it: today's, as a meeting can be handed over ([MeetingOrganiserChanged]). */
    val organiserId: UUID,
    val status: MeetingStatus,
    val startsAt: Instant,
    val endsAt: Instant,
    val zone: ZoneId,
    val classificationId: UUID,
    /** When what was agreed was shared with everyone invited; null: only the organiser reads it. */
    val agreedSharedAt: Instant?,
)

/** A meeting without a committee that the actor sees: they organise it, or were invited. */
data class SeenOpenMeeting(
    val meeting: OpenMeetingRef,
    val organiser: Boolean,
)

/** What was agreed on an item, its current wording. Business content: the caller decides who reads it. */
data class AgreedWording(
    val meetingId: UUID,
    val itemId: UUID,
    val text: String,
    val showOnMemo: Boolean,
    val authorId: UUID,
    val writtenAt: Instant,
)

/**
 * The meetings without a committee (ADR-0085), for the modules that put memos on them or follow up their actions;
 * [Meetings] never returns one. Only its organiser and the people invited see such a meeting: no role and no permission
 * opens it, `forums.manage`, `forum.read` and the auditor's included, so a caller that shows anything of a meeting to a
 * person asks [requireSeen], [requireOrganised] or [seen] first (404 for everyone else). Inside a tenant transaction.
 */
@Component
class OpenMeetings(
    private val store: MeetingStore,
    private val guard: MeetingGuard,
    private val access: MeetingAccess,
    private val audience: AudienceStore,
    private val agreed: AgreedStore,
    private val items: SeenItems,
) {
    /** [id], if it is a meeting without a committee. No access decision is made here. */
    fun find(id: UUID): OpenMeetingRef? = store.find(id)?.takeIf { it.open }?.openRef()

    /** [find] with the meeting's row locked: its people, organiser and status stay until the transaction ends. */
    fun locked(id: UUID): OpenMeetingRef? = store.lock(id)?.takeIf { it.open }?.openRef()

    /** The meeting without a committee [id], if the actor organises it or is invited; the meeting module's 404 otherwise. */
    fun requireSeen(id: UUID): SeenOpenMeeting {
        val (meeting, relation) = guard.requireVisible(id)
        if (!meeting.open) throw MeetingNotFoundException()
        return SeenOpenMeeting(meeting.openRef(), relation == MeetingRelation.ORGANISER)
    }

    /** The meeting [id], if the actor organises it: 404 unseen, 409 `HAS_COMMITTEE`, 403 when they are only invited. */
    fun requireOrganised(id: UUID): OpenMeetingRef = guard.requireOrganised(id).openRef()

    /** Those of [ids] that are meetings without a committee the actor sees now, their clearance included. */
    fun seen(ids: Collection<UUID>): Map<UUID, SeenOpenMeeting> {
        val rows = store.findAll(ids.toSet()).filter { it.open }
        val relations = access.relations(rows)
        return rows
            .mapNotNull { row -> relations[row.id]?.let { row.id to SeenOpenMeeting(row.openRef(), it == MeetingRelation.ORGANISER) } }
            .toMap()
    }

    /** The people of [id]: its organiser and everyone invited now. No access decision is made here. */
    fun people(id: UUID): Set<UUID> =
        store
            .find(id)
            ?.takeIf { it.open }
            ?.let { meeting -> audience.guests(id).map { it.userId }.toSet() + checkNotNull(meeting.organiserId) }
            .orEmpty()

    /** The items of [id] the actor sees in full now, those added at the meeting included; none when they do not see it. */
    fun seenItems(id: UUID): Set<UUID> =
        store
            .find(id)
            ?.takeIf { it.open && access.relation(it) != null }
            ?.let(items::items)
            .orEmpty()

    /**
     * What was agreed on each of [itemIds], once it was shared and where something was agreed. Its readers are the meeting's
     * people ([seenItems]); with [AgreedWording.showOnMemo], also everyone who reads the item's memo.
     */
    fun agreedOn(itemIds: Collection<UUID>): Map<UUID, AgreedWording> {
        val rows = agreed.current(itemIds)
        val shared =
            store
                .findAll(rows.values.map { it.meetingId }.toSet())
                .filter { it.agreedSharedAt != null }
                .map { it.id }
                .toSet()
        return rows.values
            .filter { it.meetingId in shared }
            .mapNotNull { row ->
                row.text?.let { row.itemId to AgreedWording(row.meetingId, row.itemId, it, row.showOnMemo, row.authorId, row.writtenAt) }
            }.toMap()
    }

    /** Whether an action may start from [meeting] now: while it is in progress and once it was held. */
    fun writable(meeting: OpenMeetingRef): Boolean = meeting.status in AgreedReads.WRITTEN
}

private fun MeetingRow.openRef() =
    OpenMeetingRef(id, title.orEmpty(), checkNotNull(organiserId), status, startsAt, endsAt, zone, classificationId, agreedSharedAt)
