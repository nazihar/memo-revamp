package com.memo.actions.internal

import com.memo.actions.ActionChange
import com.memo.audit.AuditLog
import com.memo.forum.ActionsPolicy
import com.memo.meeting.MeetingOrganiserChanged
import com.memo.workflow.WorkflowResolutions
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.temporal.ChronoUnit

/**
 * A meeting without a committee handed over takes its open actions with it (ADR-0087), in the same transaction: the new
 * organiser verifies them and answers for them from now on, and the timeline says so. They leave the people involved, as an
 * organiser checks the action. Closed and cancelled actions stay as they were recorded.
 *
 * One stays behind: an action already marked as done whose owner is the new organiser. Nobody verifies their own work, so
 * the person it was marked done to still does.
 */
@Component
class ActionHandOver(
    private val store: ActionStore,
    private val tracking: ActionTracking,
    private val lines: ActionLines,
    private val scenes: ActionScenes,
    private val resolutions: WorkflowResolutions,
    private val effects: ActionItemEffects,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    @EventListener
    fun onHandedOver(event: MeetingOrganiserChanged) {
        val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
        store
            .ofMeeting(event.meetingId)
            .filter { it.withoutCommittee && it.status.open }
            // The subject's lock, in one order, as every change of an action takes it first.
            .sortedBy { it.id }
            .mapNotNull { store.lock(it.id) }
            .filter { it.status.open && it.organiserId == event.from }
            .filterNot { it.status == ActionStatus.DONE_PENDING && event.to in scenes.owners(it) }
            .forEach { row ->
                val by = actorOrNull()
                val contributors = lines.contributorsOf(row.id)
                if (event.to in contributors) lines.setContributors(row.id, contributors - event.to, by ?: event.to, now)
                tracking.handOver(row.id, event.to)
                val people = mapOf("fromUserId" to event.from.toString(), "toUserId" to event.to.toString())
                lines.entry(row.id, ORGANISER_CHANGED, by, people, now)
                audit.record("actions.action.organiser_changed", ActionItemEffects.OBJECT_TYPE, row.id.toString(), after = people)
                // Waiting to be verified: the task goes to the new organiser.
                if (row.status == ActionStatus.DONE_PENDING) resolutions.reresolve(ActionsPolicy.SUBJECT, row.id)
                effects.changed(row, ActionChange.UPDATED)
            }
    }

    private companion object {
        const val ORGANISER_CHANGED = "ORGANISER_CHANGED"
    }
}
