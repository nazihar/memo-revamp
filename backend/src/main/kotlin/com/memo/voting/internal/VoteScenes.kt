package com.memo.voting.internal

import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.Permission
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumPolicies
import com.memo.forum.ForumRef
import com.memo.forum.ForumTypePolicy
import com.memo.meeting.AgendaItemRef
import com.memo.meeting.MeetingItems
import com.memo.meeting.MeetingKind
import com.memo.meeting.MeetingStatus
import com.memo.meeting.MeetingView
import com.memo.meeting.MeetingViewers
import com.memo.meeting.Recusals
import org.springframework.stereotype.Component
import java.util.UUID

/** The actor on a vote's meeting, the vote, and the committee and its pinned type version. */
data class VoteScene(
    val view: MeetingView,
    val vote: VoteRow,
    val forum: ForumRef,
    val policy: ForumTypePolicy,
)

/**
 * Who may do what with a vote (design §4), by the meeting's one paper rule (ADR-0061) with E04's recusals (ADR-0062):
 *  - read it (and vote): anyone who sees its item in full and is not recused from it; 404 otherwise, so a recused person
 *    learns nothing of it (threat I7);
 *  - run it: a secretary of the committee or `forums.manage` (403), not recused from the item (403 `RECUSED`).
 * A circulation not sent out yet (T7) has no published agenda: its secretaries prepare the motions on its draft items, and
 * only they read them. A meeting the actor does not see is the meeting module's 404. Inside a tenant transaction.
 */
@Component
class VoteScenes(
    private val viewers: MeetingViewers,
    private val store: VoteStore,
    private val directory: ForumDirectory,
    private val policies: ForumPolicies,
    private val items: MeetingItems,
    private val recusals: Recusals,
) {
    /** [voteId] for someone who may read it, locked as [lock] says once access is decided. */
    fun readable(
        voteId: UUID,
        lock: VoteLock? = null,
    ): VoteScene {
        val vote = store.find(voteId) ?: throw VoteNotFoundException()
        val view = viewers.of(vote.meetingId)
        if (!reads(view, vote.itemId)) throw VoteNotFoundException()
        return scene(view, locked(vote, lock))
    }

    /** [voteId] for an officer who runs it, locked as [lock] says once access is decided. */
    fun managed(
        voteId: UUID,
        lock: VoteLock? = null,
    ): VoteScene {
        val vote = store.find(voteId) ?: throw VoteNotFoundException()
        val view = viewers.of(vote.meetingId)
        manages(view, vote.itemId)
        return scene(view, locked(vote, lock))
    }

    /** The item [itemId] of [meetingId] for an officer preparing a vote on it. */
    fun managedItem(
        meetingId: UUID,
        itemId: UUID,
    ): Pair<MeetingView, AgendaItemRef> {
        val view = viewers.of(meetingId)
        val item = manages(view, itemId)
        return view to item
    }

    /** Whether the actor of [view] reads the vote on [itemId]: they see the item in full and are not recused from it. */
    fun reads(
        view: MeetingView,
        itemId: UUID,
    ): Boolean =
        if (drafting(view)) {
            view.manages && !recusals.isRecused(view.userId, itemId)
        } else {
            view.seesItem(itemId) && itemId !in view.recused
        }

    /** The committee and its pinned type version of [view]'s meeting. */
    fun policy(view: MeetingView): Pair<ForumRef, ForumTypePolicy> {
        val forum = directory.forum(view.meeting.forumId) ?: throw VoteNotFoundException("committee")
        val policy = policies.version(forum.typeId, view.meeting.typeVersion) ?: throw VoteNotFoundException("committee type")
        return forum to policy
    }

    /** 403 for someone who does not run the meeting (404 when they do not see the item either); 403 `RECUSED`; 404 unseen. */
    private fun manages(
        view: MeetingView,
        itemId: UUID,
    ): AgendaItemRef {
        if (drafting(view)) return draftItem(view, itemId)
        val item = view.agenda.item(itemId)?.takeIf { view.lines.containsKey(it.id) }
        val refusal =
            when {
                item == null -> {
                    VoteNotFoundException("item")
                }

                !view.manages && reads(view, itemId) -> {
                    ForbiddenException(Permission.FORUMS_MANAGE)
                }

                !view.manages -> {
                    VoteNotFoundException()
                }

                itemId in view.recused -> {
                    ForbiddenException(null, "RECUSED", "You declared an interest in this item: another officer runs its vote.")
                }

                !view.seesItem(itemId) -> {
                    VoteNotFoundException("item")
                }

                else -> {
                    null
                }
            }
        if (refusal != null) throw refusal
        return checkNotNull(item)
    }

    /** A circulation not sent out yet (T7): its motions are prepared on its draft agenda. */
    private fun drafting(view: MeetingView): Boolean =
        view.meeting.kind == MeetingKind.CIRCULATION && view.meeting.status == MeetingStatus.DRAFT

    /** [itemId] of a draft circulation for its secretaries (404 for anyone else), not recused from it (403 `RECUSED`). */
    private fun draftItem(
        view: MeetingView,
        itemId: UUID,
    ): AgendaItemRef {
        val item = items.draftItems(view.meeting.id).firstOrNull { it.id == itemId }
        val refusal =
            when {
                item == null -> {
                    VoteNotFoundException("item")
                }

                !view.manages -> {
                    VoteNotFoundException()
                }

                recusals.isRecused(view.userId, itemId) -> {
                    ForbiddenException(null, "RECUSED", "You declared an interest in this item: another officer runs its vote.")
                }

                else -> {
                    null
                }
            }
        if (refusal != null) throw refusal
        return checkNotNull(item)
    }

    private fun locked(
        vote: VoteRow,
        lock: VoteLock?,
    ): VoteRow = if (lock == null) vote else store.find(vote.id, lock) ?: throw VoteNotFoundException()

    private fun scene(
        view: MeetingView,
        vote: VoteRow,
    ): VoteScene {
        val (forum, policy) = policy(view)
        return VoteScene(view, vote, forum, policy)
    }
}
