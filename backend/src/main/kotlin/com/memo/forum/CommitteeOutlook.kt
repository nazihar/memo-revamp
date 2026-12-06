package com.memo.forum

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** A committee's next meeting as a committee type draft's impact names it (redesign E11 T3, decision 7). */
data class CommitteeNextMeeting(
    val forumId: UUID,
    val meetingId: UUID,
    val startsAt: Instant,
    val zone: ZoneId,
    /** The type version the meeting pinned when it was created: its rules, whatever is published later. */
    val typeVersion: Int,
) {
    /** The meeting's date: the day it starts, in its zone (the paper deadline is counted back from it). */
    val date: LocalDate get() = startsAt.atZone(zone).toLocalDate()
}

/**
 * The next meeting of each of a set of committees (redesign E11 T3), for a type draft's impact: implemented by the meeting
 * module, which owns meetings and depends on this one. Inside a tenant transaction; no access decision is made here.
 */
interface CommitteeNextMeetings {
    /** The first meeting still to come of each of [forumIds], drafted or scheduled; a committee with none is absent. */
    fun next(forumIds: Collection<UUID>): Map<UUID, CommitteeNextMeeting>
}

/**
 * How many open actions each of a set of committees has (redesign E11 T3): OPEN, IN_PROGRESS and DONE_PENDING, the ones a
 * change of the actions policy reaches at once. Implemented by the actions module; counts only, no titles. Inside a tenant
 * transaction.
 */
interface CommitteeOpenActions {
    /** The open actions of each of [forumIds] that has any. */
    fun count(forumIds: Collection<UUID>): Map<UUID, Int>
}
