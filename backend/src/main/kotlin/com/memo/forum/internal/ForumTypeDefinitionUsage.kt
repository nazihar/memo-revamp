package com.memo.forum.internal

import com.memo.forum.ActionsPolicy
import com.memo.workflow.DefinitionChoice
import com.memo.workflow.WorkflowDefinitionUsage
import com.memo.workflow.WorkflowDefinitions
import org.springframework.stereotype.Component

/**
 * A workflow definition a committee type's actions policy names (design E07 §1.13), in its published version or the one
 * being written or reviewed, cannot be retired: actions issued for the committee could not start otherwise. Inside the
 * caller's tenant transaction.
 */
@Component
class ForumTypeDefinitionUsage(
    private val versions: ForumTypeVersionStore,
) : WorkflowDefinitionUsage {
    override fun inUse(definitionKey: String): Boolean = versions.current().any { it.settings.actions.definitionKey == definitionKey }
}

/**
 * What a committee type's actions may run on: the published definitions of action items but the one of actions without a
 * committee (ADR-0087), whose steps nobody of a committee holds.
 */
internal fun WorkflowDefinitions.forCommitteeActions(): List<DefinitionChoice> =
    bound(ActionsPolicy.SUBJECT).filterNot { it.key == ActionsPolicy.ORGANISER_DEFINITION }
