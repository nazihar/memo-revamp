package com.memo.actions.internal

import com.memo.common.id.IdGenerator
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.meeting.MeetingItems
import com.memo.meeting.OpenMeetings
import com.memo.memo.MemoParties
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Giving an action without a committee: from a memo, by its author, a co-author or an approver, once it was submitted;
 * or on an item of a meeting without a committee, by its organiser, from its start on. There is no draft: the action is
 * checked whole (an owner and a due date are required), numbered in the organisation's own series ("A14/2026"), started
 * on [OPEN_DEFINITION] and sent to its owner in one transaction. Whoever gives it is its organiser, until the meeting is
 * handed over ([ActionHandOver]). It never holds up the memo's approval.
 */
@Service
class ActionGiving(
    private val store: ActionStore,
    private val lines: ActionLines,
    private val scenes: ActionScenes,
    private val issuing: ActionIssuing,
    private val memos: MemoParties,
    private val meetings: OpenMeetings,
    private val items: MeetingItems,
    private val effects: ActionItemEffects,
    private val ids: IdGenerator,
    private val clock: Clock,
) {
    /** Gives an action of [fields] from the memo [memoId]; returns its id. 404 for a memo the actor may not read. */
    fun fromMemo(
        memoId: UUID,
        fields: ActionFields,
    ): UUID {
        val memo = memos.of(memoId)
        notFoundUnless(memo != null, "memo")
        checkNotNull(memo)
        forbidUnless(memo.party, reason = NOT_A_PARTY, detail = "The memo's author, co-authors and approvers give its actions.")
        refuseIf(!memo.submitted, ActionRules.WRONG_STATE) { "Actions are given from a memo once it has been submitted." }
        return give(fields, memo.classificationId) { row -> row.copy(source = ActionSource.MEMO, memoId = memoId) }
    }

    /**
     * Gives an action of [fields] on the item [itemId] of [meetingId], a meeting without a committee the actor organises;
     * returns its id. 404 for a meeting or an item they do not see.
     */
    fun atMeeting(
        meetingId: UUID,
        itemId: UUID,
        fields: ActionFields,
    ): UUID {
        meetings.requireOrganised(meetingId)
        // Until this ends nobody else becomes its organiser: a hand-over takes along the actions it finds.
        meetings.locked(meetingId)
        val meeting = meetings.requireOrganised(meetingId)
        val item = items.agenda(meetingId).item(itemId)?.takeIf { itemId in meetings.seenItems(meetingId) }
        notFoundUnless(item != null, "item")
        checkNotNull(item)
        refuseIf(!meetings.writable(meeting), ActionRules.WRONG_STATE) { "Actions are given from the start of the meeting on." }
        return give(fields, item.classificationId) { row ->
            row.copy(
                source = ActionSource.ITEM,
                sourceLabel = ActionReferences.A_MEETING,
                meetingId = meetingId,
                itemId = itemId,
                item = ItemCopy(item.parentId, item.classificationId, item.restrictedTo, item.titleHidden, item.membersOnly),
                memoId = item.memoId,
            )
        }
    }

    /** Checks [fields] against the source's [level], writes the action with its [source] and issues it. */
    private fun give(
        fields: ActionFields,
        level: UUID,
        source: (ActionRow) -> ActionRow,
    ): UUID {
        val me = actor()
        val checked = scenes.check(fields, level, null, problems(fields, me))
        val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
        val row = source(draft(checked, me, now))
        store.insert(row)
        lines.setContributors(row.id, checked.contributors, me, now)
        lines.entry(row.id, "DRAFTED", me, mapOf("source" to row.source.name), now)
        effects.drafted(row, checked.contributors)
        return issuing.issue(row.id, row.version).id
    }

    private fun problems(
        fields: ActionFields,
        me: UUID,
    ): List<FieldProblem> =
        listOfNotNull(
            FieldProblem("owner", "REQUIRED", "Choose who owns the action.").takeIf { fields.owner == null },
            FieldProblem("owner/kind", "PERSON_ONLY", "Choose a person.").takeIf { fields.owner?.kind == OwnerKind.POSITION },
            FieldProblem("dueDate", "REQUIRED", "Choose when it is due.").takeIf { fields.dueDate == null },
            FieldProblem("contributors", ORGANISER_NAMED, "You check this action, so you are not also among the people involved.")
                .takeIf { me in fields.contributors },
            FieldProblem("sourceNote", "SOURCE", "A source note is for a committee's direct action.").takeIf { fields.sourceNote != null },
        )

    /** The new action's row, its source still to be set. */
    private fun draft(
        checked: ActionFields,
        me: UUID,
        now: Instant,
    ) = ActionRow(
        id = ids.next(),
        forumId = null,
        organiserId = me,
        numberYear = null,
        sequence = null,
        reference = null,
        source = ActionSource.MEETING,
        meetingId = null,
        itemId = null,
        decisionId = null,
        decisionSeq = null,
        conditionIndex = null,
        sourceNote = null,
        sourceLabel = ActionReferences.A_MEMO,
        item = null,
        title = checked.title.orEmpty().trim(),
        description = checked.description?.takeIf { it.isNotBlank() },
        context = checked.context?.takeIf { it.isNotBlank() },
        classificationId = checkNotNull(checked.classificationId),
        owner = ActionOwner.person(checkNotNull(checked.owner?.userId)),
        holderUserId = null,
        ownerStep = null,
        priority = checked.priority,
        dueDate = checked.dueDate,
        originalDueDate = null,
        dueRevisions = 0,
        amberFrom = null,
        status = ActionStatus.DRAFT,
        workflowInstanceId = null,
        stepName = null,
        doneAt = null,
        closedAt = null,
        cancelKind = null,
        reopenCount = 0,
        createdBy = me,
        createdAt = now,
        issuedBy = null,
        issuedAt = null,
        version = 0,
    )

    companion object {
        const val NOT_A_PARTY = "NOT_A_PARTY"
        const val ORGANISER_NAMED = "ORGANISER_NAMED"
    }
}
