package com.memo.meeting.internal

import com.memo.common.web.Cursors
import com.memo.forum.ForumDirectory
import com.memo.identity.UserSummaries
import com.memo.meeting.CirculationForm
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMinutesSummaries
import com.memo.meeting.MeetingMinutesSummary
import com.memo.meeting.MeetingMode
import com.memo.meeting.MeetingStatus
import com.memo.meeting.internal.invite.InvitationPanel
import com.memo.meeting.internal.rsvp.MeetingRsvpResponse
import com.memo.meeting.internal.rsvp.ReplyReads
import com.memo.org.OrgDirectory
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.beans.factory.ObjectProvider
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.UUID

data class MeetingGuestResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val userId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    val note: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val addedAt: Instant,
)

/** A meeting as the viewer may see it (design E03 §3); the place and link only for the audience and officers. */
data class MeetingResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    /** Its committee; null for a meeting without one (ADR-0085), which has an [organiser] instead. */
    val forumId: UUID?,
    val forumName: String?,
    val forumCode: String?,
    /** The committee type version pinned at creation. */
    val typeVersion: Int?,
    /** Who runs a meeting without a committee; null for a committee's. */
    val organiser: PersonResponse?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: MeetingKind,
    val title: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val endsAt: Instant,
    /** The IANA zone the meeting is held in. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    /** The start and end on the clock of [timeZone]. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val localStartsAt: LocalDateTime,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val localEndsAt: LocalDateTime,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mode: MeetingMode,
    /** Null for `forum.read` holders outside the audience. */
    val location: String?,
    val joinUrl: String?,
    val joinDetails: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val classificationId: UUID,
    val number: Int?,
    /** "BRC 3/2026", once the agenda is first published. */
    val label: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: MeetingStatus,
    /** Why it was cancelled. */
    val statusReason: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val relation: MeetingRelation,
    /** Whether the viewer may edit, schedule, run and cancel it, and change its guests. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val canManage: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val guests: List<MeetingGuestResponse>,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
    /** The viewer's own answer to "Will you attend?" (design E05 §3); null when they do not answer this meeting. */
    val rsvp: MeetingRsvpResponse? = null,
    /** The invitation's state, for the officers only (design E05 §3); null for others and before scheduling. */
    val invitation: MeetingInvitationSummaryResponse? = null,
    /** A circulation's form (Phase 5 E05); null for a meeting. A circulation runs from [startsAt] to its deadline, [endsAt]. */
    val form: CirculationForm? = null,
    /**
     * What sending a circulation out warns about, per item (Phase 5 E05): `FEW_VOTERS` for a secret ballot fewer than three
     * may vote on (its counts may tell each choice). Null on every other answer.
     */
    val warnings: List<ItemWarningResponse>? = null,
    /** When the organiser shared what was agreed (ADR-0085): only they see it before; null for a committee's meeting. */
    val agreedSharedAt: Instant? = null,
)

/** A warning on one item of the meeting: its [code] (`FEW_VOTERS`). */
data class ItemWarningResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val code: String,
)

/** When a meeting's invitations went out, for its officers (flow W1: "Invitations sent 12 Nov · last update 3 Dec"). */
data class MeetingInvitationSummaryResponse(
    /** The version of the meeting the invitations describe. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sequence: Int,
    /** The first invitation sent; null before the first send. */
    val sentAt: Instant?,
    /** The latest message sent to anyone. */
    val lastSentAt: Instant?,
    /** A send is waiting (debounced after a change). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val pending: Boolean,
)

/** A meeting in a list ("My meetings", a committee's Meetings tab). */
data class MeetingSummaryResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    /** Its committee; null for a meeting without one (ADR-0085), which has an [organiser] instead. */
    val forumId: UUID?,
    val forumName: String?,
    val forumCode: String?,
    val organiser: PersonResponse?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: MeetingKind,
    val title: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val startsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val endsAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val timeZone: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val localStartsAt: LocalDateTime,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val localEndsAt: LocalDateTime,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mode: MeetingMode,
    val location: String?,
    val joinUrl: String?,
    val label: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: MeetingStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val relation: MeetingRelation,
    /** "My meetings" only: the latest published revision of the agenda; null before the first. */
    val agendaRevision: Int? = null,
    /** "My meetings" only: the last revision the viewer looked at; null when never. */
    val lastSeenRevision: Int? = null,
    /** "My meetings" only: the lines changed since the viewer last looked, as far as they see them; null when not counted. */
    val changesSinceSeen: Int? = null,
    /** The viewer's own answer to "Will you attend?" (design E05 §3); null when they do not answer this meeting. */
    val rsvp: MeetingRsvpResponse? = null,
    /** "My meetings" only: the meeting's minutes and what the viewer has to do with them (design E06 §3); null without minutes. */
    val minutes: MeetingMinutesSummary? = null,
    /** A circulation's form (Phase 5 E05); null for a meeting. */
    val form: CirculationForm? = null,
    /** How many of the people invited have answered, for the organiser of a meeting without a committee; null for others. */
    val replies: ReplyTallyResponse? = null,
)

/** "2 of 3 replied": answers for the meeting's current times. */
data class ReplyTallyResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val answered: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val invited: Int,
)

data class MeetingPageResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<MeetingSummaryResponse>,
    /** Pass as `cursor` for the next page; null on the last one. */
    val nextCursor: String?,
)

/**
 * Reading meetings (design E03 §3): one, a forum's by date with a cursor, and "My meetings". Every row passes the
 * actor's relation ([MeetingAccess.relation]); the place and link are left out for `forum.read` holders.
 */
@Component
class MeetingReads(
    private val lists: MeetingListStore,
    private val open: OpenMeetingStore,
    private val access: MeetingAccess,
    private val guard: MeetingGuard,
    private val audience: AudienceStore,
    private val directory: ForumDirectory,
    private val hosts: MeetingHosts,
    private val users: UserSummaries,
    private val org: OrgDirectory,
    private val agendas: MemberAgendas,
    private val replies: ReplyReads,
    private val invitations: InvitationPanel,
    private val minutes: ObjectProvider<MeetingMinutesSummaries>,
) {
    fun get(id: UUID): MeetingResponse {
        val (meeting, relation) = guard.requireVisible(id)
        return detail(meeting, relation)
    }

    fun detail(
        meeting: MeetingRow,
        relation: MeetingRelation,
    ): MeetingResponse {
        val forum = hosts.forum(meeting)
        val guests = audience.guests(meeting.id)
        val names = users.names(guests.map { it.userId } + listOfNotNull(meeting.organiserId))
        val place = relation != MeetingRelation.READER
        return MeetingResponse(
            id = meeting.id,
            forumId = meeting.forumId,
            forumName = forum?.name,
            forumCode = forum?.code,
            typeVersion = meeting.typeVersion,
            organiser = meeting.organiserId?.let { PersonResponse(it, names[it].orEmpty()) },
            kind = meeting.kind,
            title = meeting.title,
            startsAt = meeting.startsAt,
            endsAt = meeting.endsAt,
            timeZone = meeting.zone.id,
            localStartsAt = LocalDateTime.ofInstant(meeting.startsAt, meeting.zone),
            localEndsAt = LocalDateTime.ofInstant(meeting.endsAt, meeting.zone),
            mode = meeting.mode,
            location = meeting.location.takeIf { place },
            joinUrl = meeting.joinUrl.takeIf { place },
            joinDetails = meeting.joinDetails.takeIf { place },
            classificationId = meeting.classificationId,
            number = meeting.number,
            label = meeting.label,
            status = meeting.status,
            statusReason = meeting.statusReason,
            relation = relation,
            canManage = access.manages(meeting),
            guests =
                guests.map {
                    MeetingGuestResponse(
                        it.userId,
                        names[it.userId].orEmpty(),
                        it.note.takeIf {
                            relation.runs ||
                                !meeting.open
                        },
                        it.addedAt,
                    )
                },
            version = meeting.version,
            rsvp = replies.summaries(listOf(meeting))[meeting.id],
            invitation = if (relation.runs) invitations.summary(meeting.id) else null,
            form = meeting.form,
            agreedSharedAt = meeting.agreedSharedAt,
        )
    }

    /**
     * The forum's meetings starting in [from]–[to] (days in the tenant's zone, either open), in [statuses] (none: all),
     * by start time after [cursor]. Officers see drafts; the audience its meetings past DRAFT; `forum.read` all past DRAFT.
     */
    fun ofForum(
        forumId: UUID,
        from: LocalDate?,
        to: LocalDate?,
        statuses: Set<MeetingStatus>,
        cursor: String?,
    ): MeetingPageResponse {
        val forum = guard.requireForum(forumId)
        val officer = access.officer(forum.id)
        val allowed = statuses.ifEmpty { MeetingStatus.entries.toSet() } - setOfNotNull(MeetingStatus.DRAFT.takeUnless { officer })
        val window =
            MeetingWindow(
                from = from?.let { org.startOf(it) },
                to = to?.let { org.startOf(it.plusDays(1)) },
                statuses = allowed,
                after = cursor?.let { Cursors.decode(it) },
                limit = PAGE + 1,
            )
        val audienceOf = actorOrNull().takeUnless { officer || access.readsAll() }
        val rows = lists.page(forum.id, window, audienceOf)
        val page = rows.take(PAGE)
        val next = page.lastOrNull()?.takeIf { rows.size > PAGE }?.let { Cursors.encode(it.startsAt, it.id) }
        return MeetingPageResponse(summaries(page), next)
    }

    /**
     * "My meetings": those the actor is in the audience of (past DRAFT), and every meeting of the forums they are a
     * secretary or the chair of, and every meeting without a committee they organise, ending on or after [from] (default 30 days ago), by start time; at most [MINE].
     */
    fun mine(from: LocalDate?): List<MeetingSummaryResponse> {
        val user = actorOrNull() ?: return emptyList()
        val since = org.startOf(from ?: org.today().minusDays(RECENT_DAYS))
        val officerOf = directory.rolesOf(user).keys.filter { access.officer(it) }
        val rows =
            (
                lists.ofAudienceFrom(user, since, MINE) + lists.ofForumsFrom(officerOf, since, MINE) +
                    lists.organisedBy(user, since, MINE)
            ).distinctBy { it.id }
        val mine = rows.sortedWith(compareBy({ it.startsAt }, { it.id })).take(MINE)
        val counts = agendas.counts(mine)
        // The minutes' line (E06): their stage and what the viewer has to do, from the minutes module when it is there.
        val minutesOf = minutes.ifAvailable?.of(mine.map { it.id }).orEmpty()
        return summaries(mine).map { s ->
            val counted =
                counts[s.id]?.let { (latest, seen, changed) ->
                    s.copy(agendaRevision = latest, lastSeenRevision = seen, changesSinceSeen = changed)
                } ?: s
            counted.copy(minutes = minutesOf[s.id])
        }
    }

    private fun summaries(rows: List<MeetingRow>): List<MeetingSummaryResponse> {
        val forums = hosts.forums(rows)
        val organisers = users.names(rows.mapNotNull { it.organiserId }.toSet())
        val relations = access.relations(rows)
        val rsvps = replies.summaries(rows)
        val tallies = open.tallies(rows.map { it.id }.filter { relations[it] == MeetingRelation.ORGANISER })
        return rows.mapNotNull { meeting ->
            relations[meeting.id]?.let { relation ->
                val forum = meeting.forumId?.let(forums::getValue)
                val place = relation != MeetingRelation.READER
                MeetingSummaryResponse(
                    id = meeting.id,
                    forumId = meeting.forumId,
                    forumName = forum?.name,
                    forumCode = forum?.code,
                    organiser = meeting.organiserId?.let { PersonResponse(it, organisers[it].orEmpty()) },
                    kind = meeting.kind,
                    title = meeting.title,
                    startsAt = meeting.startsAt,
                    endsAt = meeting.endsAt,
                    timeZone = meeting.zone.id,
                    localStartsAt = LocalDateTime.ofInstant(meeting.startsAt, meeting.zone),
                    localEndsAt = LocalDateTime.ofInstant(meeting.endsAt, meeting.zone),
                    mode = meeting.mode,
                    location = meeting.location.takeIf { place },
                    joinUrl = meeting.joinUrl.takeIf { place },
                    label = meeting.label,
                    status = meeting.status,
                    relation = relation,
                    rsvp = rsvps[meeting.id],
                    form = meeting.form,
                    replies = tallies[meeting.id]?.let { (answered, invited) -> ReplyTallyResponse(answered, invited) },
                )
            }
        }
    }

    private fun OrgDirectory.startOf(day: LocalDate): Instant = day.atStartOfDay(zone()).toInstant()

    companion object {
        const val PAGE = 50
        const val MINE = 100
        const val RECENT_DAYS = 30L
    }
}
