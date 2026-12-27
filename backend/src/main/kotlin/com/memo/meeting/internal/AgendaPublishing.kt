package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.files.FileRenditions
import com.memo.files.Files
import com.memo.files.RenditionKind
import com.memo.files.RenditionState
import com.memo.forum.ForumCodes
import com.memo.jooq.tables.references.MEETING_COUNTER
import com.memo.meeting.AgendaPublished
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * The per-forum, per-year meeting number counter (design E03 §1.10), inside a tenant transaction; circulations count in a
 * series of their own (Phase 5 E05, L5).
 */
@Repository
class MeetingCounterStore(
    private val tenantDsl: TenantDsl,
) {
    /**
     * The next number of [forumId] in [year] and [series]: the counter row is created if needed, locked (`SELECT … FOR
     * UPDATE`) and moved on in the business transaction, so a rolled-back publication leaves no gap (AGENTS.md §4).
     */
    fun next(
        forumId: UUID,
        year: Int,
        series: CounterSeries = CounterSeries.MEETING,
    ): Int {
        val dsl = tenantDsl.current()
        dsl
            .insertInto(MEETING_COUNTER)
            .set(MEETING_COUNTER.TENANT_ID, tenantDsl.tenant().value)
            .set(MEETING_COUNTER.FORUM_ID, forumId)
            .set(MEETING_COUNTER.YEAR, year)
            .set(MEETING_COUNTER.SERIES, series.name)
            .set(MEETING_COUNTER.LAST, 0)
            .onConflictDoNothing()
            .execute()
        val last =
            dsl
                .select(MEETING_COUNTER.LAST)
                .from(MEETING_COUNTER)
                .where(MEETING_COUNTER.FORUM_ID.eq(forumId), MEETING_COUNTER.YEAR.eq(year), MEETING_COUNTER.SERIES.eq(series.name))
                .forUpdate()
                .fetchOne(MEETING_COUNTER.LAST) ?: 0
        val next = last + 1
        dsl
            .update(MEETING_COUNTER)
            .set(MEETING_COUNTER.LAST, next)
            .where(MEETING_COUNTER.FORUM_ID.eq(forumId), MEETING_COUNTER.YEAR.eq(year), MEETING_COUNTER.SERIES.eq(series.name))
            .execute()
        return next
    }

    /** The last number given in the series, without taking one; 0 before the first. */
    fun last(
        forumId: UUID,
        year: Int,
    ): Int =
        tenantDsl
            .current()
            .select(MEETING_COUNTER.LAST)
            .from(MEETING_COUNTER)
            .where(
                MEETING_COUNTER.FORUM_ID.eq(forumId),
                MEETING_COUNTER.YEAR.eq(year),
                MEETING_COUNTER.SERIES.eq(CounterSeries.MEETING.name),
            ).fetchOne(MEETING_COUNTER.LAST) ?: 0
}

/**
 * A committee's number series: its meetings ("BRC 3/2026"), its circulations ("BRC C1/2026", Phase 5 E05) and its review
 * rooms ("MCC R1/2026", Phase 5 E09); [prefix] comes before the number in the label.
 */
enum class CounterSeries(
    val prefix: String,
) {
    MEETING(""),
    CIRCULATION("C"),
    REVIEW("R"),
}

/**
 * Meeting numbers (ADR-0060, design E03 §1.1): taken when the agenda is first published, the next of the forum in the
 * calendar year of the meeting's date in its zone, labelled "`{code}` `{n}`/`{yyyy}`" ("BRC 3/2026"); a circulation's from
 * its own series, labelled "`{code}` C`{n}`/`{yyyy}`" ("BRC C1/2026", Phase 5 E05). The forum's code locks then. Audited
 * as `meeting.numbered`.
 */
@Component
class MeetingNumbering(
    private val meetings: MeetingStore,
    private val counters: MeetingCounterStore,
    private val codes: ForumCodes,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    /** [meeting] with its number: taken now if it has none. Without a committee it goes by its title (ADR-0085). */
    fun number(meeting: MeetingRow): MeetingRow {
        if (meeting.number != null || meeting.open) return meeting
        val code = codes.lock(meeting.committee.forumId)
        val year = meeting.date.year
        val series =
            when (meeting.kind) {
                MeetingKind.CIRCULATION -> CounterSeries.CIRCULATION
                MeetingKind.REVIEW -> CounterSeries.REVIEW
                else -> CounterSeries.MEETING
            }
        val number = counters.next(meeting.committee.forumId, year, series)
        val label = "$code ${series.prefix}$number/$year"
        check(meetings.number(meeting.id, number, year, label)) { "meeting ${meeting.id} was numbered meanwhile" }
        audit.record(
            "meeting.numbered",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            after = mapOf("number" to number, "year" to year, "label" to label),
        )
        events.publishEvent(MeetingChanged(TenantContext.current().value, meeting.id, MeetingChange.NUMBERED))
        return checkNotNull(meetings.find(meeting.id))
    }
}

/** What a publication would carry now (design E03 §1.3): the flagged copy, and what refuses it. */
data class Publication(
    val revision: Int,
    val previous: RevisionHead?,
    /** The copy, flagged against the revision before, removed rows included. */
    val snapshot: Snapshot,
    val nothingNew: Boolean,
    val unreadable: List<UUID>,
    val chairAgreementMissing: Boolean,
    /** Items and papers waiting for the chair: left out. */
    val awaiting: List<Pair<ItemRow, PaperRow?>>,
    /** The agenda's version it was computed at. */
    val version: Long,
    /** In a preview, the items the officer previewing is recused from (design E04 §1.7): withheld from what they read. */
    val recused: Set<UUID> = emptySet(),
    /** In a preview, the items whose memo the organiser previewing may not read (ADR-0086): withheld with their titles. */
    val closed: Set<UUID> = emptySet(),
)

/**
 * Publishing the agenda (ADR-0060, design E03 §1.3): revision n is an immutable copy of the draft with computed numbers
 * and times, papers pinned to their current file version, and change flags against revision n−1; items waiting for the
 * chair are left out. Revision 1 needs the chair's agreement when the type says so and numbers the meeting; later ones
 * need a note. The audience is told after the commit ([AgendaPublished]), unless the secretary turns it off.
 *
 * Lock order (design E03 §1.8): the meeting's row, then the agenda's (a cancellation takes them in the same order).
 */
@Service
class AgendaPublisher(
    private val guard: AgendaGuard,
    private val meetingGuard: MeetingGuard,
    private val meetings: MeetingStore,
    private val agendas: AgendaStore,
    private val revisions: RevisionStore,
    private val lateness: AgendaLateness,
    private val files: Files,
    private val renditions: FileRenditions,
    private val numbering: MeetingNumbering,
    private val writes: AgendaWrites,
    private val ids: IdGenerator,
    private val events: ApplicationEventPublisher,
    private val carryOver: DeclarationCarryOver,
    private val memos: AgendaMemos,
) {
    /**
     * Publishes the next revision of [meetingId]'s agenda at [version]; its number. A circulation's agenda is published once,
     * by its circulation ([circulating], while it is still a draft): 409 `CIRCULATION` before, `CIRCULATED` after (Phase 5
     * E05).
     */
    fun publish(
        meetingId: UUID,
        version: Long,
        note: String?,
        notify: Boolean,
        circulating: Boolean = false,
    ): Int {
        val managed = meetingGuard.requireManaged(meetingId)
        if (!circulating) refuseOutOfTurn(managed)
        meetings.lock(meetingId)
        val edit = guard.edit(meetingId, version, tabled = true)
        val meeting = edit.meeting
        val n = edit.agenda.currentRevision + 1
        val (text, problem) = AgendaRules.optional("note", note, MAX_NOTE)
        requireNoProblems(
            listOfNotNull(problem, FieldProblem("note", "NOTE_REQUIRED", "Say in one line what changed.").takeIf { n > 1 && text == null }),
        )
        val publication = prepare(meeting, edit.rows)
        val refusal =
            RevisionRules.refusal(
                // A circulation is published as it goes out, from its draft.
                if (circulating) MeetingStatus.SCHEDULED else meeting.status,
                publication.chairAgreementMissing,
                publication.unreadable.isNotEmpty(),
                publication.nothingNew,
            )
        if (refusal == PAPER_NOT_READABLE) throw PaperNotReadableException(publication.unreadable)
        refuseIf(refusal != null, refusal.orEmpty()) { REFUSALS[refusal].orEmpty() }
        val numbered = numbering.number(meeting)
        val head =
            RevisionHead(
                id = ids.next(),
                meetingId = meeting.id,
                number = n,
                publishedAt = agendas.now().toInstant(),
                publishedBy = actorOrNull(),
                note = text,
                notified = notify,
                chairAgreement = edit.agenda.chairAgreement.takeIf { n == 1 },
            )
        revisions.insert(head, publication.snapshot)
        agendas.published(meeting.id, n)
        carryOver.published(numbered, edit.rows.items)
        val body = publication.snapshot.body()
        writes.record(
            "meeting.agenda.published",
            meeting.id,
            after =
                mapOf(
                    "revision" to n,
                    "note" to text,
                    "notified" to notify,
                    "label" to numbered.label,
                    "items" to body.items.size,
                    "papers" to body.papers.size,
                    "changes" to publication.snapshot.items.count { it.changes.isNotEmpty() },
                    "awaitingChair" to publication.awaiting.map { (item, paper) -> (paper?.id ?: item.id).toString() },
                ),
        )
        events.publishEvent(AgendaPublished(TenantContext.current().value, meeting.id, n))
        return n
    }

    /** What publishing now would carry and change, for the publish dialog (officers only). */
    fun preview(meetingId: UUID): Pair<MeetingRow, Publication?> {
        val meeting = guard.requireReader(meetingId)
        val rows = guard.rows(meeting.id) ?: return meeting to null
        val closed = guard.closed(rows)
        val publication = prepare(meeting, rows)
        val snapshot = publication.snapshot
        val items = snapshot.items.map { if (it.itemId in closed) it.copy(titleHidden = true) else it }
        return meeting to publication.copy(snapshot = snapshot.copy(items = items), recused = guard.recused(rows), closed = closed)
    }

    /**
     * A circulation's agenda goes out once, by its circulation: 409 `CIRCULATION` before, `CIRCULATED` after (Phase 5 E05).
     * A review room's revision 1 is published by opening it (E09); later ones as a meeting's, while it is open.
     */
    private fun refuseOutOfTurn(managed: MeetingRow) {
        if (managed.kind == MeetingKind.CIRCULATION) {
            refuseIf(managed.status == MeetingStatus.SCHEDULED, "CIRCULATED") { "This circulation has gone out: it is not revised." }
            refuseIf(managed.status == MeetingStatus.DRAFT, "CIRCULATION") { "A circulation's agenda goes out when it is circulated." }
        }
        refuseIf(managed.kind == MeetingKind.REVIEW && managed.status == MeetingStatus.DRAFT, "REVIEW_ROOM") {
            "A review room's papers are published when it opens."
        }
    }

    private fun prepare(
        meeting: MeetingRow,
        rows: AgendaRows,
    ): Publication {
        val previous = revisions.heads(meeting.id).lastOrNull()
        val before = previous?.let { revisions.snapshot(it.id).body() }
        val versions = files.currentVersions(rows.papers.map { it.fileId }.toSet()) + memos.pinned(rows)
        val input =
            SnapshotInput(
                rows = rows,
                startsAt = meeting.startsAt,
                endsAt = meeting.endsAt,
                versions = versions,
                afterDeadline = meeting.status != MeetingStatus.IN_PROGRESS && lateness.passed(meeting, lateness.deadline(meeting)),
            )
        val next = RevisionRules.snapshot(input, before)
        val states = renditions.states(next.papers.map { it.fileVersionId })
        val unreadable =
            next.papers
                .filter { states[it.fileVersionId]?.get(RenditionKind.PDF) in UNREADABLE }
                .map { it.paperId }
        val itemsById = rows.items.associateBy { it.id }
        val awaiting =
            rows.items.filter { it.late == Lateness.AWAITING_CHAIR }.map { it to null } +
                rows.papers.filter { it.late == Lateness.AWAITING_CHAIR }.mapNotNull { p -> itemsById[p.itemId]?.let { it to p } }
        return Publication(
            revision = (previous?.number ?: 0) + 1,
            previous = previous,
            snapshot = RevisionRules.flagged(next, before),
            nothingNew = before != null && next.sameAs(before),
            unreadable = unreadable,
            // A review room is not the agenda of a sitting: it opens without the chair's agreement (Phase 5 E09).
            chairAgreementMissing =
                previous == null && rows.agenda.chairAgreement == null && meeting.kind != MeetingKind.REVIEW &&
                    lateness.asksChair(meeting),
            awaiting = awaiting,
            version = rows.agenda.version,
        )
    }

    companion object {
        const val MAX_NOTE = 500
        private val UNREADABLE = setOf(RenditionState.FAILED, RenditionState.NOT_POSSIBLE)
        private const val PAPER_NOT_READABLE = "PAPER_NOT_READABLE"

        /** The English fallback of each refusal (design E03 §1.3). */
        private val REFUSALS =
            mapOf(
                "FROZEN" to "The meeting is held or cancelled: its agenda no longer changes.",
                "MEETING_NOT_SCHEDULED" to "Schedule the meeting before publishing its agenda.",
                "CHAIR_AGREEMENT_REQUIRED" to
                    "The chair agrees the agenda before its first publication: ask them, or record their agreement.",
                "NOTHING_TO_PUBLISH" to "Nothing has changed since the last revision.",
            )
    }
}
