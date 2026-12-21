package com.memo.minutes

import java.util.UUID

/**
 * The E05 hook in decisions (Phase 5 E05 design §2): while an electronic vote on an item is open (or waits for the chair's
 * casting vote), its decision is not recorded by hand (409 `VOTE_OPEN`); the vote writes it. The voting module implements
 * it; without it no item has an open vote.
 */
interface OpenVotes {
    /** Those of [itemIds] with a vote open or waiting for the chair's casting vote. */
    fun openOn(itemIds: Collection<UUID>): Set<UUID>
}

/** No vote is open: the rule before E05. Not a bean; the minutes module falls back on it when no module provides one. */
object NoOpenVotes : OpenVotes {
    override fun openOn(itemIds: Collection<UUID>): Set<UUID> = emptySet()
}
