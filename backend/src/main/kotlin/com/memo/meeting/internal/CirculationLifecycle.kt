package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.ForumStatus
import com.memo.forum.VotingPolicy
import com.memo.meeting.CirculationForm
import com.memo.meeting.ItemVotes
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingMode
import com.memo.meeting.MeetingStatus
import com.memo.meeting.NoItemVotes
import com.memo.org.OrgDirectory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Service
import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.time.temporal.ChronoUnit
import java.util.UUID

/** What a secretary sends to create a circulation (Phase 5 E05 design §3): its form, title and deadline. */
data class CirculationInput(
    val form: CirculationForm?,
    val title: String?,
    /** On the clock of [zone]. */
    val deadline: LocalDateTime?,
    /** An IANA zone name; null: the organisation's. */
    val zone: String?,
    /** Null: the committee's level. */
    val classificationId: UUID?,
)

/**
 * Circulations (Phase 5 E05 T6; ADR-0060 amended; design §1.4): a meeting of kind CIRCULATION, decided in writing between
 * meetings. Created as a DRAFT by the committee's secretaries (or `forums.manage`) with its form (allowed by the pinned
 * type version's `voting` policy), title and deadline (a day to the type's longest, at most 30 days); its agenda is built as
 * a meeting's. Circulating it publishes revision 1 (quietly: the members get the declaration prompt, and T7's votes tell
 * them to vote) and numbers it in its own series ("BRC C1/2026"); it is never revised. Withdrawing it is the meeting's
 * cancel ([MeetingLifecycle.cancel]). The system ends it when its last vote closes, and the `minutes-release` job closes
 * it once its decisions are numbered, released and final. No invitation, calendar file, reply, register, live quorum or
 * minutes (the meeting-only features refuse it). Each change audited in its transaction, as `circulation.*`.
 */
@Service
class CirculationLifecycle(
    private val store: MeetingStore,
    private val guard: MeetingGuard,
    private val audience: MeetingAudience,
    private val agendas: AgendaStore,
    private val items: ItemStore,
    private val publisher: AgendaPublisher,
    private val declarations: DeclarationAccess,
    private val reminders: DeclarationReminders,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val org: OrgDirectory,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
    private val votes: ObjectProvider<ItemVotes>,
) {
    /** A draft circulation of [forumId]: 422 for a form the committee's type does not allow, or a deadline out of range. */
    fun create(
        forumId: UUID,
        input: CirculationInput,
    ): MeetingRow {
        val forum = guard.requireManagedForum(forumId)
        refuseIf(forum.status == ForumStatus.DISSOLVED, "FORUM_DISSOLVED") { "This committee is dissolved and decides nothing more." }
        val typeVersion = policies.published(forum.typeId)?.version
        refuseIf(typeVersion == null, "TYPE_NOT_PUBLISHED") { "The committee's type has no published version." }
        val version = checkNotNull(typeVersion)
        val voting = policies.version(forum.typeId, version)?.voting ?: VotingPolicy()
        val zone = input.zone?.let(MeetingTimes::zone) ?: org.zone().takeIf { input.zone == null }
        val now = now()
        val deadline = zone?.let { z -> input.deadline?.let { MeetingTimes.instant(it, z) } }
        val title = with(MeetingFields) { input.title.clean() }
        val level = input.classificationId ?: guard.forumLevel(forum, version)
        requireNoProblems(
            listOfNotNull(
                form(input.form, voting),
                FieldProblem("title", "REQUIRED", "Give the circulation a title.").takeIf { title == null },
                MeetingFields.tooLong("title", title, MeetingFields.MAX_TITLE),
                FieldProblem("timeZone", "UNKNOWN_ZONE", "Not a known time zone.").takeIf { zone == null },
                deadlineProblem(input.deadline == null, deadline, now, voting)?.takeIf { zone != null },
                guard.classification(level, forum, version),
            ),
        )
        val row =
            MeetingRow(
                id = ids.next(),
                forumId = forum.id,
                typeVersion = version,
                kind = MeetingKind.CIRCULATION,
                title = title,
                startsAt = now,
                endsAt = checkNotNull(deadline),
                zone = checkNotNull(zone),
                mode = MeetingMode.ONLINE,
                location = null,
                joinUrl = null,
                joinDetails = null,
                classificationId = level,
                number = null,
                numberYear = null,
                label = null,
                status = MeetingStatus.DRAFT,
                statusReason = null,
                createdBy = actorOrNull(),
                createdAt = now,
                version = 0,
                form = input.form,
            )
        store.insert(row)
        val created = checkNotNull(store.find(row.id))
        audit.record("meeting.created", MeetingLifecycle.OBJECT_TYPE, row.id.toString(), after = MeetingLifecycle.audited(created))
        changed(created.id, MeetingChange.CREATED)
        audience.recompute(created)
        return created
    }

    /**
     * Sends [id] out at [version]: from now to its deadline ([deadline] replaces it, on its clock), which must then be a day
     * to the type's longest away (422 `deadline`); 409 `NO_ITEMS` with nothing on its agenda; then revision 1 is published
     * and numbered, the circulation is SCHEDULED, and the members with items to review are prompted to declare their
     * interests (`MEETING_DECLARATIONS_DUE`). [MeetingChange.CIRCULATED] is published in the transaction (T7 opens the votes
     * on it).
     */
    fun circulate(
        id: UUID,
        version: Long,
        deadline: LocalDateTime?,
    ): MeetingRow {
        val before = locked(id, version)
        val forum = checkNotNull(directory.forum(before.committee.forumId)) { "forum ${before.forumId}" }
        refuseIf(forum.status == ForumStatus.DISSOLVED, "FORUM_DISSOLVED") { "This committee is dissolved." }
        val voting = policies.version(forum.typeId, before.committee.typeVersion)?.voting ?: VotingPolicy()
        val now = now()
        val until = if (deadline == null) before.endsAt else MeetingTimes.instant(deadline, before.zone)
        requireNoProblems(listOfNotNull(deadlineProblem(missing = false, until, now, voting)))
        val agenda = agendas.find(id)
        refuseIf(agenda == null || items.live(id).none { it.kind == ItemKind.ITEM || it.kind == ItemKind.SUBMISSION }, "NO_ITEMS") {
            "Put at least one item on the circulation before sending it."
        }
        // From now to the deadline: the number's year is the year it goes out.
        val moved = store.update(before.copy(startsAt = now, endsAt = checkNotNull(until)), MeetingStatus.DRAFT, version)
        check(moved) { "meeting $id changed under its lock" }
        publisher.publish(id, checkNotNull(agenda).version, note = null, notify = false, circulating = true)
        val numbered = checkNotNull(store.find(id))
        val after = numbered.copy(status = MeetingAction.CIRCULATE.next(numbered))
        val saved = save("circulation.circulated", before, after, numbered.version, MeetingChange.CIRCULATED)
        reminders.remind(saved, declarations.agenda(saved), now, manual = false)
        return saved
    }

    /**
     * The system ends [id] when its last vote closes (T7): SCHEDULED → HELD, 409 `VOTE_OPEN` while a vote is open; the
     * `minutes-release` job then numbers and releases its decisions ([MeetingChange.ENDED]). No access check; the row locked.
     */
    fun end(id: UUID): MeetingRow {
        val before = store.lock(id) ?: throw MeetingNotFoundException()
        val status = MeetingAction.END_CIRCULATION.next(before)
        refuseIf(votes.getIfAvailable { NoItemVotes }.openIn(id).isNotEmpty(), "VOTE_OPEN") {
            "A vote of this circulation is still open."
        }
        return save("circulation.ended", before, before.copy(status = status), before.version, MeetingChange.ENDED)
    }

    /**
     * The `minutes-release` job numbered, released and made final every decision of [id]: HELD → CLOSED (it has no minutes).
     * No access check; the row locked after the decisions' rows (design E06 §1.4's lock order).
     */
    fun close(id: UUID): MeetingRow {
        val before = store.lock(id) ?: throw MeetingNotFoundException()
        val status = MeetingAction.CLOSE_CIRCULATION.next(before)
        return save("circulation.closed", before, before.copy(status = status), before.version, MeetingChange.CLOSED)
    }

    /** [id] for circulating, managed by the caller, locked at [version]. */
    private fun locked(
        id: UUID,
        version: Long,
    ): MeetingRow {
        MeetingAction.CIRCULATE.next(guard.requireManaged(id))
        val before = store.lock(id) ?: throw MeetingNotFoundException()
        if (before.version != version) throw ConcurrentModificationException("meeting $id", version)
        MeetingAction.CIRCULATE.next(before)
        return before
    }

    /** A form the pinned type version's `voting` policy allows (422 `form` `REQUIRED` or `FORM_NOT_ALLOWED`). */
    private fun form(
        form: CirculationForm?,
        voting: VotingPolicy,
    ): FieldProblem? {
        val allowed =
            when (form) {
                null -> return FieldProblem("form", "REQUIRED", "Say what the members are asked for.")
                CirculationForm.CIRCULAR_RESOLUTION -> voting.circularResolutions
                CirculationForm.APPROVAL -> voting.approvals
                CirculationForm.WRITTEN_CONSENT -> voting.writtenConsent
            }
        return FieldProblem("form", "FORM_NOT_ALLOWED", "This committee does not decide this way between meetings.").takeUnless { allowed }
    }

    /**
     * A deadline at least a day after [now] and at most the type's longest (`voting.maxDeadlineDays`, at most 30 days):
     * 422 `deadline` `REQUIRED`, `UNKNOWN_LOCAL_TIME` (in a clock change) or `RANGE`.
     */
    private fun deadlineProblem(
        missing: Boolean,
        at: Instant?,
        now: Instant,
        voting: VotingPolicy,
    ): FieldProblem? {
        val latest = now.plus(Duration.ofDays(voting.maxDeadlineDays.toLong()))
        return when {
            missing -> {
                FieldProblem("deadline", "REQUIRED", "Give the deadline for the answers.")
            }

            at == null -> {
                FieldProblem("deadline", "UNKNOWN_LOCAL_TIME", "This time does not exist on that day (the clocks change).")
            }

            at.isBefore(now.plus(MIN_DEADLINE)) || at.isAfter(latest) -> {
                FieldProblem("deadline", "RANGE", "Between a day and ${voting.maxDeadlineDays} days from now.")
            }

            else -> {
                null
            }
        }
    }

    private fun save(
        action: String,
        before: MeetingRow,
        after: MeetingRow,
        version: Long,
        change: MeetingChange,
    ): MeetingRow {
        if (!store.update(after, before.status, version)) throw ConcurrentModificationException("meeting ${before.id}", version)
        val saved = checkNotNull(store.find(before.id))
        val extra = mapOf("label" to saved.label)
        audit.record(
            action,
            MeetingLifecycle.OBJECT_TYPE,
            before.id.toString(),
            before = MeetingLifecycle.audited(before),
            after = MeetingLifecycle.audited(saved) + extra,
        )
        changed(saved.id, change)
        return saved
    }

    private fun changed(
        id: UUID,
        change: MeetingChange,
    ) = events.publishEvent(MeetingChanged(TenantContext.current().value, id, change))

    private fun now(): Instant = store.now().toInstant().truncatedTo(ChronoUnit.SECONDS)

    private companion object {
        /** A circulation gives the members at least a day to answer. */
        val MIN_DEADLINE: Duration = Duration.ofDays(1)
    }
}
