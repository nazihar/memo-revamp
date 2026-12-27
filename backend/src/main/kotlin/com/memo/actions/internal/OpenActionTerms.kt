package com.memo.actions.internal

import com.memo.forum.ActionsPolicy
import com.memo.forum.DueChange
import com.memo.forum.ForumPolicies

/**
 * An action without a committee: given at a meeting without one, or from a memo. Whoever gave it, its organiser, has the
 * part a committee's secretary has: they verify it, answer a request for a new date, change its owner and cancel it.
 */
val ActionRow.withoutCommittee: Boolean get() = forumId == null

/**
 * The organiser of an action without a committee owns it, or holds the owner's task: nobody else is there to check it, so
 * marking it as done closes it. Never true with a committee, where somebody else always verifies (ADR-0067).
 */
val ActionRow.selfGiven: Boolean get() = organiserId != null && organiserId in setOf(owner?.userId, holderUserId)

/** The rules an action follows today: its committee type's, or [openTerms] without a committee. */
fun ForumPolicies.termsOf(row: ActionRow): ActionsPolicy =
    row.forumId?.let { current(it)?.actions ?: ActionsPolicy() } ?: openTerms(row.selfGiven)

/**
 * The fixed rules of an action without a committee: the usual working days for the colours, no evidence asked for, and a
 * new date answered by the organiser, or changed directly by an owner who gave the action to themselves.
 */
fun openTerms(selfGiven: Boolean): ActionsPolicy =
    ActionsPolicy(
        dueChange = if (selfGiven) DueChange.OWNER_WITH_REASON else DueChange.SECRETARY_AGREES,
        definitionKey = OPEN_DEFINITION,
    )

/** The built-in definition of actions without a committee. */
const val OPEN_DEFINITION = ActionsPolicy.ORGANISER_DEFINITION
