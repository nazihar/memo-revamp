package com.memo.workflow

import com.memo.common.events.TenantScopedEvent
import io.swagger.v3.oas.annotations.media.Schema
import java.time.Instant
import java.util.UUID

/** When the steps on a subject are due, beyond what their definition says; part of [WorkflowSubject]. */
interface SubjectTimes {
    /**
     * When the task of the step [nodeId] on [subjectId] is due, for steps whose SLA is `from: "subject"` (ADR-0068);
     * null means no due time and no timers. Read when the step activates and on [Workflows.redue].
     */
    fun dueAt(
        subjectId: UUID,
        nodeId: String,
    ): Instant? = null

    /**
     * The working days a step on [subjectId] has when its definition sets no SLA (owner's update 25); a step's own SLA
     * always wins. Its holder is reminded one working day before (limits of two days or more) and again one and three
     * working days after. Asked at every action, so it must stay the same for as long as the item runs. The default, null:
     * such steps have no due time and no timers.
     */
    fun defaultStepDays(subjectId: UUID): Int? = null
}

/**
 * What the engine cannot know about the thing it routes (ADR-0034), implemented by the owning module once per subject
 * type and registered as a Spring bean (for example the memo in E01). Every call runs inside the action's tenant
 * transaction.
 */
@Suppress("TooManyFunctions") // The engine's one question list to a subject; all but three have a default.
interface WorkflowSubject : SubjectTimes {
    /** Stable key, for example `memo`: lower case, dots and dashes. */
    val type: String

    /** Which of [users] may not hold a task on [subjectId] now, and why (inactive account, clearance); absent means they may. */
    fun ineligible(
        subjectId: UUID,
        users: Collection<UUID>,
    ): Map<UUID, BlockedReason>

    /**
     * What the action applies to, bound to the action row and to the round it starts (ids and hashes only, at most 4 KiB as
     * JSON): for memos, the document version and its SHA-256 (ADR-0036).
     */
    fun snapshot(subjectId: UUID): Map<String, Any?>

    /**
     * Which of [users] could not hold a task on an item of this type with these [attributes] values, and why: the
     * simulation's twin of [ineligible], with no item (design E06 §4). The default: everyone may.
     */
    fun ineligibleAt(
        attributes: Map<String, Any?>,
        users: Collection<UUID>,
    ): Map<UUID, BlockedReason> = emptyMap()

    /**
     * The item attributes definition conditions and DoA rules may read for this subject type (ADR-0039), by name. Read
     * inside the tenant transaction each time: they may depend on the tenant's configuration (memo-type fields, ADR-0043).
     */
    val attributes: Map<String, AttributeType> get() = emptyMap()

    /** The current values of [attributes] for [subjectId]; a missing value sends a condition to its branch's `otherwise`. */
    fun attributeValues(subjectId: UUID): Map<String, Any?> = emptyMap()

    /**
     * The people with a declared interest in [subjectId] (a beneficiary, a related party, an approver who stood aside):
     * never candidates for its steps (SOD-4, design E04 §4.4).
     */
    fun interested(subjectId: UUID): Set<UUID> = emptySet()

    /**
     * The items an administrator's search finds: [words] in the title or at the start of the reference, of one of [kinds]
     * (any when empty). A title and a kind match only up to [clearanceRank], as lists show them ([SubjectSummary]); a
     * reference always does. Null when this type has nothing to search by.
     */
    fun search(
        words: String?,
        kinds: Collection<UUID>,
        clearanceRank: Int,
    ): SubjectFilter? = null

    /**
     * The items only their own people deal with (an action without a committee, ADR-0087): administrators and overseers
     * neither see their tasks nor hand them to someone else, and a substitution does not reach them. Null when there are
     * none of this type.
     */
    val privateItems: SubjectFilter? get() = null

    /** The kinds of item a tenant tells apart, by id (a memo's types), for filters and conditions; empty when there are none. */
    fun kinds(): Map<UUID, String> = emptyMap()

    /** What lists show of [subjectIds], in one query per page (absent ids are shown as unknown). */
    fun summaries(subjectIds: Collection<UUID>): Map<UUID, SubjectSummary> = emptyMap()

    /**
     * Called before the instance row is locked, for every action: a subject that keeps its own rows locks them here, so
     * every action takes the subject's lock before the instance's and two actions cannot deadlock.
     */
    fun lock(subjectId: UUID) {}

    /** Called before an accepted action is written; throw to veto it (the whole action rolls back). */
    fun beforeAction(
        subjectId: UUID,
        kind: ActionKind,
    ) {}

    /**
     * The names of the people this subject names per item (ADR-0068), for `{"kind": "subject", "slot": …}` assignees in
     * definitions bound to it: for example `owner` or `verifier`. The validator refuses other names (`UNKNOWN_SLOT`).
     */
    val slots: Set<String> get() = emptySet()

    /**
     * Who [slot] names on [subjectId] now, asked when a step on it activates and whenever it resolves again. Several
     * holders make a pool, as a role does (claims and release); empty means nobody (the step's `fallback`, else a task
     * for an administrator). Inside the action's tenant transaction.
     */
    fun slot(
        subjectId: UUID,
        slot: String,
    ): List<SlotHolder> = emptyList()

    /**
     * This subject's own rules for definitions bound to it (ADR-0068), checked at submit and publish beside the engine's.
     * The default: none.
     */
    fun checkDefinition(definition: SubjectDefinition): List<DefinitionProblem> = emptyList()

    /**
     * When true, the initiator is not left out of this subject's steps (SOD-1, ADR-0068): they may hold its tasks, be
     * reassigned or forwarded one, and act as a substitute. SOD-2 and SOD-4 still apply. The default: false.
     */
    val initiatorTakesPart: Boolean get() = false

    /**
     * The definitions every tenant gets for this subject type (ADR-0067), seeded when missing as a published version 1 and
     * then the tenant's to change. The default: none.
     */
    val seededDefinitions: List<SeededDefinition> get() = emptyList()

    /**
     * When true, an item of this type may run again after its instance ended (ADR-0068 amendment, E07 T4: a reopened
     * action): [Workflows.start] then starts its next run, a new instance, and every read by subject follows the newest
     * run. Only one run is open at a time. The default, false, keeps one instance per item for its whole life (design E01
     * §2, invariant 1).
     */
    val runsAgain: Boolean get() = false
}

/** Where an instance is now, returned by every [Workflows] call. */
data class WorkflowView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val instanceId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subjectType: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subjectId: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: InstanceStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val currentAssignees: List<UUID>,
    /** The open task, while the instance runs (one at a time in sequential rounds). */
    val openTaskId: UUID?,
    /** Set while the open task waits for reassignment (invariant 12). */
    val openTaskBlocked: BlockedReason?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val version: Long,
    /** The initiator may still recall it: nobody has acted in this round yet (design E03 §4.4). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val recallable: Boolean = false,
)

/** A subject as lists show it; [classificationRank] decides whether a reader may see the [title] (design E01 §5). */
data class SubjectSummary(
    /** Null until the memo is numbered (ADR-0044). */
    val reference: String?,
    val title: String,
    val classificationRank: Int,
    /** The kind of item in the subject's own words (a memo's type name); null when the subject has none. */
    val typeName: String? = null,
)

/** What an instance routes: the subject's type and id. */
data class SubjectRef(
    val type: String,
    val id: UUID,
)

/** The engine refused the command; [reason] is the engine's refusal name (the web layer maps it to a Problem type). */
class WorkflowRefusedException(
    val reason: String,
) : RuntimeException("Workflow action refused: $reason")

/** An action was taken on an instance (ids only, ADR-0017); subjects update their own state from it in the same transaction. */
data class WorkflowActionTaken(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val actionId: UUID,
    val kind: ActionKind,
    val round: Int,
    val status: InstanceStatus,
) : TenantScopedEvent

/** A task was created; [blocked] set means it waits for a tenant admin to reassign it. */
data class WorkflowTaskCreated(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val taskId: UUID,
    /** Null for a step nobody was found for (blocked `UNRESOLVED`, design E04 §4.1). */
    val assigneeId: UUID?,
    val blocked: BlockedReason?,
    /** The action that created it: SUBMIT, APPROVE (next step), RESUBMIT or REASSIGN. */
    val action: ActionKind,
    /** The definition step the task is on (ADR-0068), so subjects need no query; null only for events made elsewhere. */
    val nodeId: String? = null,
) : TenantScopedEvent

/** A task was completed, cancelled or reassigned away from [assigneeId]. */
data class WorkflowTaskClosed(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val taskId: UUID,
    val assigneeId: UUID?,
    val closure: TaskClosure,
    /** The action that closed it. */
    val action: ActionKind,
) : TenantScopedEvent

/**
 * A notify step was passed (design E03 §2): the subject's module tells [recipientId] with the definition's [messageKey].
 * One event per recipient, so events carry ids only (ADR-0017).
 */
data class WorkflowNotifyRequested(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val stepId: String,
    val recipientId: UUID,
    val messageKey: String,
) : TenantScopedEvent

/**
 * An escalate-to-forum step was reached ([stepId] is its definition id); the forum module queues a submission for
 * [forumKey] in the same transaction (ADR-0059). [waitingStepId] is the step the item now waits at (ADR-0058); null when
 * the step passes through ("for information").
 */
data class WorkflowEscalatedToForum(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val stepId: String,
    val forumKey: String,
    val waitingStepId: UUID? = null,
    /** Who raised the item: the submission's author (ADR-0059). */
    val initiatorId: UUID? = null,
    /** The approver who asked the forum to decide before they do (ADR-0086). What they asked is no part of an event. */
    val askedBy: UUID? = null,
) : TenantScopedEvent

/** A step that holds tasks was completed (design E03 §1): its decision is made and the walk went on. */
data class WorkflowStepCompleted(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val stepId: UUID,
    /** The definition step it came from. */
    val nodeId: String,
    val round: Int,
) : TenantScopedEvent

/** The instance ended for good: approved, rejected, withdrawn or cancelled (design E03 §1). */
data class WorkflowInstanceEnded(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val status: InstanceStatus,
) : TenantScopedEvent

/**
 * A task was escalated because it waited too long (design E03 §1): [recipientId] is told about [taskId]. Defined in E03
 * so consumers can be written against it; E05 publishes it.
 */
data class WorkflowEscalated(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val taskId: UUID,
    val recipientId: UUID,
) : TenantScopedEvent

/**
 * A timer of an open decision task fired (design E05 §4.3): a reminder before the due time (`REMIND_BEFORE`), the task
 * became overdue (`DUE`), or a reminder after it (`REMIND_AFTER`, [ordinal] counting them). Subjects tell the holder;
 * escalations are the workflow's own. Ids only.
 */
data class WorkflowTimerFired(
    override val tenantId: UUID,
    val instanceId: UUID,
    val subjectType: String,
    val subjectId: UUID,
    val taskId: UUID,
    /** Null for a task nobody holds yet. */
    val assigneeId: UUID?,
    val kind: TimerKind,
    val ordinal: Int,
) : TenantScopedEvent

/** What a timer is for (design E05 §4.2). */
enum class TimerKind { REMIND_BEFORE, DUE, REMIND_AFTER, ESCALATE }
