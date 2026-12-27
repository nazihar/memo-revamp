package com.memo.meeting

import com.memo.forum.AgendaSectionKind
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.forum.StandingKind
import com.memo.forum.SubmissionPurpose
import com.memo.meeting.internal.AgendaRules
import com.memo.meeting.internal.ConsentRequestStore
import com.memo.meeting.internal.ItemKind
import com.memo.meeting.internal.ItemRow
import com.memo.meeting.internal.ItemStore
import com.memo.meeting.internal.Lateness
import com.memo.meeting.internal.MeetingAccess
import com.memo.meeting.internal.MeetingGuard
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.MeetingStore
import com.memo.meeting.internal.PaperStore
import com.memo.meeting.internal.PaperViewers
import com.memo.meeting.internal.PublishedLate
import com.memo.meeting.internal.RevisionStore
import com.memo.meeting.internal.SectionRow
import com.memo.meeting.internal.SectionStore
import com.memo.meeting.internal.Snapshot
import com.memo.meeting.internal.actorOrNull
import com.memo.meeting.internal.committee
import com.memo.meeting.internal.ofCommittee
import com.memo.meeting.internal.requireCommittee
import org.springframework.stereotype.Component
import java.util.UUID

/** What an agenda item is, as other modules read it (design E03 §1.2); breaks are never decided and never listed. */
enum class AgendaItemKind { SUBMISSION, STANDING, ITEM }

/**
 * An item of a meeting's agenda as E06 decides it (design E06 §1.1): its row in the latest published revision, or a live
 * item tabled at the meeting and not published yet. The [title] and [resolutionSought] are business content: the caller
 * decides who may read them ([MeetingViewers]).
 */
data class AgendaItemRef(
    val id: UUID,
    val parentId: UUID?,
    val sectionId: UUID,
    /** As published (or as the draft numbers it, for an unpublished tabled item); null for one waiting for the chair. */
    val number: String?,
    val title: String,
    val titleHidden: Boolean,
    val kind: AgendaItemKind,
    val standingKind: StandingKind?,
    val purpose: SubmissionPurpose?,
    val resolutionSought: String?,
    val submissionId: UUID?,
    val memoId: UUID?,
    /** "Only these people"; null: the item is not restricted. */
    val restrictedTo: List<UUID>?,
    /** Its section is a consent section (ADR-0060). */
    val consent: Boolean,
    /** Someone asked for it to be lifted for discussion (an open request, design E03 §1.5). */
    val lifted: Boolean,
    /** In the latest published revision; false for a tabled item not published yet. */
    val published: Boolean,
    /** Tabled at the meeting (E03). */
    val tabled: Boolean,
    /** The item's classification level (ADR-0061): E07 copies it onto the item's actions, with [membersOnly]. */
    val classificationId: UUID,
    /** Its section is members only (in camera). */
    val membersOnly: Boolean,
) {
    val restricted: Boolean get() = restrictedTo != null
}

/** How an item or paper reached the members (design E03 §1.4): in time, after the deadline, or tabled at the meeting. */
enum class ItemLateness { NONE, LATE, TABLED }

/** A paper of an item as the minutes list it: its title and when it was circulated. */
data class ItemPaper(
    val title: String,
    val late: ItemLateness,
)

/** Someone presenting an item: a user, or a typed name. */
data class ItemPresenter(
    val userId: UUID?,
    val name: String?,
)

/** What the minutes print of an item beyond its line (design E06 §1.7). Business content. */
data class AgendaItemDetails(
    val itemId: UUID,
    val sectionTitle: String,
    val presenters: List<ItemPresenter>,
    val papers: List<ItemPaper>,
    /** Item attendees ("in attendance for item n"). */
    val attendees: Set<UUID>,
    val late: ItemLateness,
)

/** A meeting's decidable items, in agenda order (the latest revision's, then tabled items not yet published). */
data class MeetingAgendaRef(
    val meetingId: UUID,
    /** The latest published revision; 0 before the first. */
    val revision: Int,
    val items: List<AgendaItemRef>,
) {
    fun item(id: UUID): AgendaItemRef? = items.firstOrNull { it.id == id }

    /** The items of section [sectionId] in the latest revision. */
    fun section(sectionId: UUID): List<AgendaItemRef> = items.filter { it.sectionId == sectionId && it.published }
}

/**
 * A meeting's agenda items for other modules (design E06 §2): what is on the agenda to be decided. Inside a tenant
 * transaction; no access decision is made here.
 */
@Component
class MeetingItems(
    private val revisions: RevisionStore,
    private val items: ItemStore,
    private val sections: SectionStore,
    private val requests: ConsentRequestStore,
    private val paperStore: PaperStore,
) {
    /** [meetingId]'s items: the latest revision's body (no breaks), then the live tabled items it does not carry. */
    fun agenda(meetingId: UUID): MeetingAgendaRef = agendas(listOf(meetingId)).getValue(meetingId)

    /**
     * [agenda] of each of [meetingIds], in seven queries for them all (E06's resolution register reads the agendas of the
     * meetings on a page of numbers, design E06 §8).
     */
    fun agendas(meetingIds: Collection<UUID>): Map<UUID, MeetingAgendaRef> {
        val ids = meetingIds.distinct()
        if (ids.isEmpty()) return emptyMap()
        val heads = revisions.heads(ids).mapValues { it.value.last() }
        val open = requests.openOf(ids)
        val snapshots = revisions.snapshots(heads.values.map { it.id }, withPapers = false)
        val liveSections = sections.liveOf(ids)
        val liveItems = items.liveOf(ids)
        return ids.associateWith { meetingId ->
            val head = heads[meetingId]
            val lifted = open[meetingId].orEmpty().map { it.itemId }.toSet()
            val published = head?.let { published(snapshots.getValue(it.id).body(), lifted) }.orEmpty()
            val carried = published.map { it.id }.toSet()
            val tabled = tabled(liveSections[meetingId].orEmpty(), liveItems[meetingId].orEmpty(), carried, lifted)
            MeetingAgendaRef(meetingId, head?.number ?: 0, published + tabled)
        }
    }

    /**
     * What the minutes print of each item of [agenda] (design E06 §1.7): its section's title, presenters, papers and
     * lateness, and its item attendees; from the latest revision, and from the live draft for a tabled item it does not
     * carry. Business content: the caller decides who reads it.
     */
    fun details(agenda: MeetingAgendaRef): Map<UUID, AgendaItemDetails> {
        val head = revisions.heads(agenda.meetingId).lastOrNull()
        val body = head?.let { revisions.snapshot(it.id).body() }
        val published =
            body
                ?.let { snapshot ->
                    val titles = snapshot.sections.associate { it.sectionId to it.title }
                    val papers = snapshot.papers.groupBy { it.itemId }
                    snapshot.items.associate { row ->
                        row.itemId to
                            AgendaItemDetails(
                                itemId = row.itemId,
                                sectionTitle = titles[row.sectionId].orEmpty(),
                                presenters = row.presenters.map { ItemPresenter(it.userId, it.name) },
                                papers = papers[row.itemId].orEmpty().map { ItemPaper(it.title, lateness(it.late)) },
                                attendees = row.attendees,
                                late = lateness(row.late),
                            )
                    }
                }.orEmpty()
        val missing = agenda.items.map { it.id }.filter { it !in published }
        if (missing.isEmpty()) return published
        val titles = sections.live(agenda.meetingId).associate { it.id to it.title }
        val papers = paperStore.live(agenda.meetingId).groupBy { it.itemId }
        val live =
            items.live(agenda.meetingId).filter { it.id in missing }.associate { row ->
                row.id to
                    AgendaItemDetails(
                        itemId = row.id,
                        sectionTitle = titles[row.sectionId].orEmpty(),
                        presenters = row.presenters.map { ItemPresenter(it.userId, it.name) },
                        papers = papers[row.id].orEmpty().map { ItemPaper(it.title, lateness(it.late)) },
                        attendees = emptySet(),
                        late = lateness(row.late),
                    )
            }
        return published + live
    }

    private fun lateness(late: PublishedLate): ItemLateness =
        when (late) {
            PublishedLate.NONE -> ItemLateness.NONE
            PublishedLate.LATE -> ItemLateness.LATE
            PublishedLate.TABLED -> ItemLateness.TABLED
        }

    private fun lateness(late: Lateness): ItemLateness =
        when (late) {
            Lateness.TABLED -> ItemLateness.TABLED
            Lateness.LATE, Lateness.CHAIR_AGREED -> ItemLateness.LATE
            else -> ItemLateness.NONE
        }

    private fun published(
        body: Snapshot,
        lifted: Set<UUID>,
    ): List<AgendaItemRef> {
        val consent =
            body.sections
                .filter { it.kind == AgendaSectionKind.CONSENT }
                .map { it.sectionId }
                .toSet()
        return body.items.filter { it.kind != ItemKind.BREAK }.map { row ->
            AgendaItemRef(
                id = row.itemId,
                parentId = row.parentId,
                sectionId = row.sectionId,
                number = row.number,
                title = row.title,
                titleHidden = row.titleHidden,
                kind = kind(row.kind),
                standingKind = row.standingKind,
                purpose = row.purpose,
                resolutionSought = row.resolutionSought,
                submissionId = row.submissionId,
                memoId = row.memoId,
                restrictedTo = row.restrictedTo,
                consent = row.sectionId in consent,
                lifted = row.itemId in lifted,
                published = true,
                tabled = row.late == PublishedLate.TABLED,
                classificationId = row.classificationId,
                membersOnly = row.membersOnly,
            )
        }
    }

    /**
     * The items of [meetingId]'s live draft (no breaks), unpublished, in its order: a draft circulation's, on which its
     * secretaries prepare the motions before it goes out (Phase 5 E05 T7). Business content: the caller decides who reads it.
     */
    fun draftItems(meetingId: UUID): List<AgendaItemRef> =
        live(sections.liveOf(listOf(meetingId))[meetingId].orEmpty(), items.liveOf(listOf(meetingId))[meetingId].orEmpty(), emptySet()) {
            true
        }

    /** The live items tabled at the meeting that the latest revision does not carry (officers see them). */
    private fun tabled(
        liveSections: List<SectionRow>,
        live: List<ItemRow>,
        carried: Set<UUID>,
        lifted: Set<UUID>,
    ): List<AgendaItemRef> = live(liveSections, live, lifted) { it.late == Lateness.TABLED && it.id !in carried }

    /** The live items [which] picks (never a break), as other modules read them, unpublished. */
    private fun live(
        liveSections: List<SectionRow>,
        live: List<ItemRow>,
        lifted: Set<UUID>,
        which: (ItemRow) -> Boolean,
    ): List<AgendaItemRef> {
        val numbers = AgendaRules.numbers(liveSections, live)
        val consent = liveSections.filter { it.kind == AgendaSectionKind.CONSENT }.map { it.id }.toSet()
        val membersOnly = liveSections.filter { it.membersOnly }.map { it.id }.toSet()
        return live.filter { it.kind != ItemKind.BREAK && which(it) }.map { row ->
            AgendaItemRef(
                id = row.id,
                parentId = row.parentId,
                sectionId = row.sectionId,
                number = numbers[row.id],
                title = row.title,
                titleHidden = row.titleHidden,
                kind = kind(row.kind),
                standingKind = row.standingKind,
                purpose = row.purpose,
                resolutionSought = row.resolutionSought,
                submissionId = row.submissionId,
                memoId = row.memoId,
                restrictedTo = row.restrictedTo,
                consent = row.sectionId in consent,
                lifted = row.id in lifted,
                published = false,
                tabled = row.late == Lateness.TABLED,
                classificationId = row.classificationId,
                membersOnly = row.sectionId in membersOnly,
            )
        }
    }

    private fun kind(kind: ItemKind): AgendaItemKind =
        when (kind) {
            ItemKind.SUBMISSION -> AgendaItemKind.SUBMISSION
            ItemKind.STANDING -> AgendaItemKind.STANDING
            else -> AgendaItemKind.ITEM
        }
}

/**
 * The signed-in actor on one meeting, as E06 decides what they may do and read (design E06 §1.9, §4): their relation to
 * the committee, the meeting's decidable items, and the line they see of each by the one paper rule (ADR-0061) with E04's
 * recusals (ADR-0062). An item absent from [lines] is invisible to them.
 */
data class MeetingView(
    val meeting: MeetingRef,
    val userId: UUID,
    /** A secretary of the committee in office, or `forums.manage`: may run the meeting and record its decisions. */
    val manages: Boolean,
    /** [manages], or the chair in office (the vice-chair when there is none). */
    val officer: Boolean,
    /** A `forum.read` holder cleared for the meeting: reads unrestricted, unhidden items' lines. */
    val reader: Boolean,
    val agenda: MeetingAgendaRef,
    val lines: Map<UUID, LineAccess>,
    /** The items whose line they see only as their recused line (an effective declaration on it or its parent). */
    val recused: Set<UUID>,
) {
    /** Whether they see [itemId] in full (ADR-0061's `seeItem`). */
    fun seesItem(itemId: UUID): Boolean = lines[itemId] == LineAccess.FULL
}

/**
 * Who the actor is to a meeting, for E06 (design E06 §1.9): [of] answers the [MeetingView] of a meeting they see, and
 * fails closed with the meeting module's 404 otherwise. Inside a tenant transaction.
 */
@Component
class MeetingViewers(
    private val guard: MeetingGuard,
    private val store: MeetingStore,
    private val access: MeetingAccess,
    private val viewers: PaperViewers,
    private val paperAccess: PaperAccess,
    private val revisions: RevisionStore,
    private val items: MeetingItems,
    private val directory: ForumDirectory,
) {
    /** The actor on [meetingId]; the meeting module's 404 when they do not see it or nobody is signed in. */
    fun of(meetingId: UUID): MeetingView =
        guard.requireVisible(meetingId).first.let {
            it.requireCommittee("votes, minutes or attendance")
            view(it)
        }

    /** The actor on [meetingId]; null when they do not see it (a list across meetings skips it). */
    fun find(meetingId: UUID): MeetingView? = store.ofCommittee(meetingId)?.takeIf { access.relation(it) != null }?.let(::view)

    /**
     * [userId] on [meetingId] as the paper rule sees them today (design E06 §1.9: a reader's copy of the minutes, the
     * officers' preview "as"): their seats in office and their clearance, not their grants (another user's `forums.manage`
     * and `forum.read` are not read, as for the agenda's preview). [asMember]: read as a member of the audience would be,
     * for someone outside it asked for comments on the minutes (their clearance and recusals still apply). Null when there
     * is no such meeting.
     */
    fun ofUser(
        meetingId: UUID,
        userId: UUID,
        asMember: Boolean = false,
    ): MeetingView? {
        val meeting = store.ofCommittee(meetingId) ?: return null
        val seen = viewers.of(meeting, userId)
        val viewer = if (asMember && !seen.member) seen.copy(member = true, membersOnly = false) else seen
        val secretary = directory.membersOn(meeting.committee.forumId).any { it.userId == userId && it.role == ForumRole.SECRETARY }
        return view(meeting, userId, viewer, secretary)
    }

    /**
     * [ofUser] for each of [users] (with their `asMember`) on [meetingId], the meeting, its agenda, its latest revision and
     * the people's seats, audience rows and clearances read once for them all, and the paper rule in one statement (E06's
     * copies are planned for every reader of the minutes at once, design E06 §8). Empty when there is no such meeting.
     * [asOpenRoom] (Phase 5 E09, a review room's current invitees): each read as an invitee of the room while it was open,
     * whatever its state now, so its tracker and closing counts still know who could review a matter (and who could not:
     * clearance, restrictions and recusals apply as they did).
     */
    fun ofUsers(
        meetingId: UUID,
        users: Map<UUID, Boolean>,
        asOpenRoom: Boolean = false,
    ): Map<UUID, MeetingView> {
        val meeting = store.ofCommittee(meetingId) ?: return emptyMap()
        val seen = viewers.ofAll(meeting, users.keys)
        val secretaries =
            directory
                .membersOn(meeting.committee.forumId)
                .filter { it.role == ForumRole.SECRETARY }
                .map { it.userId }
                .toSet()
        val agenda = items.agenda(meeting.id)
        val head = revisions.heads(meeting.id).lastOrNull()
        val viewersOf =
            users.mapValues { (userId, asMember) ->
                val one = seen.getValue(userId)
                when {
                    asOpenRoom && meeting.kind == MeetingKind.REVIEW -> one.copy(member = true, membersOnly = false, open = true)
                    asMember && !one.member -> one.copy(member = true, membersOnly = false)
                    else -> one
                }
            }
        // The paper rule in one statement for up to fifty of them (the papers are not part of a view).
        val lines =
            if (head == null) {
                emptyMap()
            } else {
                viewersOf.values.chunked(VIEWERS_PER_QUERY).fold(emptyMap<UUID, Visibility>()) { all, chunk ->
                    all + paperAccess.linesOf(chunk, head.id)
                }
            }
        return viewersOf.mapValues { (userId, viewer) ->
            view(meeting, userId, viewer, userId in secretaries, agenda, head?.let { lines.getValue(userId) })
        }
    }

    /**
     * [meetingId] as a system step acting for [userId] decides it (Phase 5 E05 T7: a circulation's vote closed by the
     * sweep writes its item's decision): every item of its agenda in full, nobody recused, run by them. No access decision
     * is made here: the caller is the system. Null when there is no such meeting.
     */
    fun system(
        meetingId: UUID,
        userId: UUID,
    ): MeetingView? {
        val meeting = store.ofCommittee(meetingId) ?: return null
        val agenda = items.agenda(meetingId)
        val lines = agenda.items.associate { it.id to LineAccess.FULL }
        return MeetingView(meeting.ref(), userId, manages = true, officer = true, reader = false, agenda, lines, emptySet())
    }

    private fun view(meeting: MeetingRow): MeetingView {
        val user = checkNotNull(actorOrNull()) { "a meeting view needs a signed-in user" }
        return view(meeting, user, checkNotNull(viewers.actor(meeting)), access.manages(meeting.committee.forumId))
    }

    /**
     * [find] for each of [meetingIds] the actor sees (one they do not see is absent), the agendas, the revisions and the
     * paper rule read once for them all: E06's resolution register shows the numbers of several meetings on a page (design
     * E06 §8). The same views as [find] gives one by one.
     */
    fun findAll(meetingIds: Collection<UUID>): Map<UUID, MeetingView> {
        val user = actorOrNull() ?: return emptyMap()
        val meetings = store.findAll(meetingIds.distinct()).filterNot { it.open }
        val relations = access.relations(meetings)
        val seen = meetings.filter { relations[it.id] != null }
        val actors = viewers.actors(seen)
        val agendas = items.agendas(seen.map { it.id })
        val heads = revisions.heads(seen.map { it.id }).mapValues { it.value.last().id }
        // The paper rule once per distinct viewer (the same person on each meeting usually reads the same way).
        val published =
            seen
                .filter { it.id in heads }
                .groupBy { checkNotNull(actors[it.id]) }
                .flatMap { (viewer, group) ->
                    val seenBy = paperAccess.revisions(viewer, group.map { heads.getValue(it.id) }, withPapers = false)
                    group.map { it.id to seenBy.getValue(heads.getValue(it.id)) }
                }.toMap()
        return seen.associate { meeting ->
            val viewer = checkNotNull(actors[meeting.id])
            meeting.id to
                view(meeting, user, viewer, access.manages(meeting.committee.forumId), agendas.getValue(meeting.id), published[meeting.id])
        }
    }

    private fun view(
        meeting: MeetingRow,
        user: UUID,
        viewer: PaperViewer,
        manages: Boolean,
    ): MeetingView =
        view(
            meeting,
            user,
            viewer,
            manages,
            items.agenda(meeting.id),
            revisions.heads(meeting.id).lastOrNull()?.let { paperAccess.revision(viewer, it.id, withPapers = false) },
        )

    /** The view from the meeting's [agenda] and what [viewer] sees of its latest revision ([published], none without one). */
    private fun view(
        meeting: MeetingRow,
        user: UUID,
        viewer: PaperViewer,
        manages: Boolean,
        agenda: MeetingAgendaRef,
        latest: Visibility?,
    ): MeetingView {
        val published = latest ?: Visibility(emptyMap(), emptySet())
        val tabled =
            agenda.items
                .filterNot { it.published }
                .map { it.id }
                .toSet()
        // Tabled items not published yet are the officers' only: the audience reads published revisions.
        val draft =
            if (viewer.officer && tabled.isNotEmpty()) {
                paperAccess.draft(viewer, meeting.id).let { v -> Visibility(v.lines.filterKeys { it in tabled }, emptySet(), v.recused) }
            } else {
                Visibility(emptyMap(), emptySet())
            }
        return MeetingView(
            meeting = meeting.ref(),
            userId = user,
            manages = manages,
            officer = viewer.officer,
            reader = viewer.reader,
            agenda = agenda,
            lines = published.lines + draft.lines,
            recused = published.recused + draft.recused.filter { it in tabled },
        )
    }
}

/**
 * The E06 hook in declarations (design E06 §2, E04 §1.1): once an item is decided, its declarations change only through a
 * secretary's correction until the minutes are approved. The minutes module implements it; without it nothing is decided.
 */
interface DecidedItems {
    /** Whether [itemId] has a decision recorded. */
    fun isDecided(itemId: UUID): Boolean
}

/** Nothing is decided: the rule before E06. Not a bean; the meeting module falls back on it when no module provides one. */
object NoDecidedItems : DecidedItems {
    override fun isDecided(itemId: UUID): Boolean = false
}

/** People judged in one statement of the paper rule (a `UNION ALL` of their conditions), as E04's review. */
private const val VIEWERS_PER_QUERY = 50
