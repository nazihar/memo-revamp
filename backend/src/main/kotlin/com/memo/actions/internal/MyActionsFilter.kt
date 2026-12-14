package com.memo.actions.internal

import java.util.UUID

/**
 * The Inbox's Committee actions search and filters (design E11, "every tab has search and filters"): the words match the
 * action's reference (from its start) or its title, and the status is the [RagWord] the action shows today, from the
 * one rule ([RagRule]), so the filter and the row's chip agree.
 */
data class MyActionsFilter(
    val words: String? = null,
    val rags: Set<RagWord> = emptySet(),
)

/** The body of `POST /api/v1/me/actions/query`: the words stay out of the address (AGENTS.md §3.4). */
data class MyActionsQuery(
    val tab: MyActionsTab? = null,
    val forumId: UUID? = null,
    val rags: List<RagWord>? = null,
    val q: String? = null,
    val cursor: String? = null,
    val limit: Int? = null,
) {
    fun filter(): MyActionsFilter = MyActionsFilter(q, rags.orEmpty().toSet())

    companion object {
        const val MAX_WORDS = 200
    }
}
