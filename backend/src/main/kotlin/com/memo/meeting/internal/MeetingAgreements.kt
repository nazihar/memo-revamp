package com.memo.meeting.internal

import com.memo.audit.AuditLog
import com.memo.common.concurrency.ConcurrentModificationException
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.web.FieldProblem
import com.memo.common.web.PreconditionRequiredException
import com.memo.common.web.refuseIf
import com.memo.identity.UserSummaries
import com.memo.meeting.LineAccess
import com.memo.meeting.MeetingChange
import com.memo.meeting.MeetingChanged
import com.memo.meeting.MeetingStatus
import com.memo.meeting.PaperAccess
import com.memo.notification.NotificationKind
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.time.Instant
import java.util.UUID

/** An earlier wording of what was agreed, kept once it was shared. */
data class EarlierWordingResponse(
    val text: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val author: PersonResponse,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val writtenAt: Instant,
)

/** What was agreed on one item of a meeting without a committee (ADR-0085). */
data class AgreedItemResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val itemId: UUID,
    /** Null: nothing was agreed on it. */
    val text: String?,
    /** Shown on the item's memo to everyone who reads the memo, once shared. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val showOnMemo: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val author: PersonResponse,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val writtenAt: Instant,
    /** The wordings it corrects, the first first; empty when it was never corrected. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val earlier: List<EarlierWordingResponse>,
    /** Send as If-Match with the next change of this item's text. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
)

/** What was agreed at a meeting without a committee, as the viewer may read it. */
data class AgreedResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val meetingId: UUID,
    /** When the organiser shared it; null: only they read it, and [items] is empty for everyone else. */
    val sharedAt: Instant?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val canWrite: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<AgreedItemResponse>,
)

/** Reading what was agreed: the organiser always, the people invited once it is shared, each only on items they see in full. */
@Component
class AgreedReads(
    private val guard: MeetingGuard,
    private val store: AgreedStore,
    private val seen: SeenItems,
    private val users: UserSummaries,
) {
    fun of(meetingId: UUID): AgreedResponse {
        val (meeting, relation) = guard.requireVisible(meetingId)
        refuseIf(!meeting.open, "HAS_COMMITTEE") { "This is a committee's meeting: its decisions are in its minutes." }
        val rows = if (relation.runs || meeting.agreedSharedAt != null) store.ofMeeting(meeting.id) else emptyMap()
        val visible = if (rows.isEmpty()) emptySet() else seen.items(meeting)
        val shown = rows.filterKeys { it in visible }.values
        val names = users.names(shown.flatten().map { it.authorId }.toSet())

        fun person(id: UUID) = PersonResponse(id, names[id].orEmpty())
        return AgreedResponse(
            meetingId = meeting.id,
            sharedAt = meeting.agreedSharedAt,
            canWrite = relation.runs && meeting.status in WRITTEN,
            items =
                shown.map { wordings ->
                    val now = wordings.last()
                    AgreedItemResponse(
                        itemId = now.itemId,
                        text = now.text,
                        showOnMemo = now.showOnMemo,
                        author = person(now.authorId),
                        writtenAt = now.writtenAt,
                        earlier = wordings.dropLast(1).map { EarlierWordingResponse(it.text, person(it.authorId), it.writtenAt) },
                        version = tag(wordings),
                    )
                },
        )
    }

    companion object {
        /** Written while the meeting is in progress and once it was held. */
        val WRITTEN = setOf(MeetingStatus.IN_PROGRESS, MeetingStatus.HELD)

        /** One number for an item's text that only grows, whether a change replaced the wording or added a correction. */
        fun tag(wordings: List<AgreedRow>): Long = wordings.sumOf { it.version + 1 }
    }
}

/** The items of a meeting without a committee its viewer sees in full: published ones, and those added since. */
@Component
class SeenItems(
    private val viewers: PaperViewers,
    private val papers: PaperAccess,
    private val revisions: RevisionStore,
) {
    fun items(meeting: MeetingRow): Set<UUID> {
        val viewer = viewers.actor(meeting)?.takeIf { it.officer || it.inAudience } ?: return emptySet()
        val published =
            revisions
                .heads(meeting.id)
                .lastOrNull()
                ?.let { papers.revision(viewer, it.id, withPapers = false).lines }
                .orEmpty()
        // An item added at the meeting is in no revision: the same rule on the agenda as it stands.
        val added = papers.draft(viewer, meeting.id).lines.filterKeys { it !in published }
        return (published + added).filterValues { it == LineAccess.FULL }.keys
    }
}

/**
 * What was agreed at a meeting without a committee (ADR-0085): plain words per item, by its organiser, during the meeting or
 * after it. It is no decision, has no number and starts nothing. Only the organiser reads it until they share it with
 * everyone invited; from then on a change is a new wording beside the one it corrects. The audit keeps the texts' SHA-256.
 * Inside a tenant transaction.
 */
@Service
class MeetingAgreements(
    private val guard: MeetingGuard,
    private val meetings: MeetingStore,
    private val open: OpenMeetingStore,
    private val items: ItemStore,
    private val store: AgreedStore,
    private val people: AudienceStore,
    private val cleared: AgendaPeople,
    private val notifier: MeetingNotifier,
    private val ids: IdGenerator,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    /** Writes [text] on [itemId]; [version] (If-Match) is required once the item has a text. */
    fun write(
        meetingId: UUID,
        itemId: UUID,
        version: Long?,
        text: String?,
        showOnMemo: Boolean,
    ) {
        val meeting = locked(meetingId)
        val item = items.find(itemId)?.takeIf { it.meetingId == meeting.id } ?: throw MeetingNotFoundException("item")
        refuseIf(meeting.status !in AgreedReads.WRITTEN, "WRONG_STATE") { "Write what was agreed once the meeting has started." }
        refuseIf(item.kind == ItemKind.BREAK, "WRONG_KIND") { "Nothing is agreed on a break." }
        val wordings = store.ofMeeting(meeting.id)[item.id].orEmpty()
        requireCurrent(itemId, wordings, version)
        val (clean, problem) = AgendaRules.optional("text", text, AgendaRules.MAX_DESCRIPTION)
        requireNoProblems(
            listOfNotNull(
                problem,
                FieldProblem("showOnMemo", "NO_MEMO", "This item has no memo.").takeIf { showOnMemo && item.memoId == null },
            ),
        )
        val before = wordings.lastOrNull()
        if (before?.text == clean && (before?.showOnMemo ?: false) == showOnMemo) return
        val row = save(meeting, item.id, before, clean, showOnMemo, version)
        audit.record(
            if (before != null && row.id != before.id) "meeting.agreed.corrected" else "meeting.agreed.written",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            before = before?.let(::audited),
            after = audited(row),
        )
        if (meeting.agreedSharedAt != null) changed(meeting.id)
    }

    /** Shares what was agreed with everyone invited, once; they are told, without the text. */
    fun share(
        meetingId: UUID,
        version: Long,
    ): MeetingRow {
        val meeting = locked(meetingId)
        refuseIf(meeting.status != MeetingStatus.HELD, "WRONG_STATE") { "Share what was agreed once the meeting has ended." }
        refuseIf(meeting.agreedSharedAt != null, "ALREADY_SHARED") { "What was agreed is already shared." }
        val written = store.ofMeeting(meeting.id).count { it.value.last().text != null }
        refuseIf(written == 0, "NOTHING_AGREED") { "Write what was agreed on at least one item first." }
        if (meeting.version != version) throw ConcurrentModificationException("meeting ${meeting.id}", version)
        check(open.shareAgreed(meeting.id)) { "meeting ${meeting.id} is locked" }
        val invited = people.guests(meeting.id).map { it.userId }
        val told = invited - cleared.uncleared(invited, meeting.classificationId)
        audit.record(
            "meeting.agreed.shared",
            MeetingLifecycle.OBJECT_TYPE,
            meeting.id.toString(),
            after = mapOf("items" to written, "people" to told.size),
        )
        told.forEach { notifier.person(it, NotificationKind.MEETING_AGREED_SHARED, meeting, null, emptyMap()) }
        changed(meeting.id)
        return checkNotNull(meetings.find(meeting.id))
    }

    /** The meeting the actor organises, its row locked: writing, sharing and handing over wait for one another. */
    private fun locked(meetingId: UUID): MeetingRow {
        guard.requireOrganised(meetingId)
        meetings.lock(meetingId)
        return guard.requireOrganised(meetingId)
    }

    /** The If-Match of a change: none is needed for the first wording. */
    private fun requireCurrent(
        itemId: UUID,
        wordings: List<AgreedRow>,
        version: Long?,
    ) {
        if (wordings.isEmpty()) return
        if (version == null) throw PreconditionRequiredException()
        if (version != AgreedReads.tag(wordings)) throw stale(itemId, version)
    }

    @Suppress("LongParameterList")
    private fun save(
        meeting: MeetingRow,
        itemId: UUID,
        before: AgreedRow?,
        text: String?,
        showOnMemo: Boolean,
        version: Long?,
    ): AgreedRow {
        val author = checkNotNull(actorOrNull())
        // Shared: the wording stays and a new one corrects it; only "show on the memo" changes in place.
        val correcting = before != null && meeting.agreedSharedAt != null && before.text != text
        val row =
            when {
                before == null || correcting -> {
                    AgreedRow(ids.next(), meeting.id, itemId, before?.id, text, showOnMemo, author, store.now(), 0)
                }

                before.text == text -> {
                    before.copy(showOnMemo = showOnMemo)
                }

                else -> {
                    before.copy(text = text, showOnMemo = showOnMemo, authorId = author, writtenAt = store.now())
                }
            }
        val saved = if (before == null || correcting) store.insert(row) else store.update(row)
        if (!saved) throw stale(itemId, version)
        return row
    }

    private fun stale(
        itemId: UUID,
        version: Long?,
    ) = ConcurrentModificationException("agreed $itemId", version ?: -1)

    private fun changed(meetingId: UUID) =
        events.publishEvent(MeetingChanged(TenantContext.current().value, meetingId, MeetingChange.AGREED))

    private fun audited(row: AgreedRow): Map<String, Any?> =
        mapOf(
            "itemId" to row.itemId.toString(),
            "entryId" to row.id.toString(),
            "textSha256" to row.text?.let(DeclarationRules::sha256),
            "showOnMemo" to row.showOnMemo,
        )
}
