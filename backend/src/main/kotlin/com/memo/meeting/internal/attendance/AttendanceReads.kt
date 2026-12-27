package com.memo.meeting.internal.attendance

import com.memo.common.authz.ForbiddenException
import com.memo.identity.UserSummaries
import com.memo.meeting.AttendanceCapacity
import com.memo.meeting.AttendanceEventKind
import com.memo.meeting.AttendanceMode
import com.memo.meeting.AttendanceState
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.AudienceSource
import com.memo.meeting.internal.AudienceStore
import com.memo.meeting.internal.ItemStore
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingNotFoundException
import com.memo.meeting.internal.MeetingRelation
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.actorOrNull
import com.memo.meeting.internal.committee
import com.memo.meeting.internal.quorum.LiveQuorum
import com.memo.meeting.internal.quorum.QuorumAt
import com.memo.meeting.internal.requireCommittee
import com.memo.meeting.internal.requireMeeting
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/**
 * Reading the register and the live quorum (design E05 §3, §4), inside a tenant transaction:
 *  - the register: every person and event for the officers (secretaries, the chair, `forums.manage`); the viewer's own row
 *    and the counts for the audience (members, alternates, guests, item attendees); 403 for `forum.read` alone;
 *  - the meeting-level quorum: the seats for officers, the numbers for members and alternates;
 *  - the quorum's changes: officers only.
 * Invisible meetings answer 404.
 */
@Component
class AttendanceReads(
    private val guard: MeetingGuard,
    private val access: MeetingAccess,
    private val audience: AudienceStore,
    private val store: AttendanceStore,
    private val log: MeetingProgressStore,
    private val live: LiveQuorum,
    private val users: UserSummaries,
    private val items: ItemStore,
    private val presenters: Presenters,
) {
    fun register(meetingId: UUID): AttendanceResponse {
        val (meeting, relation) = guard.requireVisible(meetingId)
        meeting.requireMeeting("attendance register")
        meeting.requireCommittee("attendance register")
        if (relation == MeetingRelation.READER) throw ForbiddenException(null)
        val officer = relation == MeetingRelation.OFFICER
        val events = store.events(meeting.id)
        // Each read once (E07 T5's refetch budget): the rows, the moves and the names serve the quorum, the people and the rest.
        val rows = store.rows(meeting.id)
        val progress = log.progress(meeting.id)
        val names = NameBook(users)
        val now = live.evaluate(meeting, events = events, rows = rows)
        val people = people(meeting, events, now, rows, progress, names)
        val actor = actorOrNull()
        val recorders = if (officer) names.of(events.mapNotNull { it.recordedBy }) else emptyMap()
        val voided = events.mapNotNull { it.voidsEventId }.toSet()
        val presenting =
            presenters.may(
                meeting,
                people.filter { it.state == AttendanceState.PRESENT }.map { it.userId }.toSet(),
                progress.lastOrNull()?.itemId,
            )
        return AttendanceResponse(
            meetingId = meeting.id,
            status = meeting.status,
            canRecord = officer && access.manages(meeting.committee.forumId) && meeting.status in OPEN,
            correcting = meeting.status == MeetingStatus.HELD,
            canPresent = presenting.role != null,
            presentingAs = presenting.role,
            presidingRecused = presenting.recused,
            itemInProgress = progress.lastOrNull()?.let { progressOf(meeting, it, progress.size, names) },
            counts = counts(people),
            mine = people.firstOrNull { it.userId == actor },
            people = if (officer) people else null,
            events = if (officer) events.map { it.response(it.id in voided, recorders) } else null,
            quorum = quorumView(now, officer, relation, names),
        )
    }

    /**
     * The quorum of the meeting, or of [itemId] (an item of the meeting, else 404), at [at] (null: now): officers with the
     * seats (the counts only for an item they are recused from), members and alternates the numbers.
     */
    fun quorum(
        meetingId: UUID,
        at: Instant?,
        itemId: UUID? = null,
    ): LiveQuorumResponse {
        val (meeting, relation) = guard.requireVisible(meetingId)
        meeting.requireMeeting("attendance register")
        meeting.requireCommittee("attendance register")
        if (itemId != null && items.find(itemId)?.meetingId != meeting.id) throw MeetingNotFoundException("item")
        val officer = relation == MeetingRelation.OFFICER
        return quorumView(live.evaluate(meeting, at, itemId), officer, relation) ?: throw ForbiddenException(null)
    }

    /** The quorum reached, lost and restored, of the meeting and of the items in progress, oldest first: officers only. */
    fun changes(meetingId: UUID): List<QuorumChangeResponse> {
        val (meeting, relation) = guard.requireVisible(meetingId)
        meeting.requireMeeting("attendance register")
        meeting.requireCommittee("attendance register")
        if (relation != MeetingRelation.OFFICER) throw ForbiddenException(null)
        return log.changes(meeting.id, level = null).map {
            QuorumChangeResponse(it.id, it.level, it.kind, it.at, it.itemId, it.needed, it.present, it.unmet, it.causeEventId)
        }
    }

    /** What a write answers: [recorded]'s event, its person's row and the live quorum (officers' view). */
    fun recorded(
        meetingId: UUID,
        recorded: Recorded,
    ): RecordedAttendanceResponse {
        val (meeting, relation) = guard.requireVisible(meetingId)
        meeting.requireMeeting("attendance register")
        meeting.requireCommittee("attendance register")
        val events = store.events(meeting.id)
        val now = live.evaluate(meeting, events = events)
        val person = people(meeting, events, now).single { it.userId == recorded.row.userId }
        val names = users.names(listOfNotNull(recorded.event.recordedBy))
        return RecordedAttendanceResponse(
            event = recorded.event.response(false, names),
            person = person,
            quorum = checkNotNull(quorumView(now, true, relation)),
        )
    }

    /**
     * What a move answers (design E07 §3): progress row [progressId] of [meetingId] (or, for a move stored before E07, the
     * latest of [itemId]), with its number among the moves and who made it.
     */
    fun progressed(
        meetingId: UUID,
        progressId: UUID?,
        itemId: UUID,
    ): ItemProgressResponse {
        val (meeting, _) = guard.requireVisible(meetingId)
        val rows = log.progress(meeting.id)
        val index = rows.indexOfLast { if (progressId != null) it.id == progressId else it.itemId == itemId }
        check(index >= 0) { "progress $progressId of $meetingId" }
        return progressOf(meeting, rows[index], index + 1)
    }

    /** "Now: item n": [row], the [seq]th move, and who made it ("Moved by the chair"). */
    private fun progressOf(
        meeting: MeetingRow,
        row: ItemProgressRow,
        seq: Int,
        names: NameBook = NameBook(users),
    ): ItemProgressResponse {
        val by =
            row.recordedBy?.let { user ->
                ItemProgressByResponse(names.of(listOf(user))[user] ?: "", presenters.shown(meeting, user))
            }
        return ItemProgressResponse(row.itemId, row.startedAt, seq, by)
    }

    /** Everyone on the register, and the audience not on it yet (EXPECTED, no version), by capacity and name. */
    private fun people(
        meeting: MeetingRow,
        events: List<AttendanceEventRow>,
        now: QuorumAt,
        registered: List<AttendanceRow> = store.rows(meeting.id),
        progress: List<ItemProgressRow> = log.progress(meeting.id),
        book: NameBook = NameBook(users),
    ): List<AttendancePersonResponse> {
        val rows = registered.associateBy { it.userId }
        val pending =
            audience
                .audience(meeting.id)
                .groupBy { it.userId }
                .filterKeys { it !in rows }
                .mapNotNull { (user, own) ->
                    AttendanceRules.capacity(own)?.let { capacity ->
                        val stand =
                            own.firstOrNull { it.source == AudienceSource.ALTERNATE }.takeIf {
                                capacity ==
                                    AttendanceCapacity.ALTERNATE
                            }
                        AttendanceRow(meeting.id, user, capacity, stand?.forMemberId, stand?.forUserId, Standing(), Instant.EPOCH, -1)
                    }
                }
        val all = rows.values + pending
        val names = book.of(all.map { it.userId } + all.mapNotNull { it.forUserId })
        val roles = now.roster.groupBy { it.userId }.mapValues { (_, seats) -> seats.minOf { it.role } }
        val counted = now.seats.map { it.userId }.toSet()
        val threshold = AttendanceRules.lateAfter(meeting, progress)
        val byPerson = events.groupBy { it.userId }
        return all
            .map { row ->
                val standing = AttendanceRules.replay(byPerson[row.userId].orEmpty())
                AttendancePersonResponse(
                    userId = row.userId,
                    name = names[row.userId].orEmpty(),
                    capacity = row.capacity,
                    role = roles[row.userId],
                    standingInFor = row.forUserId?.let { AttendancePersonRef(it, names[it].orEmpty()) },
                    state = standing.state,
                    mode = standing.mode,
                    steppedOutOf = standing.steppedOutOf,
                    firstArrivedAt = standing.firstArrivedAt,
                    lastLeftAt = standing.lastLeftAt,
                    arrivedDuringItem = standing.arrivedDuringItem,
                    leftDuringItem = standing.leftDuringItem,
                    joinedLate = AttendanceRules.joinedLate(standing, threshold),
                    leftEarly = standing.state == AttendanceState.LEFT,
                    counted = row.userId in counted,
                    version = row.version.takeIf { it >= 0 },
                )
            }.sortedWith(compareBy({ it.capacity.ordinal }, { it.name.lowercase() }, { it.userId }))
    }

    private fun counts(people: List<AttendancePersonResponse>): AttendanceCountsResponse {
        fun count(state: AttendanceState) = people.count { it.state == state }
        val present = people.filter { it.state == AttendanceState.PRESENT }
        return AttendanceCountsResponse(
            inPerson = present.count { it.mode == AttendanceMode.IN_PERSON },
            remote = present.count { it.mode == AttendanceMode.REMOTE },
            left = count(AttendanceState.LEFT),
            apologies = count(AttendanceState.APOLOGIES),
            absent = count(AttendanceState.ABSENT),
            expected = count(AttendanceState.EXPECTED),
            total = people.size,
        )
    }

    /**
     * The quorum as [relation] sees it: seats for officers (not for an item they are recused from), numbers for members and
     * alternates, nothing for others.
     */
    private fun quorumView(
        quorum: QuorumAt,
        officer: Boolean,
        relation: MeetingRelation,
        book: NameBook = NameBook(users),
    ): LiveQuorumResponse? {
        if (!officer && relation != MeetingRelation.MEMBER && relation != MeetingRelation.ALTERNATE) return null
        val result = quorum.result
        val seats =
            if (officer && actorOrNull() !in quorum.recused) {
                val filled = quorum.seats.associateBy { it.memberId }
                val names = book.of(quorum.roster.map { it.userId } + quorum.seats.map { it.userId })
                quorum.roster.map { seat ->
                    val by = filled[seat.memberId]
                    QuorumSeatResponse(
                        memberId = seat.memberId,
                        holder = AttendancePersonRef(seat.userId, names[seat.userId].orEmpty()),
                        role = seat.role,
                        voting = seat.voting,
                        filledBy = by?.let { AttendancePersonRef(it.userId, names[it.userId].orEmpty()) },
                        byAlternate = by?.byAlternate ?: false,
                        remote = by?.remote ?: false,
                        recused = seat.userId in quorum.recused,
                        steppedOut = seat.userId in quorum.steppedOut,
                        notVoting = seat.userId in quorum.notVoting,
                    )
                }
            } else {
                null
            }
        return LiveQuorumResponse(
            quorum.at,
            quorum.itemId,
            result.quorate,
            result.basis,
            result.needed,
            result.present,
            result.unmet,
            seats,
        )
    }

    private fun AttendanceEventRow.response(
        voided: Boolean,
        names: Map<UUID, String>,
    ) = AttendanceEventResponse(
        id = id,
        userId = userId,
        kind = kind,
        mode = mode,
        at = at,
        itemId = itemId,
        voidsEventId = voidsEventId,
        reason = reason,
        note = note,
        source = source,
        correction = correction,
        voided = voided && kind != AttendanceEventKind.VOIDED,
        recordedBy = recordedBy?.let { AttendancePersonRef(it, names[it].orEmpty()) },
        recordedAt = recordedAt,
    )

    private companion object {
        /** The statuses in which a secretary records on the register (apologies only while scheduled; corrections once held). */
        val OPEN = setOf(MeetingStatus.SCHEDULED, MeetingStatus.IN_PROGRESS, MeetingStatus.HELD)
    }
}

/**
 * The names one read needs, each fetched once: a register read asks for the people's, then the recorders', the seats' and
 * the presenter's, nearly always the same people (E07 T5: one `identity_user` read in place of four).
 */
internal class NameBook(
    private val users: UserSummaries,
) {
    private val known = HashMap<UUID, String>()
    private val asked = HashSet<UUID>()

    fun of(ids: Collection<UUID>): Map<UUID, String> {
        val missing = ids.filter { it !in asked }.toSet()
        if (missing.isNotEmpty()) {
            known.putAll(users.names(missing))
            asked.addAll(missing)
        }
        return known
    }
}
