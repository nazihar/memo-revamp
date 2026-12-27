package com.memo.meeting

import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRef
import com.memo.forum.ForumRole
import com.memo.meeting.internal.AudienceSource
import com.memo.meeting.internal.AudienceStore
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.PaperViewers
import com.memo.meeting.internal.RevisionHead
import com.memo.meeting.internal.RevisionStore
import com.memo.meeting.internal.committee
import com.memo.meeting.internal.ofCommittee
import com.memo.meeting.internal.requireCommittee
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.ZoneId
import java.util.UUID

/** A section of a published revision, as a board book prints it. Business content. */
data class BookSection(
    val sectionId: UUID,
    val title: String,
    /** Members only (in camera). */
    val membersOnly: Boolean,
)

/** An item line of a published revision's body (no breaks), as a board book prints it. Business content. */
data class BookItem(
    val itemId: UUID,
    val sectionId: UUID,
    val parentId: UUID?,
    /** "3", "3.1". */
    val number: String,
    val title: String,
    val classificationId: UUID,
)

/** A paper of a published revision's body, pinned to the file version the revision carried. Business content. */
data class BookPaper(
    val paperId: UUID,
    val itemId: UUID,
    val fileId: UUID,
    val fileVersionId: UUID,
    val title: String,
    /** The pinned version's pages when it is a PDF; null for another type (its PDF rendition has them). */
    val pages: Int?,
    val classificationId: UUID,
)

/**
 * A meeting's latest published revision as a board book is planned from it (design E01 §2): the revision, the facts the
 * cover prints, and the body's sections, items and papers in agenda order. Business content: who reads which of it is
 * decided by [BookSources.views], never here.
 */
data class BookRevision(
    val meetingId: UUID,
    val revisionId: UUID,
    val number: Int,
    val publishedAt: Instant,
    /** The committee's name. */
    val committee: String,
    /** "BRC 3/2026". */
    val label: String,
    val startsAt: Instant,
    val endsAt: Instant,
    val zone: ZoneId,
    val mode: MeetingMode,
    /** Where it is held (the location; never the joining link). */
    val place: String?,
    /** The meeting's own level. */
    val classificationId: UUID,
    val sections: List<BookSection>,
    val items: List<BookItem>,
    val papers: List<BookPaper>,
    /** A review room's cover and notices differ (Phase 5 E09 design §2); a meeting's and a circulation's do not. */
    val kind: MeetingKind = MeetingKind.ORDINARY,
)

/**
 * What the board books of a meeting are made from (ADR-0075, design E01 §2), published for the `book` module: the latest
 * revision, the people who read the meeting today, and what each of them sees of it by the one paper rule (ADR-0061) with
 * recusals (ADR-0062). The meeting module stays the only reader of the revision tables (`PaperAccessArchTest`). Inside a
 * tenant transaction; no access decision about the caller is made here but the meeting module's own 404 ([requireVisible]).
 */
@Component
@Suppress("TooManyFunctions") // The meeting module's one facade for the book module (PaperAccessArchTest), as MeetingSeeding.
class BookSources(
    private val meetings: MeetingStore,
    private val revisions: RevisionStore,
    private val audience: AudienceStore,
    private val viewers: PaperViewers,
    private val paperAccess: PaperAccess,
    private val directory: ForumDirectory,
    private val guard: MeetingGuard,
) {
    /** The meeting module's 404 unless the signed-in actor sees [meetingId] (the members' own book, E03 design §3). */
    fun requireVisible(meetingId: UUID) {
        guard.requireVisible(meetingId).first.requireCommittee("board book")
    }

    /** [meetingId]'s latest published revision; null for a draft or cancelled meeting, or one never published. */
    fun latest(meetingId: UUID): BookRevision? {
        val meeting = meetings.ofCommittee(meetingId)?.takeIf { it.status !in NO_BOOK }
        val head = meeting?.let { revisions.heads(meetingId).lastOrNull() }
        val forum = meeting?.let { directory.forum(it.committee.forumId) }
        return if (meeting == null || head == null || forum == null) null else revision(meeting, head, forum)
    }

    private fun revision(
        meeting: MeetingRow,
        head: RevisionHead,
        forum: ForumRef,
    ): BookRevision {
        val meetingId = meeting.id
        val body = revisions.snapshot(head.id).body()
        return BookRevision(
            meetingId = meetingId,
            revisionId = head.id,
            number = head.number,
            publishedAt = head.publishedAt,
            committee = forum.name,
            label = meeting.label ?: forum.shortName,
            startsAt = meeting.startsAt,
            endsAt = meeting.endsAt,
            zone = meeting.zone,
            mode = meeting.mode,
            place = meeting.location,
            classificationId = meeting.classificationId,
            sections = body.sections.map { BookSection(it.sectionId, it.title, it.membersOnly) },
            items =
                body.items
                    .filter { it.kind != ItemKind.BREAK && it.number != null }
                    .map { BookItem(it.itemId, it.sectionId, it.parentId, checkNotNull(it.number), it.title, it.classificationId) },
            papers =
                body.papers.map {
                    BookPaper(it.paperId, it.itemId, it.fileId, it.fileVersionId, it.title, it.pages, it.classificationId)
                },
            kind = meeting.kind,
        )
    }

    /**
     * Who reads [meetingId] today: the audience (members in office, and guests and item attendees until the minutes are
     * approved) and the officers in office (secretaries, the chair, the vice-chair without a chair). Another user's
     * `forums.manage` is not read, as for the agenda's preview. A review room's audience is its current invitees while it is
     * open (Phase 5 E09, ADR-0083): a closed room is read by its officers only.
     */
    fun readers(meetingId: UUID): Set<UUID> {
        val meeting = meetings.ofCommittee(meetingId) ?: return emptySet()
        val users = audience.audience(meetingId).map { it.userId }.toSet() + viewers.officers(meeting.committee.forumId)
        return viewers
            .ofAll(meeting, users)
            .filterValues { it.officer || it.inAudience }
            .keys
    }

    /**
     * [meetingId]'s readers who sit on its committee: the members (and alternates) of its audience and its officers in
     * office; no guest and no item attendee. Whom a member who is not an officer may name on a note (PR #409 security
     * review M3): the meeting page shows them no more of the audience. A review room has no seated audience (its invitees
     * are INVITEE rows, Phase 5 E09), so an invitee who is not an officer may name its officers only: nobody but the officers
     * learns who else is invited (design E09 §3.1, the sign-offs' Q5).
     */
    fun committeeReaders(meetingId: UUID): Set<UUID> {
        val meeting = meetings.ofCommittee(meetingId) ?: return emptySet()
        val seated =
            audience
                .audience(meetingId)
                .filter { it.source == AudienceSource.MEMBER || it.source == AudienceSource.ALTERNATE }
                .map { it.userId }
                .toSet() + viewers.officers(meeting.committee.forumId)
        return readers(meetingId).filterTo(mutableSetOf()) { it in seated }
    }

    /**
     * What each of [users] sees of revision [revisionId] of [meetingId] today, by user id: the lines (with the removed
     * rows of "What changed", which a book leaves out), the lines they see only as their recused line, and the papers they
     * may read. Two statements per fifty people (lines and papers). Empty when there is no such meeting.
     */
    fun views(
        meetingId: UUID,
        revisionId: UUID,
        users: Collection<UUID>,
    ): Map<UUID, Visibility> {
        val meeting = meetings.ofCommittee(meetingId) ?: return emptyMap()
        return views(meeting, revisionId, users)
    }

    /** What [userId] sees of [meetingId]'s latest revision now (for a request); null when it has none. */
    fun viewOf(
        meetingId: UUID,
        userId: UUID,
    ): Visibility? {
        val meeting = meetings.ofCommittee(meetingId)?.takeIf { it.status !in NO_BOOK }
        val head = meeting?.let { revisions.heads(meetingId).lastOrNull() }
        return if (meeting == null || head == null) null else views(meeting, head.id, listOf(userId))[userId]
    }

    /**
     * What [userId] sees of revision [revisionId] of [meetingId] today, as [views] reads it, when they are among its
     * [readers] (the audience and the officers in office); null otherwise. A member's own book (E03 design §4.3): one
     * person's seats, audience rows and clearance, and the paper rule's two statements.
     */
    fun readerView(
        meetingId: UUID,
        revisionId: UUID,
        userId: UUID,
    ): Visibility? {
        val viewer =
            meetings
                .ofCommittee(meetingId)
                ?.let { viewers.ofAll(it, listOf(userId)).getValue(userId) }
                ?.takeIf { it.officer || it.inAudience }
        return viewer?.let {
            val lines = paperAccess.linesOf(listOf(it), revisionId).getValue(userId)
            lines.copy(papers = paperAccess.papersOf(listOf(it), revisionId).getValue(userId))
        }
    }

    /**
     * What the signed-in actor sees of [meetingId]'s latest revision now, with the papers and their own grants
     * (`forums.manage`): the officers' book endpoints open only books within it (design E01 §4). Null when the meeting has
     * no published revision or is cancelled, or nobody is signed in.
     */
    fun actorView(meetingId: UUID): Visibility? {
        val meeting = meetings.ofCommittee(meetingId)?.takeIf { it.status !in NO_BOOK }
        val headOf = meeting?.let { m -> revisions.heads(meetingId).lastOrNull()?.let { m to it } }
        return headOf?.let { (m, head) -> viewers.actor(m)?.let { paperAccess.revision(it, head.id) } }
    }

    /**
     * [meetingId]'s published revisions, by number, with who published each (null for the system): the officers' "what
     * changed" and the book-ready notice (E02 design §4, §4.3). One statement, no revision body read.
     */
    fun publications(meetingId: UUID): Map<Int, UUID?> = revisions.heads(meetingId).associate { it.number to it.publishedBy }

    /** The forum's meetings whose audience still follows its roster (not held, cancelled or later). */
    fun openMeetings(forumId: UUID): List<UUID> = meetings.openOfForum(forumId).map { it.id }

    /**
     * The tenant's meetings that are scheduled or in progress and have a published revision: the ones the startup backfill
     * plans books for when they have none (E01 T3).
     */
    fun published(): List<UUID> {
        val open = meetings.openOfForum(null).filter { it.status !in NO_BOOK }.map { it.id }
        return revisions
            .heads(open)
            .filterValues { it.isNotEmpty() }
            .keys
            .toList()
    }

    /** [meetingId]'s officers in office (secretaries, the chair, the vice-chair without a chair): their books compile first. */
    fun officers(meetingId: UUID): Set<UUID> = meetings.ofCommittee(meetingId)?.let { viewers.officers(it.committee.forumId) }.orEmpty()

    /**
     * [meetingId]'s secretaries in office today: "the secretary" a member's note is shared with (Phase 5 E04 design §1.1),
     * resolved whenever it is read, so one appointed later is among them and one removed is not.
     */
    fun secretaries(meetingId: UUID): Set<UUID> =
        meetings
            .ofCommittee(meetingId)
            ?.let { meeting -> directory.membersOn(meeting.committee.forumId).filter { it.role == ForumRole.SECRETARY }.map { it.userId } }
            .orEmpty()
            .toSet()

    /**
     * What each of [users] who reads [meetingId] today (the audience and the officers in office, as [readers]) sees of its
     * latest revision now, by user id; the others are left out. Shared notes (Phase 5 E04 design §1.2 invariants 3 and 7):
     * a recipient named when sharing, an author when read. Empty for a meeting with no published revision, or cancelled.
     */
    fun readerViews(
        meetingId: UUID,
        users: Collection<UUID>,
    ): Map<UUID, Visibility> {
        val meeting = meetings.ofCommittee(meetingId)?.takeIf { it.status !in NO_BOOK && users.isNotEmpty() }
        val head = meeting?.let { revisions.heads(meetingId).lastOrNull() }
        if (meeting == null || head == null) return emptyMap()
        return judged(viewers.ofAll(meeting, users.distinct()).values.filter { it.officer || it.inAudience }, head.id)
    }

    private fun views(
        meeting: MeetingRow,
        revisionId: UUID,
        users: Collection<UUID>,
    ): Map<UUID, Visibility> {
        if (users.isEmpty()) return emptyMap()
        return judged(viewers.ofAll(meeting, users.distinct()).values, revisionId)
    }

    /** What each of [people] sees of revision [revisionId]: the paper rule's two statements per fifty people. */
    private fun judged(
        people: Collection<PaperViewer>,
        revisionId: UUID,
    ): Map<UUID, Visibility> =
        people.chunked(VIEWERS_PER_QUERY).fold(emptyMap()) { all, chunk ->
            val lines = paperAccess.linesOf(chunk, revisionId)
            val papers = paperAccess.papersOf(chunk, revisionId)
            all + chunk.associate { viewer -> viewer.userId to lines.getValue(viewer.userId).copy(papers = papers.getValue(viewer.userId)) }
        }

    private companion object {
        /** A meeting with no book: not scheduled yet, or cancelled. */
        val NO_BOOK = setOf(MeetingStatus.DRAFT, MeetingStatus.CANCELLED)

        /** People judged in one statement of the paper rule, as E04's review and E06's copies. */
        const val VIEWERS_PER_QUERY = 50
    }
}
