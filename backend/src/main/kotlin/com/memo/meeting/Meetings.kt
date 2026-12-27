package com.memo.meeting

import com.memo.meeting.internal.AudienceStore
import com.memo.meeting.internal.MeetingListStore
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.committee
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** Where a meeting stands (ADR-0060, design E03 §1.1). E03 moves it up to HELD or CANCELLED; the rest is E06's. */
enum class MeetingStatus {
    DRAFT,
    SCHEDULED,
    IN_PROGRESS,
    HELD,
    MINUTES_APPROVED,
    CLOSED,
    CANCELLED,
}

/**
 * Ordinary and special meetings are labels only and share one number series. A circulation (Phase 5 E05, ADR-0060 amended)
 * is decided in writing between meetings: it has its own number series ("BRC C1/2026") and none of the meeting-only
 * features (invitations, replies, the register, live quorum, minutes). A review room (Phase 5 E09, ADR-0083) is a
 * time-boxed space where invited people read papers and sign off: its own series ("MCC R1/2026"), its invitees as its
 * audience, and none of the meeting-only features either.
 */
enum class MeetingKind(
    /** Whether people sit together for it: the meeting-only features (invitations, replies, the register, quorum, minutes). */
    val sits: Boolean,
) {
    ORDINARY(true),
    SPECIAL(true),
    CIRCULATION(false),
    REVIEW(false),
    ;

    companion object {
        /** The names of the kinds people sit for, as stored: a query's filter for the meeting-only features. */
        val SITTING: List<String> = entries.filter { it.sits }.map { it.name }
    }
}

/** The kind of written decision a circulation asks for (Phase 5 E05 design §1.1). */
enum class CirculationForm { CIRCULAR_RESOLUTION, APPROVAL, WRITTEN_CONSENT }

enum class MeetingMode { IN_PERSON, ONLINE, HYBRID }

/**
 * A committee's meeting as other modules see it (E04–E07): no access decision is made here. A meeting without a committee
 * is an [OpenMeetingRef] ([OpenMeetings]), never one of these.
 */
data class MeetingRef(
    val id: UUID,
    val forumId: UUID,
    /** The forum type version pinned at creation: its policies apply. */
    val typeVersion: Int,
    val kind: MeetingKind,
    val title: String?,
    val startsAt: Instant,
    val endsAt: Instant,
    val timeZone: ZoneId,
    val mode: MeetingMode,
    val classificationId: UUID,
    /** "BRC 3/2026", set when the agenda is first published. */
    val label: String?,
    val status: MeetingStatus,
    /** The meeting's number in the committee's series (the 3 of "BRC 3/2026"), set with [label]. */
    val number: Int? = null,
    /** Where it is held (in person or hybrid), as the secretary wrote it; null when not given. */
    val location: String? = null,
    /** A circulation's form; null for a meeting. */
    val form: CirculationForm? = null,
) {
    /** The meeting's number as resolution numbers write it: `3`, `C3` for a circulation, `R3` for a room; null before it has one. */
    val numberText: String?
        get() =
            number?.let {
                when (kind) {
                    MeetingKind.CIRCULATION -> "C$it"
                    MeetingKind.REVIEW -> "R$it"
                    else -> "$it"
                }
            }
}

/**
 * Committees' meetings for other modules (design E03 §2): find one, a forum's, and those a user is in the audience of. Inside a
 * tenant transaction; callers decide access themselves. A meeting without a committee is not found here (ADR-0085), so no
 * vote, minute, board book or committee action reaches one: [OpenMeetings] gives those.
 */
@Component
class Meetings(
    private val store: MeetingStore,
    private val audience: AudienceStore,
    private val lists: MeetingListStore,
) {
    fun find(id: UUID): MeetingRef? = store.find(id)?.takeUnless { it.open }?.ref()

    /** [ids] that exist, oldest first, in one read. */
    fun findAll(ids: Collection<UUID>): List<MeetingRef> = store.findAll(ids).filterNot { it.open }.map { it.ref() }

    /**
     * The forum's meetings, oldest first; its circulations (Phase 5 E05: [circulationsOf]) and review rooms (E09: [roomsOf])
     * are not meetings.
     */
    fun ofForum(forumId: UUID): List<MeetingRef> = store.ofForum(forumId).filter { it.kind.sits }.map { it.ref() }

    /** The forum's circulations, oldest first. */
    fun circulationsOf(forumId: UUID): List<MeetingRef> =
        store.ofForum(forumId).filter { it.kind == MeetingKind.CIRCULATION }.map { it.ref() }

    /** The forum's review rooms (Phase 5 E09), oldest first. */
    fun roomsOf(forumId: UUID): List<MeetingRef> = store.ofForum(forumId).filter { it.kind == MeetingKind.REVIEW }.map { it.ref() }

    /** The meetings [userId] is in the audience of (as a member, guest or item attendee), oldest first. */
    fun meetingsOf(userId: UUID): List<MeetingRef> = findAll(audience.meetingsOf(userId))

    /**
     * Those of [meetingsOf] a vote may be open in now: the meetings in progress and the circulations out for votes, oldest
     * first, filtered in the query (review S7: "Votes waiting for you" no longer reads every meeting ever attended).
     */
    fun liveMeetingsOf(userId: UUID): List<MeetingRef> = lists.liveOf(userId).map { it.ref() }

    /**
     * [id] with its row locked to the end of the transaction, as attendance and quorum snapshots lock it (E06: after the
     * submission rows and the decision row, before the agenda); null when there is none. Its status is then current: a
     * meeting marked as held meanwhile reads HELD.
     */
    fun locked(id: UUID): MeetingRef? = store.lock(id)?.takeUnless { it.open }?.ref()
}

internal fun MeetingRow.ref() =
    committee.let { (forumId, typeVersion) ->
        MeetingRef(
            id,
            forumId,
            typeVersion,
            kind,
            title,
            startsAt,
            endsAt,
            zone,
            mode,
            classificationId,
            label,
            status,
            number,
            location,
            form,
        )
    }
