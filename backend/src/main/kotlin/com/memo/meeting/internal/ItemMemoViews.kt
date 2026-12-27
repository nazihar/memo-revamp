package com.memo.meeting.internal

import com.memo.identity.UserSummaries
import com.memo.memo.MemoAtMeetings
import com.memo.memo.MemoStanding
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/** How the memo on an item stands for the person who looks at it (ADR-0086). */
enum class ItemMemoState {
    /** They read its papers. */
    OPEN,

    /** Its author, a co-author or an approver has not answered whether they may. */
    WAITING,

    /** One of them answered that they may not. */
    REFUSED,

    /** Withdrawn, discarded or cancelled: its papers are closed to everyone here. */
    WITHDRAWN,
}

/** What the organiser follows of the memo on an item: who may read it, and whether the people know of its last change. */
data class ItemMemoOrganiserResponse(
    /** They cannot read it until someone who may share it agrees. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val waiting: List<PersonResponse>,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val refused: List<PersonResponse>,
    /** Below the memo's level: nobody can let them in. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val uncleared: List<PersonResponse>,
    /** The memo's author, who is asked with its co-authors and approvers. */
    val author: PersonResponse?,
    /** When they were last reminded; at most once a day. */
    val remindedAt: Instant?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val canRemind: Boolean,
    val changedBy: PersonResponse?,
    /** When the people were told of the last change; null while they were not. */
    val toldAt: Instant?,
    /** How many people the organiser would tell. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val toTell: Int,
)

/**
 * The memo on an item of a meeting without a committee (ADR-0086). Someone it is not open to gets its [state] and nothing
 * else; someone below its level does not learn that there is one.
 */
data class ItemMemoResponse(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val state: ItemMemoState,
    /** Only for someone who reads the memo itself: the link to it. */
    val memoId: UUID? = null,
    val reference: String? = null,
    val subject: String? = null,
    /** The memo's status; it stays shown while the meeting is on. */
    val status: String? = null,
    /** Who it waits for now, for someone who reads the memo itself. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val waitingFor: List<PersonResponse> = emptyList(),
    /** It changed after the agenda went out: when, and the revision that carries the new papers. */
    val changedAt: Instant? = null,
    val changedRevision: Int? = null,
    val withdrawnAt: Instant? = null,
    /** For the organiser, once they may read the memo's papers. */
    val organiser: ItemMemoOrganiserResponse? = null,
)

/** The memos on a meeting's agenda as the actor may know of them. Inside a tenant transaction. */
@Component
class ItemMemoViews(
    private val store: ItemMemoStore,
    private val access: ItemMemoAccess,
    private val memos: MemoAtMeetings,
    private val users: UserSummaries,
    private val limits: ItemMemoReminders,
    private val guard: MeetingGuard,
) {
    /**
     * The memos on [itemIds] of [meeting] for [viewer], who sees [full] of them in full; [runs]: the viewer is its
     * organiser. Items without one, and those of a memo above the viewer's level, are absent.
     */
    fun of(
        meeting: MeetingRow,
        itemIds: Collection<UUID>,
        viewer: UUID,
        full: Set<UUID>,
        runs: Boolean,
    ): Map<UUID, ItemMemoResponse> {
        val rows = if (meeting.open) store.ofItems(itemIds) else emptyMap()
        if (rows.isEmpty()) return emptyMap()
        val people = if (runs) access.people(meeting, rows.values) else emptyMap()
        val answers = store.people(rows.keys)
        return rows
            .mapNotNull { (item, row) ->
                val standing = memos.standing(row.memoId)
                val answer = answers[item].orEmpty().firstOrNull { it.userId == viewer }?.state
                val seen =
                    when {
                        standing == null -> null
                        item in full -> opened(row, standing, viewer, people[item])
                        viewer in memos.audience(row.memoId, listOf(viewer)).uncleared -> null
                        else -> ItemMemoResponse(closed(standing, answer))
                    }
                seen?.let { item to it }
            }.toMap()
    }

    /** What inviting [user] to the actor's [meetingId] would ask, before it is done. */
    fun guest(
        meetingId: UUID,
        user: UUID,
    ): GuestMemosResponse {
        val asked = access.toAsk(guard.requireOrganised(meetingId), user)
        // Whose memo it is stays unsaid where the organiser may not read it themselves.
        val open = asked.filter { row -> access.openTo(checkNotNull(actorOrNull()), row) }
        return GuestMemosResponse(asked.size, named(open.mapNotNull { memos.standing(it.memoId)?.authorId }.toSet()))
    }

    private fun closed(
        standing: MemoStanding,
        answer: MemoConsent?,
    ): ItemMemoState =
        when {
            standing.withdrawn -> ItemMemoState.WITHDRAWN
            answer == MemoConsent.REFUSED -> ItemMemoState.REFUSED
            else -> ItemMemoState.WAITING
        }

    private fun opened(
        row: ItemMemoRow,
        standing: MemoStanding,
        viewer: UUID,
        people: ItemMemoPeople?,
    ): ItemMemoResponse {
        // A reader by a unit grant holds the memo too: the actor's own view of it, never another person's.
        val reads = viewer == actorOrNull() && memos.forAgenda(row.memoId) != null
        return ItemMemoResponse(
            state = if (standing.withdrawn) ItemMemoState.WITHDRAWN else ItemMemoState.OPEN,
            memoId = row.memoId.takeIf { reads },
            reference = standing.memo.reference,
            // While it is with its author, what they change is not submitted yet.
            subject = standing.memo.subject.takeIf { reads || !standing.withAuthor },
            status = standing.memo.status,
            waitingFor = if (reads) named(standing.waitingFor) else emptyList(),
            changedAt = row.changedAt,
            changedRevision = row.changedRevision,
            withdrawnAt = row.withdrawnAt,
            organiser = people?.let { organiser(row, standing, it) },
        )
    }

    private fun organiser(
        row: ItemMemoRow,
        standing: MemoStanding,
        people: ItemMemoPeople,
    ) = ItemMemoOrganiserResponse(
        waiting = named(people.waiting),
        refused = named(people.refused),
        uncleared = named(people.uncleared),
        author = named(listOfNotNull(standing.authorId)).firstOrNull(),
        remindedAt = row.remindedAt,
        canRemind = people.waiting.isNotEmpty() && !standing.withdrawn && limits.due(row),
        changedBy = named(listOfNotNull(row.changedBy)).firstOrNull(),
        toldAt = row.toldAt,
        toTell = people.reading.size,
    )

    private fun named(ids: Collection<UUID>): List<PersonResponse> {
        val names = users.names(ids)
        return ids.map { PersonResponse(it, names[it].orEmpty()) }.sortedBy { it.name }
    }
}
