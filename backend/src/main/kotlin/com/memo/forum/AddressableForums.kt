package com.memo.forum

import com.memo.forum.internal.ClearedForums
import com.memo.forum.internal.ForumStore
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The committees anyone may turn to (ADR-0086): the active ones within the signed-in person's clearance, whether or not
 * they sit on them. For modules that let a person ask something of a committee. Inside a tenant transaction.
 */
@Component
class AddressableForums(
    private val store: ForumStore,
    private val cleared: ClearedForums,
) {
    fun find(id: UUID): ForumRef? = store.find(id)?.takeIf { it.status == ForumStatus.ACTIVE && cleared.check()(it) }?.ref()
}
