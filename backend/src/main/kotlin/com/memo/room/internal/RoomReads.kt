package com.memo.room.internal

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
    /** The officers' only. */
    val counts: RoomCounts?,
    val mayManage: Boolean,
    /** The last "Remind now": the officers' only, null when never. */
    val reminded: Reminded? = null,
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
)

data class MyRoom(
    val meetingId: UUID,
    val label: String?,
    /** The room's title: its invitees see it while it is open. */
    val title: String?,
    val committee: String,
    val closesAt: Instant,
    /** The matters they may review and have not signed off on. */
    val pending: Int,
)

data class ForumRoom(
    val meetingId: UUID,
    val label: String?,
    val title: String?,
    val state: RoomState,
    val closesAt: Instant,
    /** Current invitees; the officers' only. */
    val invitees: Int?,
    /** Invitees with at least one sign-off; the officers' only. */
    val signedOff: Int?,
)

/**
 * The reads of review rooms (Phase 5 E09 design §3): a room's summary (its officers; its invitees while open, and after
 * the close their own sign-offs and the matters' numbers only), the officers' tracker (matters they are recused from left
 * out), "My review rooms" and a committee's rooms. A room the caller does not see is 404, as its meeting is.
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
            // After the close (or the withdrawal of an opened room) an invitee keeps their own sign-offs, with the matters'
            // numbers only (design §3); a draft withdrawn was never theirs.
            val ended = room.status == MeetingStatus.CLOSED || (room.status == MeetingStatus.CANCELLED && room.label != null)
            if (!ended || !rooms.invited(meetingId, me)) throw RoomNotFoundException()
            return closedForInvitee(room, me)
        }
        val mine = latestOf(store.ofUser(me, listOf(meetingId)))
        val items =
            matters(view).map { item ->
                val access = access(view, item.id)
                val own = mine[item.id to me]
                RoomMatter(
                    itemId = item.id,
                    number = item.number,
                    title = item.title.takeIf { access == MatterAccess.FULL || access == MatterAccess.TITLE },
                    access = access,
                    mayReview = rooms.eligible(view, item.id),
                    mine = own?.let { MySignOff(it.choice, it.comment, it.revision, it.createdAt) },
                )
            }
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
            counts = if (view.officer) counts(room, view) else null,
            mayManage = view.manages,
            reminded = if (view.officer) reminders.lastReminded(room.id) else null,
        )
    }

    /** The officers' tracker: 404 for anyone else (an invitee included). */
    fun tracker(meetingId: UUID): List<TrackerMatter> {
        val room = rooms.room(meetingId) ?: throw RoomNotFoundException()
        val view = viewers.find(meetingId)?.takeIf { it.officer } ?: throw RoomNotFoundException()
        val all = rooms.invitees(meetingId, removed = true)
        val rows = store.ofRoom(room.id)
        val latest = latestOf(rows)
        val recused = recusals.ofMeeting(room.id)
        val names = users.of(all.map { it.userId }.distinct())
        // An officer recused from a matter does not see it here (ADR-0062).
        val seen = matters(view).filter { view.seesItem(it.id) && it.id !in view.recused }
        val reviewers = reviewers(room, all.filter { it.removedAt == null }.map { it.userId })
        return seen.map { item ->
            TrackerMatter(
                itemId = item.id,
                number = item.number,
                rows =
                    all.mapNotNull { invitee ->
                        val user = invitee.userId
                        val own = rows.filter { it.itemId == item.id && it.userId == user }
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
                                own
                                    .filter { it.id != current?.id }
                                    .map { TrackerEntry(it.choice, it.comment, it.revision, it.createdAt) },
                        )
                    },
            )
        }
    }

    /** The open rooms the caller is invited to, by closing time, with what is pending for them. */
    fun mine(): List<MyRoom> {
        val me = actor()
        val open = rooms.openRoomsOf(me)
        if (open.isEmpty()) return emptyList()
        val views = viewers.findAll(open.map { it.id })
        val latest = latestOf(store.ofUser(me, open.map { it.id }))
        return open.mapNotNull { room ->
            val view = views[room.id] ?: return@mapNotNull null
            val pending = matters(view).count { rooms.eligible(view, it.id) && latest[it.id to me] == null }
            MyRoom(room.id, room.label, room.title, committee(room), room.endsAt, pending)
        }
    }

    /** A committee's rooms the caller sees, newest first: every one for its officers, the open ones they are invited to for others. */
    fun ofForum(
        forumId: UUID,
        states: Set<RoomState>,
    ): List<ForumRoom> {
        rooms.requireForum(forumId)
        val all = rooms.ofForum(forumId)
        val views = viewers.findAll(all.map { it.id })
        return all
            .filter { it.id in views && (states.isEmpty() || state(it) in states) }
            .take(MAX_LISTED)
            .map { room ->
                val officer = views.getValue(room.id).officer
                val invitees = if (officer) rooms.invitees(room.id) else null
                val signers = if (officer) store.ofRoom(room.id).map { it.userId }.toSet() else null
                ForumRoom(
                    meetingId = room.id,
                    label = room.label,
                    title = room.title,
                    state = state(room),
                    closesAt = room.endsAt,
                    invitees = invitees?.size,
                    signedOff = invitees?.count { signers.orEmpty().contains(it.userId) },
                )
            }
    }

    private fun closedForInvitee(
        room: MeetingRef,
        me: UUID,
    ): RoomSummary {
        val own = store.ofUser(me, listOf(room.id))
        val latest = latestOf(own)
        val numbers =
            viewers
                .ofUser(room.id, me)
                ?.agenda
                ?.items
                .orEmpty()
                .associate { it.id to it.number }
        val items =
            latest.values
                .sortedBy { it.createdAt }
                .map {
                    val mine = MySignOff(it.choice, it.comment, it.revision, it.createdAt)
                    RoomMatter(it.itemId, numbers[it.itemId], null, MatterAccess.HIDDEN, false, mine)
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
        )
    }

    private fun committee(room: MeetingRef): String = directory.forum(room.forumId)?.name.orEmpty()

    /** The current invitees as the paper rule sees each of them (one statement per fifty). */
    private fun reviewers(
        room: MeetingRef,
        userIds: List<UUID>,
    ): Map<UUID, MeetingView> = if (userIds.isEmpty()) emptyMap() else viewers.ofUsers(room.id, userIds.associateWith { false })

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

    companion object {
        /** A committee's rooms listed at once, newest first. */
        const val MAX_LISTED = 200

        fun state(room: MeetingRef): RoomState =
            when (room.status) {
                MeetingStatus.DRAFT -> RoomState.DRAFT
                MeetingStatus.SCHEDULED -> RoomState.OPEN
                MeetingStatus.CANCELLED -> RoomState.WITHDRAWN
                else -> RoomState.CLOSED
            }
    }
}
