package com.memo.forum.internal

import com.memo.common.tenant.TenantDsl
import com.memo.forum.BookPolicy
import com.memo.jooq.tables.references.FORUM
import com.memo.jooq.tables.references.FORUM_TYPE_VERSION
import org.springframework.stereotype.Repository
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/** The book policy of a committee's type version in one statement (Phase 5 E03 T2): the members' `mine` reads it on every ask. */
@Repository
class BookPolicyStore(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
) {
    /** Version [number] of [forumId]'s type: its `book`, the defaults when it has none, null when there is no such forum or version. */
    fun of(
        forumId: UUID,
        number: Int,
    ): BookPolicy? =
        tenantDsl
            .current()
            .select(FORUM_TYPE_VERSION.BOOK)
            .from(FORUM_TYPE_VERSION)
            .join(FORUM)
            .on(FORUM.FORUM_TYPE_ID.eq(FORUM_TYPE_VERSION.FORUM_TYPE_ID))
            .where(FORUM.ID.eq(forumId), FORUM_TYPE_VERSION.NUMBER.eq(number))
            .fetchOne { record -> record.value1()?.let { json.readValue(it.data(), BookPolicy::class.java) } ?: BookPolicy() }
}
