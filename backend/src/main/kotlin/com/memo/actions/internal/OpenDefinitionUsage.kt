package com.memo.actions.internal

import com.memo.workflow.WorkflowDefinitionUsage
import org.springframework.stereotype.Component

/** The definition of actions without a committee cannot be retired: no such action could be given otherwise. */
@Component
class OpenDefinitionUsage : WorkflowDefinitionUsage {
    override fun inUse(definitionKey: String): Boolean = definitionKey == OPEN_DEFINITION
}
