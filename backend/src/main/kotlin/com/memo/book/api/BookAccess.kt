package com.memo.book.api

import com.memo.book.compile.BookPlan
import com.memo.book.compile.PlanItem
import com.memo.book.compile.PlanPlaceholder
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.meeting.BookSources
import com.memo.meeting.LineAccess
import com.memo.meeting.MeetingView
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Visibility
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * An officer of a meeting as the book endpoints see them (design E01 §4.1): their [view] of the meeting, and [own], what
 * they see of its latest revision with the papers and their grants (null before the first revision).
 */
class BookOfficer(
    val view: MeetingView,
    val own: Visibility?,
) {
    val userId: UUID get() = view.userId

    /** A secretary in office or `forums.manage`: may ask for a compile again (the chair may not). */
    val manages: Boolean get() = view.manages

    /** Recused from an item of the latest revision: counts only (no `readerIds`), no preview "as". */
    val recused: Boolean get() = own?.recused.orEmpty().isNotEmpty()

    /** Whether a book of [plan] is within what they see: every line and paper it carries, at least as far (§4.1). */
    fun mayOpen(plan: BookPlan): Boolean = own?.let { BookAccess.within(plan, it) } ?: false
}

/**
 * Someone who sees a meeting, as the members' book endpoints see them (E03 design §3): their [view] and, for one of its
 * officers, their officers' rights ([officer], read only when asked).
 */
class BookReader(
    val view: MeetingView,
    officerOf: () -> BookOfficer?,
) {
    val userId: UUID get() = view.userId

    /** The officer they are, or null for anyone else (members, guests, attendees, `forum.read`). */
    val officer: BookOfficer? by lazy(officerOf)
}

/**
 * Who may use the officers' book endpoints (design E01 §4.1, threat model I3, E1): the meeting's officers (a secretary or
 * the chair in office, the vice-chair without a chair, `forums.manage`), 404 for everyone else; "Compile again" for
 * secretaries and `forums.manage` (403 for the chair); the preview "as" for an officer recused from no item (403
 * `RECUSED`). A book is opened only when it is within the officer's own view. The members' endpoints (E03) let anyone who
 * sees the meeting through ([reader]); their own copies are decided by [MyBookReads]. Inside a tenant transaction.
 */
@Component
class BookAccess(
    private val viewers: MeetingViewers,
    private val sources: BookSources,
) {
    /** The actor as an officer of [meetingId]: the meeting module's 404 when they do not see it, ours when no officer. */
    fun officer(meetingId: UUID): BookOfficer {
        val view = viewers.of(meetingId)
        if (!view.officer) throw BookNotFoundException("book")
        return BookOfficer(view, sources.actorView(meetingId))
    }

    /**
     * The actor on [meetingId] for the members' endpoints (E03 design §3): anyone who sees the meeting (the meeting
     * module's 404 otherwise), with their officers' rights when they are one of its officers.
     */
    fun reader(meetingId: UUID): BookReader {
        val view = viewers.of(meetingId)
        return BookReader(view) { if (view.officer) BookOfficer(view, sources.actorView(meetingId)) else null }
    }

    /**
     * The signed-in actor's id, when they see [meetingId] (the meeting module's 404 otherwise): `mine`, which needs neither
     * their agenda view nor their officers' rights (E03 design §5).
     */
    fun member(meetingId: UUID): UUID {
        sources.requireVisible(meetingId)
        return (ActorContext.current().actor as? Actor.User)?.userId ?: throw BookNotFoundException("book")
    }

    /** "Compile again": a secretary or `forums.manage` (403 for the chair). */
    fun requireManager(officer: BookOfficer) {
        if (!officer.manages) throw ForbiddenException(Permission.FORUMS_MANAGE)
    }

    /** The preview "as": an officer recused from no item of the latest revision (403 `RECUSED`). */
    fun requireUnrecused(officer: BookOfficer) {
        if (officer.recused) {
            throw ForbiddenException(null, RECUSED, "You declared an interest in an item of this meeting: you cannot see others' books.")
        }
    }

    companion object {
        const val RECUSED = "RECUSED"

        /**
         * The serving rule for copies (E02 invariant 6, amending ADR-0075 invariant 3): a copy of a book of [plan] is served
         * only while that book is within its owner's view now ([ownerView]; so an older copy holding an item they declared
         * on since is never served again), and within the caller's own view ([callerView]); someone else's copy ([own]
         * false) only to a caller recused from no item ([callerRecused]).
         */
        fun servesCopy(
            plan: BookPlan,
            ownerView: Visibility?,
            callerView: Visibility?,
            callerRecused: Boolean,
            own: Boolean,
        ): Boolean =
            (own || !callerRecused) &&
                ownerView != null &&
                within(plan, ownerView) &&
                callerView != null &&
                within(plan, callerView)

        /**
         * Whether a book of [plan] is within [own] (the ⊆-own-view rule, design E01 §4.1): every item it carries in full is
         * one [own] sees in full and is not recused from, with only papers [own] may read; every placeholder is a line
         * [own] sees, with its title only when [own] reads the title too.
         */
        fun within(
            plan: BookPlan,
            own: Visibility,
        ): Boolean =
            plan.sections.all { section ->
                section.lines.all { line ->
                    val access = own.lines[line.itemId]
                    when (line) {
                        is PlanItem -> {
                            access == LineAccess.FULL && line.itemId !in own.recused && line.papers.all { it.paperId in own.papers }
                        }

                        is PlanPlaceholder -> {
                            access != null && (line.title == null || access != LineAccess.HIDDEN)
                        }
                    }
                }
            }
    }
}
