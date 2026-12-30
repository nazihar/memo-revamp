package com.memo.app.memos

import com.memo.app.Route
import com.memo.core.memos.Decision
import com.memo.core.memos.DecisionKind

/** What a person can do from a memo's page. */
class MemoActions(
    val open: (Route) -> Unit,
    val decide: (DecisionKind) -> Unit,
    val again: (Decision) -> Unit,
    /** Takes a task that others can act on too; false gives it back. */
    val claim: (Boolean) -> Unit,
    val reload: () -> Unit,
    val web: () -> Unit,
)
