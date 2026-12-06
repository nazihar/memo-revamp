package com.memo.platform

import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantStatus
import com.memo.tenancy.TenantSummary
import org.springframework.stereotype.Service

/** What the console's list asks for: a name or slug, a status, whether the tenant has an administrator. */
data class TenantListFilter(
    val query: String? = null,
    val status: TenantStatus? = null,
    val hasAdmin: Boolean? = null,
)

/** One row of the console's list: the registry entry and whether the tenant has an administrator. */
data class ListedTenant(
    val tenant: TenantSummary,
    val hasAdmin: Boolean,
)

/** A page of the list; [nextCursor] is the slug to continue after, null at the end. */
data class TenantListPage(
    val items: List<ListedTenant>,
    val nextCursor: String?,
)

/**
 * The operator console's list of tenants (design E08 §5, E08-a). The query and status filter in SQL over the registry;
 * whether a tenant has an administrator can only be seen from inside it, so it is checked per listed tenant through
 * [TenantProvisioning] (ADR-0031). With an administrator filter the registry is walked in slug order until the page is
 * full or [MAX_CHECKED] tenants have been checked, and the cursor says where it stopped: the page may be short.
 */
@Service
class PlatformTenantList(
    private val registry: TenantRegistry,
    private val provisioning: TenantProvisioning,
) {
    fun page(
        afterSlug: String?,
        filter: TenantListFilter,
        limit: Int,
    ): TenantListPage = filter.hasAdmin?.let { scan(afterSlug, filter, it, limit) } ?: plain(afterSlug, filter, limit)

    private fun plain(
        afterSlug: String?,
        filter: TenantListFilter,
        limit: Int,
    ): TenantListPage {
        val rows = registry.page(afterSlug, filter.query, limit + 1, filter.status)
        val shown = rows.take(limit)
        val presence = provisioning.adminPresence(shown.map { it.id })
        return TenantListPage(
            shown.map { ListedTenant(it, presence.getValue(it.id)) },
            shown.lastOrNull()?.slug?.takeIf { rows.size > limit },
        )
    }

    /**
     * Walks the registry in slug order in chunks: each chunk is checked at once ([TenantProvisioning.adminPresence]), and
     * is about as large as the matches still wanted, at least [MIN_CHUNK]. The cursor is the last tenant consumed: past
     * the page's last match when the page fills, else the end of the chunk.
     */
    private fun scan(
        afterSlug: String?,
        filter: TenantListFilter,
        wanted: Boolean,
        limit: Int,
    ): TenantListPage {
        val items = mutableListOf<ListedTenant>()
        var cursor = afterSlug
        var consumed = 0
        var more = true
        while (more && items.size < limit && consumed < MAX_CHECKED) {
            val size = minOf(BATCH, MAX_CHECKED - consumed, maxOf(limit - items.size, MIN_CHUNK))
            val rows = registry.page(cursor, filter.query, size + 1, filter.status)
            val chunk = rows.take(size)
            val presence = provisioning.adminPresence(chunk.map { it.id })
            val taken = chunk.filter { presence.getValue(it.id) == wanted }.take(limit - items.size)
            items += taken.map { ListedTenant(it, wanted) }
            val used = if (items.size == limit) chunk.indexOf(taken.last()) + 1 else chunk.size
            consumed += used
            chunk.getOrNull(used - 1)?.let { cursor = it.slug }
            more = used < chunk.size || rows.size > size
        }
        return TenantListPage(items, cursor.takeIf { more })
    }

    companion object {
        /** Tenants checked at most per request with an administrator filter (design E08 §7). */
        const val MAX_CHECKED = 500
        private const val BATCH = 100
        private const val MIN_CHUNK = 16
    }
}
