package com.memo.memo.internal

import com.memo.common.authz.Permission
import com.memo.common.authz.Policy
import com.memo.common.tenant.TenantDsl
import com.memo.identity.UserSummaries
import com.memo.jooq.tables.references.MEMO_LAST_SEEN
import com.memo.jooq.tables.references.MEMO_LINK
import com.memo.jooq.tables.references.MEMO_TYPE
import com.memo.memo.MemoOrigin
import com.memo.memo.MemoPick
import com.memo.memo.MemoPicks
import com.memo.memo.internal.legacy.LegacySearchSource
import org.jooq.Condition
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/** [MemoPicks] over `memo` under [MemoReadable]: one query each, and the authors' names. */
@Component
class MemoPickSource(
    private val tenantDsl: TenantDsl,
    private val readable: MemoReadable,
    private val users: UserSummaries,
    private val store: MemoStore,
    private val legacy: LegacySearchSource,
    private val policy: Policy,
) : MemoPicks {
    override fun recent(limit: Int): List<UUID> {
        val user = reader()
        return tenantDsl
            .current()
            .select(MEMO.ID)
            .from(MEMO_LAST_SEEN)
            .join(MEMO)
            .on(MEMO.TENANT_ID.eq(MEMO_LAST_SEEN.TENANT_ID), MEMO.ID.eq(MEMO_LAST_SEEN.MEMO_ID))
            .where(MEMO_LAST_SEEN.USER_ID.eq(user), finished(), readable.condition(user))
            .orderBy(MEMO_LAST_SEEN.SEEN_AT.desc(), MEMO.ID)
            .limit(limit)
            .fetch(MEMO.ID)
            .filterNotNull()
    }

    override fun matching(
        words: List<String>,
        limit: Int,
    ): List<UUID> {
        if (words.isEmpty()) return emptyList()
        val user = reader()
        val authors = words.associateWith { users.named(it, MAX_AUTHORS) }
        val every =
            words.map { word ->
                // jOOQ escapes `%`, `_` and its escape character in the value, so the words match as typed.
                MEMO.SUBJECT
                    .containsIgnoreCase(word)
                    .or(MEMO.REFERENCE.containsIgnoreCase(word))
                    .or(MEMO.INITIATOR_ID.`in`(authors.getValue(word)))
            }
        val mine =
            ids(
                MEMO.CLASSIFICATION_RANK
                    .le(policy.clearanceRank())
                    .and(readable.involved(user))
                    .and(DSL.and(every)),
                limit,
            )
        // Readers of whole units also find by the author, on the author's own index; their other words use the search index.
        val written = authors.values.reduce(Set<UUID>::intersect)
        val units = policy.holdsAnywhere(Permission.MEMO_READ_UNIT) && written.isNotEmpty()
        return if (units) (mine + ids(readable.condition(user).and(MEMO.INITIATOR_ID.`in`(written)), limit)).distinct() else mine
    }

    private fun ids(
        found: Condition,
        limit: Int,
    ): List<UUID> =
        tenantDsl
            .current()
            .select(MEMO.ID)
            .from(MEMO)
            .where(finished(), found)
            .orderBy(MEMO.UPDATED_AT.desc(), MEMO.ID)
            .limit(limit)
            .fetch(MEMO.ID)
            .filterNotNull()

    override fun views(memoIds: List<UUID>): List<MemoPick> {
        if (memoIds.isEmpty()) return emptyList()
        val rows =
            tenantDsl
                .current()
                .select(MEMO.ID, MEMO.REFERENCE, MEMO.SUBJECT, MEMO_TYPE.NAME, MEMO.INITIATOR_ID, MEMO.STATUS, MEMO.CREATED_AT, MEMO.ORIGIN)
                .from(MEMO)
                .join(MEMO_TYPE)
                .on(MEMO_TYPE.TENANT_ID.eq(MEMO.TENANT_ID), MEMO_TYPE.ID.eq(MEMO.MEMO_TYPE_ID))
                .where(MEMO.ID.`in`(memoIds), finished(), readable.condition(reader()))
                .fetch()
        val names = users.of(rows.mapNotNull { it.value5() }.toSet()).mapValues { it.value.displayName }
        val views =
            rows.associate { r ->
                val id = checkNotNull(r.value1())
                val old = if (r.value8() == MemoOrigin.IMPORTED.name) legacy.raised(id) else null
                id to
                    MemoPick(
                        memoId = id,
                        reference = r.value2(),
                        subject = checkNotNull(r.value3()),
                        typeName = checkNotNull(r.value4()),
                        authorName = r.value5()?.let(names::get) ?: old?.first,
                        status = checkNotNull(r.value6()),
                        createdAt = old?.second ?: checkNotNull(r.value7()).toInstant(),
                    )
            }
        return memoIds.distinct().mapNotNull(views::get)
    }

    override fun linkedFrom(memoId: UUID): Set<UUID> {
        store.visible(memoId, reader(), policy.clearanceRank()) ?: return emptySet()
        val targets =
            tenantDsl
                .current()
                .select(MEMO_LINK.TARGET_MEMO_ID)
                .from(MEMO_LINK)
                .where(MEMO_LINK.MEMO_ID.eq(memoId), MEMO_LINK.REMOVED_AT.isNull)
                .fetch(MEMO_LINK.TARGET_MEMO_ID)
        return targets.filterNotNull().toSet() + memoId
    }

    private fun finished(): Condition = MEMO.STATUS.notIn(MemoStatus.DRAFT.name, MemoStatus.DISCARDED.name)

    private fun reader(): UUID = checkNotNull(actorOrNull()) { "memos are found for a signed-in user" }

    private companion object {
        /** The most people one word may name; more common words find memos by their number and subject. */
        const val MAX_AUTHORS = 50
    }
}
