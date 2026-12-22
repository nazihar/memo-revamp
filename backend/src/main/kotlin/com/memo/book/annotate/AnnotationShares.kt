package com.memo.book.annotate

import com.memo.audit.AuditLog
import com.memo.book.AnnotationShared
import com.memo.book.compile.BookEntryKind
import com.memo.common.context.ActorNames
import com.memo.common.tenant.TenantContext
import com.memo.meeting.BookSources
import com.memo.meeting.LineAccess
import com.memo.meeting.Visibility
import org.springframework.context.ApplicationEventPublisher
import org.springframework.stereotype.Component
import java.util.UUID

/** How a batch changed one annotation's audience: [before] and [after] (private once deleted). */
internal data class ShareChange(
    val id: UUID,
    val anchor: Anchor,
    val before: AnnotationAudience,
    val after: AnnotationAudience,
)

/** Whether [anchor] is within this view now (invariant 2): a PAPER anchor whose item is seen in full, not recused, paper readable. */
internal fun Visibility.holds(anchor: Anchor): Boolean {
    val item = anchor.itemId ?: return false
    return anchor.kind == AnchorKind.PAPER && lines[item] == LineAccess.FULL && item !in recused && anchor.paperId in papers
}

/**
 * Sharing annotations (E04 design §1.2 invariants 3, 4 and 7, §3.2; lead's decisions): who may be named, what a batch's
 * changes of audience leave behind, the notes shared with a reader, and whom they may share with. Inside a tenant
 * - **Named members** are readers of the meeting, never the author ([readers], when sharing); whether they see the anchor's
 *   item is checked when it is read and before they are told, not when they are named (PR #409 security review M1).
 * - **Named members** are readers of the meeting who see the anchor's item now, never the author ([readers], when sharing).
 * - **The secretary** is the secretaries in office whenever it is read ([BookSources.secretaries]).
 * - **A recipient sees a note** only in their current copy, where it is placed, within their own view, while its author still
 *   reads the meeting and is not recused from the item (recusal both ways, at every read).
 * - **Each change of audience** is audited (`book.annotation.shared`: the ids added and removed and the secretary flag); the
 *   people newly given a note they may see are told once a batch ([AnnotationShared], the notice names the author, the
 *   committee and the date only). Never the note's text, quote, page or geometry (invariant 6).
 */
@Component
class AnnotationShares(
    private val sources: BookSources,
    private val store: AnnotationShareStore,
    private val names: ActorNames,
    private val audit: AuditLog,
    private val events: ApplicationEventPublisher,
) {
    /** What each of [users] who reads [meetingId] sees now; non-readers left out (a named member's check). */
    fun readers(
        meetingId: UUID,
        users: Collection<UUID>,
    ): Map<UUID, Visibility> = if (users.isEmpty()) emptyMap() else sources.readerViews(meetingId, users)

    /** Audits [changes] made by [author], and tells the people newly given a note they may see, once each. */
    internal fun record(
        author: AnnotationAuthor,
        changes: List<ShareChange>,
    ) {
        if (changes.isEmpty()) return
        changes.forEach { change ->
            audit.record(
                AUDIT_ACTION,
                AUDIT_TYPE,
                change.id.toString(),
                after =
                    mapOf(
                        "meetingId" to author.meetingId.toString(),
                        "added" to (change.after.members - change.before.members.toSet()).map { it.toString() },
                        "removed" to (change.before.members - change.after.members.toSet()).map { it.toString() },
                        "secretary" to change.after.secretary,
                        "secretaryBefore" to change.before.secretary,
                    ),
            )
        }
        val tenantId = TenantContext.current().value
        told(author, changes).forEach { events.publishEvent(AnnotationShared(tenantId, author.meetingId, author.userId, it)) }
    }

    /**
     * The notes shared with the reader [author] placed in their [copy] (parts [entries]): none on an earlier copy. Invariant 3
     * at this read: named, or with the secretary while they are one in office; placed in this copy and within their view;
     * its author a reader not recused from the item.
     */
    internal fun shared(
        author: AnnotationAuthor,
        copy: AuthorCopy,
        entries: List<EntryRow>,
    ): List<AnnotationSharedResponse> {
        if (!copy.current) return emptyList()
        val bookId = copy.copy.bookId
        val versions = entries.filter { it.kind == BookEntryKind.PAPER }.mapNotNull { it.fileVersionId }.toSet()
        val placed =
            store
                .sharedWith(author.meetingId, author.userId, versions)
                .filter { author.sees(it.row.anchor) }
                .mapNotNull { shared -> AnnotationPlacement.page(shared.row.anchor, bookId, entries)?.let { shared to it } }
        val secretary = placed.any { !it.first.named } && author.userId in sources.secretaries(author.meetingId)
        val addressed = placed.filter { it.first.named || secretary }
        val authors = readers(author.meetingId, addressed.map { it.first.row.userId }.toSet())
        val visible = addressed.filter { (shared, _) -> authors[shared.row.userId]?.holds(shared.row.anchor) == true }
        val named = names.names(visible.map { it.first.row.userId }.toSet())
        return visible
            .sortedWith(
                compareBy({ it.second }, {
                    it.first.row.id
                        .toString()
                }),
            ).map { (shared, page) -> AnnotationViews.shared(shared.row, page, named[shared.row.userId].orEmpty()) }
    }

    /**
     * Whom [author] may share with, by name, and whether the meeting has a secretary in office but them. An officer is
     * offered the meeting's other readers; anyone else only the committee's (its members and officers, no guest and no
     * item attendee: PR #409 security review M3, the meeting page shows them no more of the audience).
     */
    internal fun recipients(author: AnnotationAuthor): AnnotationRecipientsResponse {
        val officer = author.userId in sources.officers(author.meetingId)
        val everyone = if (officer) sources.readers(author.meetingId) else sources.committeeReaders(author.meetingId)
        val readers = everyone - author.userId
        val named = names.names(readers)
        return AnnotationRecipientsResponse(
            members =
                readers
                    .map { AnnotationRecipientResponse(it, named[it].orEmpty()) }
                    .sortedWith(compareBy({ it.name.lowercase() }, { it.userId.toString() })),
            secretary = (sources.secretaries(author.meetingId) - author.userId).isNotEmpty(),
        )
    }

    /**
     * The people [changes] newly give a note to (named now and not before; the secretaries in office when the secretary was
     * added), but the author, and only those who read the meeting and see one of those notes' items now.
     */
    private fun told(
        author: AnnotationAuthor,
        changes: List<ShareChange>,
    ): Set<UUID> {
        val secretaries by lazy { sources.secretaries(author.meetingId) }
        val given =
            changes.map { change ->
                val before = change.before.members.toSet() + if (change.before.secretary) secretaries else emptySet()
                val after = change.after.members.toSet() + if (change.after.secretary) secretaries else emptySet()
                change.anchor to (after - before - author.userId)
            }
        val views = readers(author.meetingId, given.flatMap { it.second }.toSet())
        return given
            .flatMap { (anchor, people) -> people.filter { views[it]?.holds(anchor) == true } }
            .toSet()
    }

    companion object {
        const val AUDIT_ACTION = "book.annotation.shared"
        const val AUDIT_TYPE = "book_annotation"
    }
}
