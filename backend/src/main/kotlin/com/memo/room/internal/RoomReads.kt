package com.memo.room.internal

import com.memo.common.authz.ForbiddenException
import com.memo.forum.ForumDirectory
import com.memo.forum.RoomPolicy
import com.memo.identity.UserSummaries
import com.memo.meeting.AgendaItemKind
import com.memo.meeting.AgendaItemRef
import com.memo.meeting.LineAccess
import com.memo.meeting.MeetingRef
import com.memo.meeting.MeetingStatus
import com.memo.meeting.MeetingView
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Recusals
import com.memo.meeting.ReviewRooms
import com.memo.room.SignOffChoice
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/** How a room is shown (design §1.3): DRAFT, OPEN (SCHEDULED), CLOSED or WITHDRAWN (CANCELLED). */
enum class RoomState { DRAFT, OPEN, CLOSED, WITHDRAWN }

/** What a person sees of a matter: its line, or RECUSED for their recused line (ADR-0062). */
enum class MatterAccess { FULL, TITLE, HIDDEN, RECUSED }

/** An invitee's state on a matter in the tracker (design §3). */
enum class TrackerState { PENDING, APPROVE, COMMENT, DECLINE, RECUSED, REMOVED }

data class MySignOff(
    val choice: SignOffChoice,
    val comment: String?,
    val revision: Int,
    val at: Instant,
)

data class RoomMatter(
    val itemId: UUID,
    val number: String?,
    /** Null where the person does not see the title (a hidden line, or a closed room's summary). */
    val title: String?,
    val access: MatterAccess,
    /** The person may sign off on it now. */
    val mayReview: Boolean,
    val mine: MySignOff?,
    /**
     * The revision in which the matter's papers last changed (or it was first published): a sign-off on an earlier revision
     * was given on other papers (web review S5). Null in a draft.
     */
    val changedInRevision: Int? = null,
)

/** Sign-offs counted per choice over the current invitees and the matters, and the (matter, invitee) pairs still pending. */
data class RoomCounts(
    val approve: Int,
    val comment: Int,
    val decline: Int,
    val pending: Int,
)

data class RoomSummary(
    val meetingId: UUID,
    val forumId: UUID,
    val state: RoomState,
    val label: String?,
    val title: String?,
    /** The committee's name. */
    val committee: String,
    /** The room's clock (its times are shown on it). */
    val timeZone: String,
    val opensAt: Instant?,
    val closesAt: Instant,
    /** When it was withdrawn or closed; null while a draft or open. */
    val endedAt: Instant?,
    val policy: RoomPolicy,
    val items: List<RoomMatter>,
    /** The committee's secretaries' and chair's only (review S9: not `forums.manage` alone). */
    val counts: RoomCounts?,
    val mayManage: Boolean,
    /** The last "Remind now": the secretaries' and chair's only (as [counts]), null when never. */
    val reminded: Reminded? = null,
    /** The caller may read others' sign-offs (the tracker, [counts], [reminded]): a secretary in office or the chair. */
    val canSeeSignOffs: Boolean = false,
    /** The caller is an invitee with a matter to sign off on now, or their own sign-offs to show (an invited officer too). */
    val mySignOff: Boolean = false,
)

data class TrackerEntry(
    val choice: SignOffChoice,
    val comment: String?,
    val revision: Int,
    val at: Instant,
)

data class TrackerRow(
    val userId: UUID,
    val name: String,
    val state: TrackerState,
    val comment: String?,
    val revision: Int?,
    val at: Instant?,
    /** The earlier sign-offs, oldest first. */
    val history: List<TrackerEntry>,
)

data class TrackerMatter(
    val itemId: UUID,
    val number: String?,
    val rows: List<TrackerRow>,
    /** As [RoomMatter.changedInRevision]. */
    val changedInRevision: Int? = null,
)

data class MyRoom(
    val meetingId: UUID,
    val label: String?,
    /** The room's title: its invitees see it while it is open. */
    val title: String?,
    val committee: String,
    val closesAt: Instant,
    /** The room's clock: its times are shown on it (web review S14). */
    val timeZone: String,
    /** The matters they may review and have not signed off on. */
    val pending: Int,
)

data class ForumRoom(
    val meetingId: UUID,
    val label: String?,
    val title: String?,
    val state: RoomState,
    val closesAt: Instant,
    /** The room's clock (web review S14). */
    val timeZone: String,
    /** Current invitees; the officers' only. */
    val invitees: Int?,
    /**
     * Current invitees with at least one sign-off on a matter the caller sees in full and is not recused from (review N11);
     * the secretaries' and the chair's only (review S9).
     */
    val signedOff: Int?,
)

/**
 * The reads of review rooms (Phase 5 E09 design §3): a room's summary (its officers; its invitees while open, and after
 * the close their own sign-offs and the matters' numbers only), the tracker (the committee's secretaries and chair, the
 * matters they are recused from left out), "My review rooms" and a committee's rooms. A room the caller does not see is
 * 404, as its meeting is. Others' sign-offs, the counts included, are read by the secretaries and the chair (the vice-chair
 * when there is none) only: the owner's decision of 2026-12-22 (review S9); `forums.manage` alone runs a room without
 * reading them. Each read runs a number of statements that does not grow with the matters or the rooms (review S6).
 */
@Service
class RoomReads(
    private val rooms: ReviewRooms,
    private val viewers: MeetingViewers,
    private val signOffs: SignOffs,
    private val store: SignOffStore,
    private val recusals: Recusals,
    private val directory: ForumDirectory,
    private val users: UserSummaries,
    private val reminders: RoomReminderStore,
) {
    fun summary(meetingId: UUID): RoomSummary {
        val me = actor()
        val room = rooms.room(meetingId) ?: throw RoomNotFoundException()
        val view = viewers.find(meetingId)
        if (view == null) {
            // After the close (or its closing time, review S3), or the withdrawal of an opened room, an invitee keeps their own
            // sign-offs, with the matters' numbers only (design §3); a draft withdrawn was never theirs.
            val ended = state(room) == RoomState.CLOSED || (room.status == MeetingStatus.CANCELLED && room.label != null)
            if (!ended || !rooms.invited(meetingId, me)) throw RoomNotFoundException()
            return closedForInvitee(room, me)
        }
        val mine = latestOf(store.ofUser(me, listOf(meetingId)))
        val invited = rooms.invited(meetingId, me)
        val changed = rooms.papersChangedIn(meetingId)
        val items =
            matters(view).map { item ->
                val access = access(view, item.id)
                val own = mine[item.id to me]
                RoomMatter(
                    itemId = item.id,
                    number = item.number,
                    title = item.title.takeIf { access == MatterAccess.FULL || access == MatterAccess.TITLE },
                    access = access,
                    mayReview = rooms.eligible(view, item.id, invited),
                    mine = own?.let { MySignOff(it.choice, it.comment, it.revision, it.createdAt) },
                    changedInRevision = changed[item.id],
                )
            }
        // Others' sign-offs: the secretaries' and the chair's (review S9); `forums.manage` alone runs the room without them.
        val seesSignOffs = view.officer && rooms.seated(room.forumId)
        return RoomSummary(
            meetingId = room.id,
            forumId = room.forumId,
            state = state(room),
            label = room.label,
            title = room.title,
            committee = committee(room),
            timeZone = room.timeZone.id,
            opensAt = room.startsAt.takeIf { room.status != MeetingStatus.DRAFT },
            closesAt = room.endsAt,
            endedAt = rooms.endedAt(room.id),
            policy = signOffs.policy(room),
            items = items,
            counts = if (seesSignOffs) counts(room, view) else null,
            mayManage = view.manages,
            reminded = if (seesSignOffs) reminders.lastReminded(room.id) else null,
            canSeeSignOffs = seesSignOffs,
            mySignOff = invited && items.any { it.mayReview || it.mine != null },
        )
    }

    /**
     * The tracker: the committee's secretaries and chair in office (review S9). 404 for anyone who does not run the room (an
     * invitee included); 403 `SECRETARIES_AND_CHAIR` for an officer who holds no such seat (`forums.manage` alone). One row
     * per person ever invited (review S5).
     */
    fun tracker(meetingId: UUID): List<TrackerMatter> {
        val view = rooms.room(meetingId)?.let { viewers.find(meetingId) }?.takeIf { it.officer } ?: throw RoomNotFoundException()
        val room = view.meeting
        if (!rooms.seated(room.forumId)) {
            throw ForbiddenException(null, SEATED_ONLY, "Sign-offs are read by the committee's secretaries and chair only.")
        }
        val all = rooms.invitees(meetingId, removed = true)
        val rows = store.ofRoom(room.id)
        val latest = latestOf(rows)
        val byMatter = rows.groupBy { it.itemId to it.userId }
        val recused = recusals.ofMeeting(room.id)
        val names = users.of(all.map { it.userId })
        // An officer recused from a matter does not see it here (ADR-0062).
        val seen = matters(view).filter { view.seesItem(it.id) && it.id !in view.recused }
        val reviewers = reviewers(room, all.filter { it.removedAt == null }.map { it.userId })
        val changed = rooms.papersChangedIn(room.id)
        return seen.map { item ->
            TrackerMatter(
                itemId = item.id,
                number = item.number,
                rows =
                    all.mapNotNull { invitee ->
                        val user = invitee.userId
                        val current = latest[item.id to user]
                        val state =
                            when {
                                invitee.removedAt != null -> TrackerState.REMOVED

                                user in recused[item.id].orEmpty() -> TrackerState.RECUSED

                                current != null -> TrackerState.valueOf(current.choice.name)

                                // An invitee the paper rule keeps from the matter cannot review it: not pending.
                                reviewers[user]?.seesItem(item.id) != true -> return@mapNotNull null

                                else -> TrackerState.PENDING
                            }
                        TrackerRow(
                            userId = user,
                            name = names[user]?.displayName.orEmpty(),
                            state = state,
                            comment = current?.comment,
                            revision = current?.revision,
                            at = current?.createdAt,
                            history =
                                byMatter[item.id to user]
                                    .orEmpty()
                                    .filter { it.id != current?.id }
                                    .map { TrackerEntry(it.choice, it.comment, it.revision, it.createdAt) },
                        )
                    },
                changedInRevision = changed[item.id],
            )
        }
    }

    /** The open rooms the caller is invited to, by closing time, with what is pending for them. */
    fun mine(): List<MyRoom> {
        val me = actor()
        val open = rooms.openRoomsOf(me)
        if (open.isEmpty()) return emptyList()
        val ids = open.map { it.id }
        val views = viewers.findAll(ids)
        val latest = latestOf(store.ofUser(me, ids))
        val forums = directory.forums(open.map { it.forumId }.toSet())
        return open.mapNotNull { room ->
            val view = views[room.id] ?: return@mapNotNull null
            // Every room listed is one they are a current invitee of (the list's own query).
            val pending = matters(view).count { rooms.eligible(view, it.id, invited = true) && latest[it.id to me] == null }
            MyRoom(room.id, room.label, room.title, forums[room.forumId]?.name.orEmpty(), room.endsAt, room.timeZone.id, pending)
        }
    }

    /**
     * A committee's rooms the caller sees in [states] (none: all), newest first, at most [MAX_LISTED]: every one for its
     * officers, the open ones they are invited to for others. Chosen in the query before the access rule (review S6); the
     * invitees and the sign-offs counted in one statement each for all the rooms listed.
     */
    fun ofForum(
        forumId: UUID,
        states: Set<RoomState>,
    ): List<ForumRoom> {
        rooms.requireForum(forumId)
        val listed = rooms.listed(forumId, states.flatMap { STATUSES.getValue(it) }.toSet(), MAX_LISTED)
        val views = viewers.findAll(listed.map { it.id })
        val shown = listed.filter { it.id in views && (states.isEmpty() || state(it) in states) }
        val officers = shown.filter { views.getValue(it.id).officer }.map { it.id }
        val invitees = rooms.inviteesOf(officers)
        val seated = officers.isNotEmpty() && rooms.seated(forumId)
        // The matters each counts sign-offs on: those the caller sees in full and is not recused from (review N11).
        val matters =
            if (!seated) {
                emptyMap()
            } else {
                officers.associateWith { id ->
                    views.getValue(id).let { view ->
                        matters(view).map { it.id }.filter { view.seesItem(it) && it !in view.recused }.toSet()
                    }
                }
            }
        val signers = store.signers(matters)
        return shown.map { room ->
            val officer = views.getValue(room.id).officer
            val current = invitees[room.id].orEmpty()
            ForumRoom(
                meetingId = room.id,
                label = room.label,
                title = room.title,
                state = state(room),
                closesAt = room.endsAt,
                timeZone = room.timeZone.id,
                invitees = current.size.takeIf { officer },
                signedOff = signers[room.id].orEmpty().count { it in current }.takeIf { officer && seated },
            )
        }
    }

    private fun closedForInvitee(
        room: MeetingRef,
        me: UUID,
    ): RoomSummary {
        val own = store.ofUser(me, listOf(room.id))
        val latest = latestOf(own)
        val changed = rooms.papersChangedIn(room.id)
        val agenda =
            viewers
                .ofUser(room.id, me)
                ?.agenda
                ?.items
                .orEmpty()
        val numbers = agenda.associate { it.id to it.number }
        // In the agenda's order (web review N3), not the order they were given in.
        val order = agenda.withIndex().associate { (i, item) -> item.id to i }
        val items =
            latest.values
                .sortedWith(compareBy({ order[it.itemId] ?: Int.MAX_VALUE }, { it.createdAt }))
                .map {
                    val mine = MySignOff(it.choice, it.comment, it.revision, it.createdAt)
                    RoomMatter(it.itemId, numbers[it.itemId], null, MatterAccess.HIDDEN, false, mine, changed[it.itemId])
                }
        val policy = signOffs.policy(room)
        return RoomSummary(
            meetingId = room.id,
            forumId = room.forumId,
            state = state(room),
            label = room.label,
            title = null,
            committee = committee(room),
            timeZone = room.timeZone.id,
            opensAt = room.startsAt,
            closesAt = room.endsAt,
            endedAt = rooms.endedAt(room.id),
            policy = policy,
            items = items,
            counts = null,
            mayManage = false,
            mySignOff = items.isNotEmpty(),
        )
    }

    private fun committee(room: MeetingRef): String = directory.forum(room.forumId)?.name.orEmpty()

    /**
     * The current invitees as the paper rule sees each of them reading the room while it is open (one statement per fifty):
     * after the close too, so a closed room's tracker still lists those who never signed off.
     */
    private fun reviewers(
        room: MeetingRef,
        userIds: List<UUID>,
    ): Map<UUID, MeetingView> =
        if (userIds.isEmpty()) emptyMap() else viewers.ofUsers(room.id, userIds.associateWith { false }, asOpenRoom = true)

    private fun counts(
        room: MeetingRef,
        view: MeetingView,
    ): RoomCounts {
        val current = rooms.invitees(room.id).map { it.userId }
        val matters = matters(view).filter { view.seesItem(it.id) && it.id !in view.recused }.map { it.id }
        val latest = latestOf(store.ofRoom(room.id)).filterKeys { (item, user) -> item in matters && user in current }
        val reviewers = reviewers(room, current)
        val pending =
            matters.sumOf { item ->
                current.count { user ->
                    latest[item to user] == null && reviewers[user]?.let { it.seesItem(item) && item !in it.recused } == true
                }
            }
        val by = latest.values.groupingBy { it.choice }.eachCount()
        return RoomCounts(by[SignOffChoice.APPROVE] ?: 0, by[SignOffChoice.COMMENT] ?: 0, by[SignOffChoice.DECLINE] ?: 0, pending)
    }

    /** The room's matters the person sees a line of, in agenda order. */
    private fun matters(view: MeetingView): List<AgendaItemRef> =
        view.agenda.items.filter { it.published && it.kind != AgendaItemKind.STANDING && it.id in view.lines }

    private fun access(
        view: MeetingView,
        itemId: UUID,
    ): MatterAccess =
        when {
            itemId in view.recused -> MatterAccess.RECUSED
            else -> MatterAccess.valueOf((view.lines[itemId] ?: LineAccess.HIDDEN).name)
        }

    /** How [room] is shown: open until its closing time, closed from then on whether or not the close has run (review S3). */
    private fun state(room: MeetingRef): RoomState =
        when (room.status) {
            MeetingStatus.DRAFT -> RoomState.DRAFT
            MeetingStatus.SCHEDULED -> if (rooms.isOpen(room)) RoomState.OPEN else RoomState.CLOSED
            MeetingStatus.CANCELLED -> RoomState.WITHDRAWN
            else -> RoomState.CLOSED
        }

    companion object {
        /** A committee's rooms listed at once, newest first. */
        const val MAX_LISTED = 200

        /** The tracker's 403 for an officer without a seat that reads sign-offs (`forums.manage` alone; review S9). */
        const val SEATED_ONLY = "SECRETARIES_AND_CHAIR"

        /** The meeting statuses a room shown in each state may have (one whose closing time passed is CLOSED while SCHEDULED). */
        private val STATUSES =
            mapOf(
                RoomState.DRAFT to setOf(MeetingStatus.DRAFT),
                RoomState.OPEN to setOf(MeetingStatus.SCHEDULED),
                RoomState.CLOSED to setOf(MeetingStatus.SCHEDULED, MeetingStatus.CLOSED),
                RoomState.WITHDRAWN to setOf(MeetingStatus.CANCELLED),
            )
    }
}
