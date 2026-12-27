package com.memo.meeting.internal.formal

import com.memo.common.id.IdGenerator
import com.memo.forum.AgendaSectionKind
import com.memo.meeting.internal.AgendaEdit
import com.memo.meeting.internal.AgendaGuard
import com.memo.meeting.internal.AgendaOrigin
import com.memo.meeting.internal.AgendaPeople
import com.memo.meeting.internal.AgendaStart
import com.memo.meeting.internal.ItemCopies
import com.memo.meeting.internal.ItemRow
import com.memo.meeting.internal.ItemStore
import com.memo.meeting.internal.Lateness
import com.memo.meeting.internal.MeetingRow
import com.memo.meeting.internal.OPEN_SECTION
import com.memo.meeting.internal.PaperRow
import com.memo.meeting.internal.PaperStore
import com.memo.meeting.internal.SectionRow
import com.memo.meeting.internal.SectionStore
import com.memo.meeting.internal.actorOrNull
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The agenda of a meeting a committee takes on (ADR-0088): the committee's standard one, with the organiser's items where
 * new items go. Their levels rise to the meeting's and "only these people" narrows to those the meeting is for; an item is
 * never opened to more people than its organiser named.
 */
@Component
class CommitteeAgendas(
    private val guard: AgendaGuard,
    private val start: AgendaStart,
    private val sections: SectionStore,
    private val items: ItemStore,
    private val papers: PaperStore,
    private val people: AgendaPeople,
    private val copies: ItemCopies,
    private val carried: CarriedItems,
    private val ids: IdGenerator,
) {
    /** Opens the agenda of [meeting] for [become]: locked, as it stands. */
    fun lock(meeting: MeetingRow): AgendaEdit? = guard.system(meeting)

    /** Lays the agenda [was] of [meeting], the committee's from now on, into the committee's standard agenda. */
    fun become(
        meeting: MeetingRow,
        was: AgendaEdit,
        audience: Set<UUID>,
    ) {
        val own = was.rows.sections.sortedBy { it.position }
        // One section takes new items: the committee's own.
        own.filter { it.receivesSubmissions }.forEach { sections.update(it.copy(receivesSubmissions = false)) }
        start.standard(meeting)
        val standard = sections.live(meeting.id).filter { row -> own.none { it.id == row.id } }
        val alone = own.singleOrNull()
        if (alone == null) {
            // Headings the organiser made stay, after the committee's.
            own.forEachIndexed { i, section ->
                sections.update(section.copy(position = standard.size + i, receivesSubmissions = false))
                was.topLevel(section.id).forEach { item -> family(was, item).forEach { raise(meeting, was, it, audience) } }
            }
        } else {
            val target = target(meeting, standard)
            var position = items.live(meeting.id).count { it.sectionId == target && it.parentId == null }
            was.topLevel(alone.id).forEach { item ->
                raise(meeting, was, item.copy(sectionId = target, position = position++), audience)
                was.children(item.id).forEach { raise(meeting, was, it.copy(sectionId = target), audience) }
            }
            sections.remove(alone.id, actorOrNull())
        }
        guard.done(meeting.id)
    }

    /** Starts [meeting]'s agenda, a committee's new one, with [chosen] items of [from] and their papers; the items that went. */
    fun carryOn(
        meeting: MeetingRow,
        from: AgendaEdit?,
        chosen: Collection<UUID>,
        host: Hosting,
        audience: Set<UUID>,
    ): Set<UUID> {
        start.start(meeting.id, AgendaOrigin.TEMPLATE, null)
        val top =
            from
                ?.let { edit ->
                    edit.rows.sections
                        .sortedBy { it.position }
                        .flatMap { edit.topLevel(it.id) }
                }.orEmpty()
                .filter { it.id in chosen && carried.staysBehind(it, host, audience) == null }
        if (from == null || top.isEmpty()) return emptySet()
        checkNotNull(guard.system(meeting))
        val target = target(meeting, sections.live(meeting.id))
        var position = items.live(meeting.id).count { it.sectionId == target && it.parentId == null }
        top.forEach { item ->
            val parent = copy(meeting, from, item, audience) { it.copy(sectionId = target, position = position++) }
            from
                .children(item.id)
                .filter { carried.staysBehind(it, host, audience) == null }
                .forEachIndexed { i, child ->
                    copy(meeting, from, child, audience) { it.copy(sectionId = target, parentId = parent, position = i) }
                }
        }
        guard.done(meeting.id)
        return top.map { it.id }.toSet()
    }

    /** The section the organiser's items go into: where new items land, else the first open one, else one of their own. */
    private fun target(
        meeting: MeetingRow,
        rows: List<SectionRow>,
    ): UUID {
        val open = rows.sortedBy { it.position }.filterNot { it.membersOnly }
        val section = open.firstOrNull { it.receivesSubmissions } ?: open.firstOrNull { it.kind == AgendaSectionKind.STANDARD }
        if (section != null) return section.id
        val own = SectionRow(ids.next(), meeting.id, rows.size, OPEN_SECTION, AgendaSectionKind.STANDARD, false, false)
        sections.insert(own)
        return own.id
    }

    private fun family(
        edit: AgendaEdit,
        item: ItemRow,
    ): List<ItemRow> = listOf(item) + edit.children(item.id)

    /** Writes [item], in its new place, at [meeting]'s level and for [audience], with its papers. */
    private fun raise(
        meeting: MeetingRow,
        was: AgendaEdit,
        item: ItemRow,
        audience: Set<UUID>,
    ) {
        val level = people.higher(item.classificationId, meeting.classificationId)
        val fitted = copies.of(meeting, item, audience, was.rows.attendees[item.id].orEmpty(), mutableSetOf())
        // Its restriction would name nobody: it keeps the names it had, so nobody new sees it.
        val row = fitted?.first?.copy(id = item.id, parentId = item.parentId) ?: item.copy(classificationId = level)
        items.update(row)
        items.setAttendees(item.id, fitted?.second.orEmpty())
        was.rows.papers.filter { it.itemId == item.id }.forEach { paper ->
            val higher = people.higher(paper.classificationId, level)
            papers.update(paper.copy(classificationId = higher, restrictedTo = narrowed(paper, higher, audience) ?: paper.restrictedTo))
        }
    }

    private fun copy(
        meeting: MeetingRow,
        from: AgendaEdit,
        item: ItemRow,
        audience: Set<UUID>,
        place: (ItemRow) -> ItemRow,
    ): UUID {
        val (row, attendees) = checkNotNull(copies.of(meeting, item, audience, from.rows.attendees[item.id].orEmpty(), mutableSetOf()))
        val placed = place(row)
        items.insert(placed, actorOrNull())
        if (attendees.isNotEmpty()) items.setAttendees(placed.id, attendees)
        from.rows.papers
            .filter { it.itemId == item.id }
            .sortedBy { it.position }
            .mapNotNull { paper ->
                val level = people.higher(paper.classificationId, placed.classificationId)
                val names = narrowed(paper, level, audience)
                // A paper only people who stay behind may read stays behind with them.
                paper.copy(classificationId = level, restrictedTo = names).takeIf { paper.restrictedTo == null || names != null }
            }.forEachIndexed { i, paper ->
                papers.insert(
                    paper.copy(id = ids.next(), meetingId = meeting.id, itemId = placed.id, position = i, late = Lateness.NONE),
                    0,
                    actorOrNull(),
                )
            }
        return placed.id
    }

    /** The people [paper] names who are in [audience] and cleared for [level]; null when it names nobody of them. */
    private fun narrowed(
        paper: PaperRow,
        level: UUID,
        audience: Set<UUID>,
    ): List<UUID>? {
        val names = paper.restrictedTo ?: return null
        return (names.filter { it in audience } - people.uncleared(names, level)).ifEmpty { null }
    }
}
