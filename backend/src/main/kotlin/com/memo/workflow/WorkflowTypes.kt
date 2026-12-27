package com.memo.workflow

import com.fasterxml.jackson.annotation.JsonIgnore
import java.util.UUID

/** Where a workflow instance is (ADR-0035). RUNNING while a round is open; RETURNED waits for the initiator. */
enum class InstanceStatus {
    RUNNING,
    RETURNED,
    APPROVED,
    REJECTED,
    WITHDRAWN,

    /** Stopped by an administrator with a reason (design E03 §4.4). */
    CANCELLED,
    ;

    val terminal: Boolean get() = this == APPROVED || this == REJECTED || this == WITHDRAWN || this == CANCELLED
}

/**
 * Everything that can happen to an instance; one `workflow_action` row each (ADR-0035, design E03 §4.4). ROUTE, NOTIFY,
 * ESCALATE_TO_FORUM and CARRY are recorded by the engine itself, after the action that led to them; an ESCALATE_TO_FORUM
 * with a task is an approver's own (ADR-0086).
 */
enum class ActionKind {
    SUBMIT,
    APPROVE,
    RETURN,
    REJECT,
    WITHDRAW,
    RESUBMIT,
    REASSIGN,
    RECOMMEND,
    ROUTE,
    NOTIFY,
    ESCALATE_TO_FORUM,
    SEND_BACK,
    FORWARD,
    DELEGATE,
    ASK,
    ANSWER,
    REFER,
    OPINION,
    RECALL,
    CANCEL,
    MIGRATE,
    CARRY,

    /** A candidate took a step shared by several people (design E04 §4.2); [RELEASE] gives it back. */
    CLAIM,
    RELEASE,

    /** The holder declared an interest and stood aside (SOD-4, design E04 §4.4). */
    RECUSE,

    /** The committee decided on, or declined, an item waiting at a forum step (ADR-0058). */
    FORUM_DECIDED,
    FORUM_DECLINED,

    /** An overdue task escalated by the workflow (design E05 §4.3). */
    ESCALATE,
}

/**
 * Why a task was created but cannot be acted on until a tenant admin reassigns it (design E01 §2, invariant 12): the holder
 * cannot act, or nobody was found for the step (`UNRESOLVED`, design E04 §4.1).
 */
enum class BlockedReason { NO_CLEARANCE, INACTIVE, UNRESOLVED }

/**
 * Why a person may not take an open task by reassignment (redesign E07 X3): they hold it already, they started the item,
 * they hold another step of the round, their account is not active, or they are not cleared for the item.
 */
enum class ReassignBlock { SAME_ASSIGNEE, INITIATOR_AS_APPROVER, ASSIGNEE_IN_ROUND, INACTIVE, NO_CLEARANCE }

/** How a task stopped being open, as published in [WorkflowTaskClosed]. */
enum class TaskClosure { COMPLETED, CANCELLED, REASSIGNED, TRANSFERRED }

/** The type of an item attribute that definition conditions may read (ADR-0039), as JSON names it. */
enum class AttributeType(
    val json: String,
) {
    STRING("string"),
    INT("int"),
    DOUBLE("double"),
    BOOL("bool"),
    TIMESTAMP("timestamp"),
    ;

    companion object {
        fun of(json: String): AttributeType = entries.first { it.json == json }
    }
}

/** How a group on an initiator's route decides: every member approves, or any one of them (design E04 §4.7). */
enum class GroupMode { ALL, ANY }

/**
 * One entry of an initiator's route (design E04 §4.7): a person ([userId]), a position ([positionId], its holder when
 * the entry is reached), a [group] of people and positions deciding together, or a committee ([forumKey]), whose decision
 * the item waits for (ADR-0086). Exactly one is set.
 */
data class RouteEntry(
    val userId: UUID? = null,
    val positionId: UUID? = null,
    val group: RouteGroup? = null,
    val forumKey: String? = null,
) {
    /** The people the entry names directly: the person, or the people in the group. */
    @get:JsonIgnore
    val people: List<UUID> get() = listOfNotNull(userId) + group?.members?.mapNotNull { it.userId }.orEmpty()

    /** The positions the entry names directly. */
    @get:JsonIgnore
    val positions: List<UUID> get() = listOfNotNull(positionId) + group?.members?.mapNotNull { it.positionId }.orEmpty()

    /** A person, a position, a committee, or a group of 2 or more people and positions (no groups or committees within). */
    @get:JsonIgnore
    val wellFormed: Boolean
        get() =
            listOfNotNull(userId, positionId, group, forumKey).size == 1 &&
                group?.let { g ->
                    g.members.size >= 2 &&
                        g.members.all { it.group == null && it.forumKey == null && listOfNotNull(it.userId, it.positionId).size == 1 }
                } !=
                false

    companion object {
        fun person(userId: UUID) = RouteEntry(userId = userId)

        fun forum(key: String) = RouteEntry(forumKey = key)
    }
}

data class RouteGroup(
    val mode: GroupMode,
    val members: List<RouteEntry>,
)

/** What a DoA group's member is (design E04 §3): a position's holder, or a role's holders in a unit. */
enum class DoaMemberKind { POSITION, ROLE }

/**
 * A member of a DoA group as the rule names it (design E05 §13, X6): the position or role ([id]) with its [title], the
 * one person it resolves to today ([holder]; null when vacant, or when a role has several holders or none), the people
 * it resolves to without the initiator, and whether the initiator's route reaches it ([onRoute]; false without a route).
 */
data class DoaPreviewMember(
    val kind: DoaMemberKind,
    val id: UUID,
    val title: String,
    val holder: UUID?,
    val people: List<UUID>,
    val onRoute: Boolean = false,
)

/**
 * One approval group as the DoA would apply it: [needed] approvals from [people] (design E04 §4.3), and the [members]
 * the rule names, in its order.
 */
data class DoaPreviewGroup(
    val needed: Int,
    val people: List<UUID>,
    val members: List<DoaPreviewMember> = emptyList(),
)

/**
 * Who the DoA would ask to approve an item (design E04 §4.3, §4.7): the version and the rule that matched (its
 * position, 0 first), and its groups in order; or why none applies ([reason] `NO_DOA` or `NO_RULE`).
 */
data class DoaPreview(
    val version: Int?,
    val rule: Int?,
    val ruleName: String?,
    val reason: String?,
    val groups: List<DoaPreviewGroup>,
)

/** A DoA group a route does not cover (design E04 §4.7): it reaches [covered] of the [needed] approvals among [people]. */
data class DoaShortfall(
    val group: Int,
    val needed: Int,
    val covered: Int,
    val people: List<UUID>,
)

/**
 * What a forum's decision does to an item waiting at its step (ADR-0058): APPROVED, APPROVED_WITH_CONDITIONS and NOTED
 * continue the route; REJECTED ends it rejected; RETURNED sends it back to its initiator.
 */
enum class ForumOutcome {
    APPROVED,
    APPROVED_WITH_CONDITIONS,
    NOTED,
    REJECTED,
    RETURNED,
}
