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
    val origin: ActionOrigin? = null,
)

/** Where an action without a committee came from, as "Where from" offers it beside the committees. */
enum class ActionOrigin { MEETING, MEMO }

/** The body of `POST /api/v1/me/actions/query`: the words stay out of the address (AGENTS.md §3.4). */
data class MyActionsQuery(
    val tab: MyActionsTab? = null,
    /**
     * The Inbox's one table (2026-12-15, the `InboxActions` board): the parts listed together, each row saying which is
     * the reader's ([MyActionsResponse.parts]). Takes the place of [tab] when given.
     */
    val parts: List<MyActionsTab>? = null,
    /** Due first (the default) or the latest update first. */
    val sort: MyActionsSort? = null,
    val forumId: UUID? = null,
    /** Only actions without a committee: those given at a meeting, or from a memo. */
    val origin: ActionOrigin? = null,
    val rags: List<RagWord>? = null,
    val q: String? = null,
    val cursor: String? = null,
    val limit: Int? = null,
) {
    fun filter(): MyActionsFilter = MyActionsFilter(q, rags.orEmpty().toSet(), origin)

    companion object {
        const val MAX_WORDS = 200
    }
}
