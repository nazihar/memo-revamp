package com.memo.meeting

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantId
import com.memo.live.internal.LiveEvents
import com.memo.live.internal.LiveHub
import com.memo.live.internal.LiveTopics
import com.memo.minutes.DecisionRecorded
import com.memo.minutes.ItemNotesSaved
import com.memo.notification.NotificationsChanged
import com.memo.testsupport.LiveCapture
import com.memo.voting.BallotCast
import com.memo.voting.VoteCancelled
import com.memo.voting.VoteClosed
import com.memo.voting.VoteOpened
import org.assertj.core.api.Assertions.assertThat
import java.time.Duration
import java.util.UUID

/**
 * The LIVE surface's probe for the leak suites (E07 T2, ADR-0079): the topics a meeting's stream opens on for a person, and
 * what that stream carries when items change in every way a hint is made of. The changes are fed to the hint mapping
 * ([LiveEvents]) as their domain events with fresh vote, user, seat and decision ids, so nothing else in the application
 * hears them; the hints then go the whole way (publisher, `NOTIFY`, listener, hub) to a stream on the hub ([LiveCapture]).
 * `LiveMeetingTopicsIT` runs a real meeting through the same path.
 */
internal class LiveLeakProbe(
    private val hub: LiveHub,
    private val topics: LiveTopics,
    private val events: LiveEvents,
    private val tenant: TenantId,
) {
    /** [userId]'s topics on [meetingId], as `type:id`. */
    fun topicsOf(
        userId: UUID,
        meetingId: UUID,
    ): List<String> =
        ActorContext.call(ActorScope(Actor.User(userId), null)) {
            TenantContext.call(tenant) { topics.of(userId, meetingId).map { it.toString() } }
        }

    /**
     * [userId]'s stream on [meetingId] while a declaration, votes (opened, cast, closed, cancelled), a decision and notes change
     * on each of [items], the user's notifications change and the meeting moves to [current]: only the meeting's topic's kinds and
     * the user's bell arrive (never the notes), with
     * no id but the meeting's, [current]'s and the stream's own, and none of [canaries].
     */
    fun probe(
        userId: UUID,
        meetingId: UUID,
        items: Collection<UUID>,
        current: UUID,
        canaries: Collection<String>,
    ) {
        val granted =
            ActorContext.call(
                ActorScope(Actor.User(userId), null),
            ) { TenantContext.call(tenant) { topics.of(userId, meetingId) } }
        LiveCapture(hub, tenant, userId, granted).settle().use { stream ->
            val t = tenant.value
            val settled = stream.hints().size
            items.forEach { item ->
                val vote = UUID.randomUUID()
                events.declarationChanged(DeclarationChanged(t, meetingId, item, UUID.randomUUID(), recused = true))
                events.votes(VoteOpened(t, vote, meetingId, item))
                events.votes(BallotCast(t, vote, UUID.randomUUID(), meetingId))
                events.votes(VoteClosed(t, vote, meetingId, item))
                events.votes(VoteCancelled(t, UUID.randomUUID(), meetingId, item))
                events.decisionRecorded(DecisionRecorded(t, meetingId, item, UUID.randomUUID(), 1))
                events.notesSaved(ItemNotesSaved(t, meetingId, item, 1))
            }
            // The user's own topic: the bell's hint names nobody (E07 T3).
            events.notificationsChanged(NotificationsChanged(t, userId))
            events.itemProgressed(ItemProgressed(t, meetingId, current, 1))
            // The progress hint goes last in the same flush or a later one: once it is here, so is everything before it.
            stream.await("meeting.progress", timeout = Duration.ofSeconds(5))
            val names =
                stream
                    .hints()
                    .drop(settled)
                    .map { it.name }
                    .toSet()
            assertThat(names).containsExactlyInAnyOrder(
                "meeting.declarations",
                "meeting.votes",
                "meeting.decisions",
                "meeting.progress",
                "user.notifications",
            )
            val ids = UUID_FORM.findAll(stream.text).map { it.value }.toSet()
            val streamId =
                LiveCapture
                    .parse(stream.text)
                    .first { it.name == "hello" }
                    .data
                    .let { UUID_FORM.find(it)?.value }
            assertThat(ids).describedAs("ids on the stream").isSubsetOf(setOfNotNull(meetingId.toString(), current.toString(), streamId))
            canaries.forEach { assertThat(stream.text).doesNotContain(it) }
        }
    }

    private companion object {
        val UUID_FORM = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
    }
}
