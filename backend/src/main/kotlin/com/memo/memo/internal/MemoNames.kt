package com.memo.memo.internal

import com.memo.identity.UserSummaries
import java.util.UUID

/**
 * The names of [people] as [memo] shows them: today's while it is on its way, and the ones they had when it was approved
 * from then on, so a corrected name (feature update 23) never rewrites an approval.
 */
internal fun UserSummaries.namesOn(
    memo: Memo,
    people: Collection<UUID>,
): Map<UUID, String> = memo.approvedAt?.let { namesAt(people, it) } ?: names(people)
