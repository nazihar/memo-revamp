package com.memo.meeting

import com.memo.common.events.TenantScopedEvent
import java.util.UUID

/** What happened to a meeting (design E03 §2). */
enum class MeetingChange {
    CREATED,
    UPDATED,
    SCHEDULED,
    RESCHEDULED,
    STARTED,
    ENDED,
    CANCELLED,

    /** Its agenda was first published and it took its number ("BRC 3/2026"). */
    NUMBERED,

    /** A guest was added or removed. */
    GUESTS,

    /** A memo on its agenda was withdrawn, or someone answered who may read it there (ADR-0086). */
    MEMO,

    /** Its minutes were confirmed by the chair (E06, ADR-0066): HELD → MINUTES_APPROVED; attendance and declarations freeze. */
    MINUTES_APPROVED,

    /** A circulation went out (Phase 5 E05): DRAFT → SCHEDULED, its agenda's revision 1 published and numbered. */
    CIRCULATED,

    /** A circulation's decisions were numbered, released and made final: HELD → CLOSED (it has no minutes). */
    CLOSED,

    /** A review room opened (Phase 5 E09): DRAFT → SCHEDULED, revision 1 published and numbered ("MCC R1/2026"). */
    ROOM_OPENED,

    /** A review room's closing time moved later. */
    ROOM_EXTENDED,

    /** A review room closed, by hand or at its deadline ([RoomClosed] says which): SCHEDULED → CLOSED; sign-offs freeze. */
    ROOM_CLOSED,

    /** A review room's invitees changed ([RoomInviteesChanged] names them). */
    INVITEES,

    /** A meeting without a committee has a new organiser (ADR-0085; [MeetingOrganiserChanged] names them). */
    ORGANISER,

    /** What was agreed at a meeting without a committee was shared with everyone invited, or corrected since. */
    AGREED,
}

/**
 * A meeting changed (design E03 §2), published in the changing transaction for E04–E07 (declarations, attendance,
 * minutes, matters arising). Ids only (ADR-0017).
 */
data class MeetingChanged(
    override val tenantId: UUID,
    val meetingId: UUID,
    val change: MeetingChange,
) : TenantScopedEvent

/**
 * The meeting without a committee [meetingId] was handed over (ADR-0085), in the changing transaction, whether by its
 * organiser or by an administrator: from now on [to] organises it, and [from] is one of the people invited. What [from] had
 * to do as its organiser is [to]'s now.
 */
data class MeetingOrganiserChanged(
    override val tenantId: UUID,
    val meetingId: UUID,
    val from: UUID,
    val to: UUID,
) : TenantScopedEvent

/**
 * Revision [revision] of a meeting's agenda was published (ADR-0060, design E03 §2, §9), in the publishing transaction.
 * The meeting module tells the audience after the commit; E04–E07 read the revision through the meeting's published API.
 */
data class AgendaPublished(
    override val tenantId: UUID,
    val meetingId: UUID,
    val revision: Int,
) : TenantScopedEvent

/**
 * A declaration of interest changed (ADR-0062, design E04 §2): made, its intent changed, ruled on or withdrawn, published
 * in the changing transaction once per change. [recused] is whether [userId] is now recused from [itemId] by it (an
 * effective declaration: RECUSED or AWAITING_RULING); [notVoting] whether they now stay for it without voting (NOT_VOTING,
 * ADR-0062 amended in Phase 5). E05 refreshes live quorum and cancels a vote the declarant cast, E06 its decision screen,
 * E08 its search rows; they read the rest through [Recusals]. Ids only (ADR-0017).
 */
data class DeclarationChanged(
    override val tenantId: UUID,
    val meetingId: UUID,
    val itemId: UUID,
    val userId: UUID,
    val recused: Boolean,
    val notVoting: Boolean = false,
) : TenantScopedEvent

/**
 * A meeting's attendance changed (ADR-0064, design E05 §2): an event was recorded or voided on its register, published
 * in the changing transaction. E06 refreshes its decision screen and reads the register through [MeetingAttendance].
 * Ids only (ADR-0017).
 */
data class AttendanceChanged(
    override val tenantId: UUID,
    val meetingId: UUID,
) : TenantScopedEvent

/**
 * The item in progress moved (ADR-0064 amended by ADR-0079, design E07 §1.3): [itemId] is now current, and [seq] is the
 * number of moves so far (the meeting's progress rows). Published in the moving transaction for E07's live hint
 * (`meeting.progress`); a move to the item already in progress publishes nothing. Ids only (ADR-0017).
 */
data class ItemProgressed(
    override val tenantId: UUID,
    val meetingId: UUID,
    val itemId: UUID,
    val seq: Int,
) : TenantScopedEvent

/**
 * A review room's invitees changed (Phase 5 E09, design §2), in the changing transaction: [added] and [removed] user ids.
 * The room module tells a person invited to an open room; the book plans their copy on [MeetingChange.INVITEES].
 */
data class RoomInviteesChanged(
    override val tenantId: UUID,
    val meetingId: UUID,
    val added: List<UUID>,
    val removed: List<UUID>,
) : TenantScopedEvent

/** A review room closed (Phase 5 E09), in the closing transaction: [byDeadline] when its time ran out, else by hand. */
data class RoomClosed(
    override val tenantId: UUID,
    val meetingId: UUID,
    val byDeadline: Boolean,
) : TenantScopedEvent
