package com.memo.workflow

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.workflow.engine.AskForum
import com.memo.workflow.engine.ForumDecided
import com.memo.workflow.engine.ForumDeclined
import com.memo.workflow.internal.TaskQueryStore
import com.memo.workflow.internal.WorkflowRunner
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Items waiting for a forum (ADR-0058): the forum module resumes them with the forum's decision, recorded by the signed-in
 * forum officer, after its own checks; other modules ask which forum an item waits on. There is no workflow endpoint for
 * these. Inside the caller's tenant transaction.
 */
@Service
class WorkflowForums(
    private val runner: WorkflowRunner,
    private val tasks: TaskQueryStore,
    private val targets: List<EscalationTargets>,
) {
    /**
     * The forum each of [subjectIds] waits on, named by the forum module; a forum it no longer lists keeps its key as its
     * name. Subjects that wait on none are absent.
     */
    fun waitingOn(
        subjectType: String,
        subjectIds: Collection<UUID>,
    ): Map<UUID, EscalationTarget> {
        val keys = tasks.waitingForums(subjectType, subjectIds)
        if (keys.isEmpty()) return emptyMap()
        val known = targets.flatMap { it.list() }.associateBy { it.key }
        return keys.mapValues { (_, key) -> known[key] ?: EscalationTarget(key, key, key) }
    }

    /**
     * The holder of the approval [taskId], whose turn it is, asks [forumKey] to decide [question] first (ADR-0086): the item
     * waits for the forum, and comes back to the same people when it has approved.
     */
    fun ask(
        taskId: UUID,
        forumKey: String,
        question: String,
    ): WorkflowView = runner.onTask(taskId, signedIn()) { actor -> AskForum(actor, taskId, forumKey, question) }

    /** Which of [keys] the signed-in person may put on a route: active forums within their clearance; all without the forum module. */
    fun choosable(keys: Set<String>): Set<String> =
        if (targets.isEmpty() || keys.isEmpty()) keys else targets.flatMap { it.choosable(keys) }.toSet()

    /** The names of the forums escalation steps may name, by key (ADR-0056); empty without the forum module. */
    fun forumNames(): Map<String, String> = forums().associate { it.key to it.name }

    /** The names of the forums on [route], by key; reads nothing for a route without one. */
    fun namesOn(route: List<RouteEntry>): Map<String, String> = if (route.all { it.forumKey == null }) emptyMap() else forumNames()

    /** The active forums, by name; empty without the forum module. */
    fun forums(): List<EscalationTarget> = targets.flatMap { it.list() }

    /**
     * The forum decided on the item waiting at its step [stepId]. [details] go on the FORUM_DECIDED action beside its own
     * keys, for example the resolution number and the decision that the note sheet links (ADR-0065).
     */
    fun decided(
        instanceId: UUID,
        stepId: UUID,
        outcome: ForumOutcome,
        remark: String?,
        details: Map<String, Any?> = emptyMap(),
    ): WorkflowView = runner.onInstance(instanceId, signedIn()) { actor -> ForumDecided(actor, stepId, outcome, remark, details) }

    /** The forum will not consider the item waiting at [stepId]: back to its initiator with [reason]. */
    fun declined(
        instanceId: UUID,
        stepId: UUID,
        reason: String,
    ): WorkflowView = runner.onInstance(instanceId, signedIn()) { actor -> ForumDeclined(actor, stepId, reason) }

    private fun signedIn(): Actor.User =
        ActorContext.current().actor as? Actor.User ?: throw IllegalStateException("a forum is asked, and decides, by a signed-in user")
}
