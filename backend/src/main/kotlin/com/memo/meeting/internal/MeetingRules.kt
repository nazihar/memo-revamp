package com.memo.meeting.internal

import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMode
import com.memo.meeting.MeetingStatus
import java.net.URI
import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.util.UUID

/** Which kinds an action is for: meetings (ordinary and special), circulations, review rooms, or any of them. */
enum class ActionScope { MEETING, CIRCULATION, ROOM, ANY }

/**
 * What a secretary does to a meeting, and the statuses it may start from (the state machine of design E03 §1.1). [to] is
 * the status it moves to; null keeps the status. Anything else answers 409 `WRONG_STATE`. A circulation (Phase 5 E05,
 * ADR-0060 amended) and a review room (Phase 5 E09, ADR-0083) have their own actions ([scope]) and share only [CANCEL]
 * (their withdrawal) with meetings.
 */
enum class MeetingAction(
    val from: Set<MeetingStatus>,
    val to: MeetingStatus?,
    /** How the message of a refusal says it: "cannot be …". */
    private val verb: String,
    val scope: ActionScope = ActionScope.MEETING,
) {
    /** Title, kind, place, mode, link, classification. */
    EDIT(setOf(MeetingStatus.DRAFT, MeetingStatus.SCHEDULED), null, "edited"),
    SCHEDULE(setOf(MeetingStatus.DRAFT), MeetingStatus.SCHEDULED, "scheduled"),

    /** New times; a draft's times change the same way, without a reason. */
    RESCHEDULE(setOf(MeetingStatus.DRAFT, MeetingStatus.SCHEDULED), null, "rescheduled"),
    START(setOf(MeetingStatus.SCHEDULED), MeetingStatus.IN_PROGRESS, "started"),
    END(setOf(MeetingStatus.IN_PROGRESS), MeetingStatus.HELD, "ended"),

    /** A draft is discarded, a scheduled meeting called off, a circulation or a room withdrawn; either way with a reason. */
    CANCEL(setOf(MeetingStatus.DRAFT, MeetingStatus.SCHEDULED), MeetingStatus.CANCELLED, "cancelled", ActionScope.ANY),

    /** Add or remove guests: until the meeting is held. */
    GUESTS(setOf(MeetingStatus.DRAFT, MeetingStatus.SCHEDULED, MeetingStatus.IN_PROGRESS), null, "given or relieved of guests"),

    /** The chair confirmed the minutes (E06, ADR-0066): attendance and declarations freeze. */
    APPROVE_MINUTES(setOf(MeetingStatus.HELD), MeetingStatus.MINUTES_APPROVED, "given approved minutes"),

    /** A circulation goes out: its agenda's revision 1 is published and it takes its number ("BRC C1/2026"). */
    CIRCULATE(setOf(MeetingStatus.DRAFT), MeetingStatus.SCHEDULED, "circulated", ActionScope.CIRCULATION),

    /** Its last vote closed (the system): its decisions are then numbered and released. */
    END_CIRCULATION(setOf(MeetingStatus.SCHEDULED), MeetingStatus.HELD, "ended", ActionScope.CIRCULATION),

    /** Its decisions were numbered, released and made final (the `minutes-release` job): it has no minutes. */
    CLOSE_CIRCULATION(setOf(MeetingStatus.HELD), MeetingStatus.CLOSED, "closed", ActionScope.CIRCULATION),

    /** A room is opened (Phase 5 E09): revision 1 is published to its invitees and it takes its number ("MCC R1/2026"). */
    OPEN_ROOM(setOf(MeetingStatus.DRAFT), MeetingStatus.SCHEDULED, "opened", ActionScope.ROOM),

    /** An open room closes later. */
    EXTEND_ROOM(setOf(MeetingStatus.SCHEDULED), null, "extended", ActionScope.ROOM),

    /** An open room closes, by hand or at its closing time: sign-offs freeze and invitees no longer read it. */
    CLOSE_ROOM(setOf(MeetingStatus.SCHEDULED), MeetingStatus.CLOSED, "closed", ActionScope.ROOM),

    /** Invite people to a room, or remove an invitee: while it is a draft or open. */
    INVITE(setOf(MeetingStatus.DRAFT, MeetingStatus.SCHEDULED), null, "given invitees", ActionScope.ROOM),
    ;

    fun allows(status: MeetingStatus): Boolean = status in from

    /**
     * The status after the action on [meeting]: a meeting's action on a circulation is refused with 409 `CIRCULATION` and on
     * a room with 409 `REVIEW_ROOM`; a circulation's on anything else with 409 `NOT_CIRCULATION`, a room's with 409
     * `NOT_REVIEW_ROOM`; then by status, as [next].
     */
    fun next(meeting: MeetingRow): MeetingStatus {
        when (scope) {
            ActionScope.MEETING -> {
                meeting.refuseUnlessSitting { "it cannot be $verb as a meeting is" }
            }

            ActionScope.CIRCULATION -> {
                refuseIf(meeting.kind != MeetingKind.CIRCULATION, "NOT_CIRCULATION") { "Only a circulation is $verb this way." }
            }

            ActionScope.ROOM -> {
                refuseIf(meeting.kind != MeetingKind.REVIEW, "NOT_REVIEW_ROOM") { "Only a review room is $verb this way." }
            }

            ActionScope.ANY -> {}
        }
        return next(meeting.status)
    }

    /** The status after the action from [status]; refused with `WRONG_STATE` when the action is not allowed there. */
    fun next(status: MeetingStatus): MeetingStatus {
        refuseIf(!allows(status), "WRONG_STATE") { "A meeting that is ${status.name.lowercase()} cannot be $verb." }
        return to ?: status
    }
}

/**
 * Refuses a meeting-only feature on a circulation (Phase 5 E05 T6, ADR-0060 amended) with 409 `CIRCULATION`, and on a
 * review room (Phase 5 E09, ADR-0083) with 409 `REVIEW_ROOM`: neither sits, so neither has a [feature] (invitations,
 * replies, a register, a live quorum, minutes).
 */
fun MeetingRow.requireMeeting(feature: String) = refuseUnlessSitting { "it has no $feature" }

/** The committee that holds a meeting, with the type version whose policies apply to it. */
data class CommitteeHost(
    val forumId: UUID,
    val typeVersion: Int,
)

/**
 * The committee of [this] meeting; 409 `NO_COMMITTEE` when it has none (ADR-0085): it has no [feature] (a chair, votes,
 * minutes, a quorum, declarations). Asked only after the actor was found to see the meeting, so nobody else learns of it.
 */
fun MeetingRow.requireCommittee(feature: String): CommitteeHost {
    refuseIf(open, "NO_COMMITTEE") { "This meeting has no committee: it has no $feature." }
    return CommitteeHost(checkNotNull(forumId), checkNotNull(typeVersion))
}

/** The committee of [this] meeting, where only a committee's meeting makes sense: 409 `NO_COMMITTEE` otherwise. */
internal val MeetingRow.committee: CommitteeHost
    get() = requireCommittee("committee's rules")

/**
 * The committee's meeting [id]; null for none and for one without a committee (ADR-0085): what votes, minutes, board books
 * and the committee's actions are built on never reaches such a meeting.
 */
internal fun MeetingStore.ofCommittee(id: UUID): MeetingRow? = find(id)?.takeUnless { it.open }

/** 409 `CIRCULATION` or `REVIEW_ROOM` unless people sit for [this] meeting; [what] ends the message. */
internal fun MeetingRow.refuseUnlessSitting(what: () -> String) {
    refuseIf(kind == MeetingKind.CIRCULATION, "CIRCULATION") { "This is a circulation, decided in writing between meetings: ${what()}." }
    refuseIf(kind == MeetingKind.REVIEW, "REVIEW_ROOM") { "This is a review room, where invitees read and sign off: ${what()}." }
}

/** A meeting's place and labels as a secretary sends them (design E03 §1.1). */
data class MeetingPlace(
    val title: String?,
    val mode: MeetingMode,
    val location: String?,
    val joinUrl: String?,
    val joinDetails: String?,
)

/** Local start and end in [zone] (null: the organisation's); resolved to instants by [MeetingTimes.resolve]. */
data class LocalTimes(
    val startsAt: LocalDateTime,
    val endsAt: LocalDateTime,
    val zone: String?,
)

data class ResolvedTimes(
    val zone: ZoneId,
    val startsAt: Instant,
    val endsAt: Instant,
)

/** The field checks of a meeting (design E03 §1.1), pure: texts, place by mode, the join link, times in a zone. */
object MeetingFields {
    const val MAX_TITLE = 200
    const val MAX_LOCATION = 500
    const val MAX_URL = 2000
    const val MAX_DETAILS = 1000
    const val MAX_REASON = 500
    const val MAX_NOTE = 200

    /** [place] with blank texts as null; problems by field. */
    fun place(place: MeetingPlace): Pair<MeetingPlace, List<FieldProblem>> {
        val clean =
            place.copy(
                title = place.title.clean(),
                location = place.location.clean(),
                joinUrl = place.joinUrl.clean(),
                joinDetails = place.joinDetails.clean(),
            )
        val needsLocation = clean.mode != MeetingMode.ONLINE
        val needsLink = clean.mode != MeetingMode.IN_PERSON
        val problems =
            listOfNotNull(
                tooLong("title", clean.title, MAX_TITLE),
                FieldProblem("location", "REQUIRED", "Say where the meeting is held.").takeIf { needsLocation && clean.location == null },
                tooLong("location", clean.location, MAX_LOCATION),
                FieldProblem("joinUrl", "REQUIRED", "Give the link to join online.").takeIf { needsLink && clean.joinUrl == null },
                clean.joinUrl?.let(::link),
                tooLong("joinDetails", clean.joinDetails, MAX_DETAILS),
            )
        return clean to problems
    }

    /**
     * A join link: `https` only, a host, no user name or password in it, at most [MAX_URL] characters. It is a plain field:
     * the server never calls it (threat model T4).
     */
    fun link(url: String): FieldProblem? {
        val uri = runCatching { URI(url) }.getOrNull()
        return when {
            url.length > MAX_URL -> FieldProblem("joinUrl", "LENGTH", "At most $MAX_URL characters.")
            uri == null || uri.host.isNullOrBlank() -> FieldProblem("joinUrl", "FORMAT", "Not a web address.")
            !uri.scheme.equals("https", ignoreCase = true) -> FieldProblem("joinUrl", "LINK_NOT_HTTPS", "Use an https:// link.")
            uri.rawUserInfo != null -> FieldProblem("joinUrl", "LINK_CREDENTIALS", "Leave the user name and password out of the link.")
            else -> null
        }
    }

    /** A circulation is created as one (Phase 5 E05), with its form and deadline: never through a meeting's create or edit. */
    fun kind(kind: MeetingKind): FieldProblem? =
        when (kind) {
            MeetingKind.CIRCULATION -> {
                FieldProblem("kind", "CIRCULATION", "Create a circulation with its form and deadline; a meeting does not become one.")
            }

            MeetingKind.REVIEW -> {
                FieldProblem("kind", "REVIEW_ROOM", "Create a review room as one; a meeting does not become one.")
            }

            else -> {
                null
            }
        }

    /** A required reason of 1 to [MAX_REASON] characters (cancel, reschedule a scheduled meeting). */
    fun reason(text: String?): Pair<String?, FieldProblem?> {
        val clean = text.clean()
        val problem =
            when {
                clean == null -> FieldProblem("reason", "REASON_REQUIRED", "Say why.")
                clean.length > MAX_REASON -> FieldProblem("reason", "LENGTH", "At most $MAX_REASON characters.")
                else -> null
            }
        return clean to problem
    }

    /** Without a committee a meeting goes by its title: it has no number (ADR-0085). */
    fun titled(title: String?): FieldProblem? =
        FieldProblem("title", "REQUIRED", "Give the meeting a title.").takeIf { title.clean() == null }

    fun tooLong(
        field: String,
        text: String?,
        max: Int,
    ): FieldProblem? = FieldProblem(field, "LENGTH", "At most $max characters.").takeIf { (text?.length ?: 0) > max }

    fun String?.clean(): String? = this?.trim()?.ifEmpty { null }
}

/**
 * Meeting times (design E03 §1.1): local date-times in an IANA zone known to the JVM, stored as instants. A local time in
 * a daylight-saving gap does not exist and is refused (`UNKNOWN_LOCAL_TIME`); one in an overlap takes the earlier offset.
 * A meeting ends after it starts and lasts at most [MAX_LENGTH].
 */
object MeetingTimes {
    val MAX_LENGTH: Duration = Duration.ofDays(7)

    /** The IANA zone [name], or null when the JVM does not know it (offsets such as `+06:00` are not zone names). */
    fun zone(name: String): ZoneId? = name.trim().takeIf { it in ZoneId.getAvailableZoneIds() }?.let(ZoneId::of)

    /** [local] in [zone]: null in a gap; the earlier offset in an overlap. */
    fun instant(
        local: LocalDateTime,
        zone: ZoneId,
    ): Instant? = if (zone.rules.getValidOffsets(local).isEmpty()) null else ZonedDateTime.ofLocal(local, zone, null).toInstant()

    /** [times] as instants; a missing zone is [fallback] (the organisation's, which may be a fixed offset). */
    fun resolve(
        times: LocalTimes,
        fallback: ZoneId = ZoneOffset.UTC,
    ): Pair<ResolvedTimes?, List<FieldProblem>> {
        val named = times.zone
        val zone =
            (if (named == null) fallback else zone(named))
                ?: return null to listOf(FieldProblem("timeZone", "UNKNOWN_ZONE", "Not a known time zone."))
        val start = instant(times.startsAt, zone)
        val end = instant(times.endsAt, zone)
        val problems =
            listOfNotNull(
                FieldProblem("startsAt", "UNKNOWN_LOCAL_TIME", "This time does not exist on that day (the clocks change).")
                    .takeIf { start == null },
                FieldProblem("endsAt", "UNKNOWN_LOCAL_TIME", "This time does not exist on that day (the clocks change).")
                    .takeIf { end == null },
                FieldProblem("endsAt", "END_BEFORE_START", "End after the start.")
                    .takeIf { start != null && end != null && !end.isAfter(start) },
                FieldProblem("endsAt", "TOO_LONG", "A meeting lasts at most 7 days.")
                    .takeIf { start != null && end != null && Duration.between(start, end) > MAX_LENGTH },
            )
        val resolved = if (start != null && end != null && problems.isEmpty()) ResolvedTimes(zone, start, end) else null
        return resolved to problems
    }
}
