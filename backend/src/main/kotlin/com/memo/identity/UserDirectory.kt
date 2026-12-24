package com.memo.identity

import com.memo.common.authz.AccessAdministration
import com.memo.common.authz.RoleHolders
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.IDENTITY_MFA
import com.memo.jooq.tables.references.IDENTITY_USER
import org.jooq.Condition
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.Base64
import java.util.UUID

/** One row of the admin user list. */
data class UserListItem(
    val id: UUID,
    val email: String,
    val displayName: String,
    val status: UserStatus,
    val tenantAdmin: Boolean,
    val mfaEnrolled: Boolean,
    val lastLoginAt: Instant?,
    val version: Long,
)

/** Which accounts the list shows; every part narrows it further. */
data class UserFilter(
    val status: UserStatus? = null,
    /** The start of a word of the name, or of the email address. */
    val query: String? = null,
    /** Holders of this role, for the whole organisation or a unit of it. */
    val roleId: UUID? = null,
    /** With two-step sign-in set up, or without it. */
    val mfaEnrolled: Boolean? = null,
)

data class UserPage(
    val items: List<UserListItem>,
    /** Opaque; pass back as `cursor` for the next page, null at the end. */
    val nextCursor: String?,
    /** How many accounts match, on the first page only. */
    val total: Int? = null,
)

/**
 * The tenant's accounts for administration (design E03 §3): keyset pagination on `(lower(display_name), id)`, served by
 * the `(tenant_id, lower(display_name), id)` index, so page cost does not grow with the offset. Inside a tenant transaction.
 */
@Component
class UserDirectory(
    private val tenantDsl: TenantDsl,
    private val access: AccessAdministration,
    private val roleHolders: RoleHolders,
) {
    fun page(
        cursor: String?,
        filter: UserFilter,
        limit: Int = DEFAULT_LIMIT,
    ): UserPage {
        val size = limit.coerceIn(1, MAX_LIMIT)
        val sortName = DSL.lower(IDENTITY_USER.DISPLAY_NAME)
        val after = cursor?.let { decode(it) }
        val matching = conditions(filter)
        val rows =
            tenantDsl
                .current()
                .select(
                    IDENTITY_USER.ID,
                    IDENTITY_USER.EMAIL,
                    IDENTITY_USER.DISPLAY_NAME,
                    IDENTITY_USER.STATUS,
                    IDENTITY_USER.LAST_LOGIN_AT,
                    IDENTITY_USER.VERSION,
                    sortName.`as`("sort_name"),
                    DSL.field(enrolled()).`as`("mfa_enrolled"),
                ).from(IDENTITY_USER)
                .where(matching)
                .and(
                    after?.let { DSL.row(sortName, IDENTITY_USER.ID).gt(DSL.row(DSL.value(it.first), DSL.value(it.second))) }
                        ?: DSL.noCondition(),
                ).orderBy(sortName, IDENTITY_USER.ID)
                .limit(size + 1)
                .fetch()
        val page = rows.take(size)
        val admins = access.tenantAdmins(page.map { it.get(IDENTITY_USER.ID)!! })
        val items = page.map { item(it, admins) }
        val next =
            if (rows.size >
                size
            ) {
                rows[size - 1].let { encode(it.get("sort_name", String::class.java)!!, it.get(IDENTITY_USER.ID)!!) }
            } else {
                null
            }
        val total =
            when {
                cursor != null -> null
                next == null -> items.size
                else -> tenantDsl.current().fetchCount(IDENTITY_USER, DSL.and(matching))
            }
        return UserPage(items, next, total)
    }

    private fun conditions(filter: UserFilter): List<Condition> {
        val name = DSL.lower(IDENTITY_USER.DISPLAY_NAME)
        val start =
            filter.query
                ?.trim()
                ?.lowercase()
                ?.takeIf { it.isNotEmpty() }
                ?.let { escapeLike(it) + "%" }
        return listOfNotNull(
            filter.status?.let { IDENTITY_USER.STATUS.eq(it.name) },
            start?.let { name.like(it, '\\').or(name.like("% $it", '\\')).or(IDENTITY_USER.EMAIL.like(it, '\\')) },
            filter.roleId?.let { IDENTITY_USER.ID.`in`(roleHolders.anywhere(it)) },
            filter.mfaEnrolled?.let { if (it) enrolled() else DSL.not(enrolled()) },
        )
    }

    /** Whether the account has an authenticator set up. */
    private fun enrolled(): Condition =
        DSL.exists(
            DSL
                .selectOne()
                .from(IDENTITY_MFA)
                .where(IDENTITY_MFA.USER_ID.eq(IDENTITY_USER.ID))
                .and(IDENTITY_MFA.SECRET_ENC.isNotNull),
        )

    /** How many accounts the tenant has in each status (redesign E07-d); statuses with none are 0. One grouped count. */
    fun counts(): Map<UserStatus, Int> {
        val found =
            tenantDsl
                .current()
                .select(IDENTITY_USER.STATUS, DSL.count())
                .from(IDENTITY_USER)
                .groupBy(IDENTITY_USER.STATUS)
                .fetch()
                .associate { UserStatus.valueOf(checkNotNull(it.value1())) to it.value2() }
        return UserStatus.entries.associateWith { found[it] ?: 0 }
    }

    private fun item(
        row: org.jooq.Record,
        admins: Set<UUID>,
    ): UserListItem =
        UserListItem(
            id = row.get(IDENTITY_USER.ID)!!,
            email = row.get(IDENTITY_USER.EMAIL)!!,
            displayName = row.get(IDENTITY_USER.DISPLAY_NAME)!!,
            status = UserStatus.valueOf(row.get(IDENTITY_USER.STATUS)!!),
            tenantAdmin = row.get(IDENTITY_USER.ID) in admins,
            mfaEnrolled = row.get("mfa_enrolled", Boolean::class.java) ?: false,
            lastLoginAt = row.get(IDENTITY_USER.LAST_LOGIN_AT)?.toInstant(),
            version = row.get(IDENTITY_USER.VERSION)!!,
        )

    private fun encode(
        name: String,
        id: UUID,
    ): String = Base64.getUrlEncoder().withoutPadding().encodeToString("$id\u0000$name".toByteArray(Charsets.UTF_8))

    private fun decode(cursor: String): Pair<String, UUID> {
        val text = runCatching { String(Base64.getUrlDecoder().decode(cursor), Charsets.UTF_8) }.getOrNull()
        val id = text?.substringBefore('\u0000')?.let { runCatching { UUID.fromString(it) }.getOrNull() }
        require(text != null && id != null && '\u0000' in text) { "invalid cursor" }
        return text.substringAfter('\u0000') to id
    }

    private fun escapeLike(text: String) = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")

    private companion object {
        const val DEFAULT_LIMIT = 50
        const val MAX_LIMIT = 100
    }
}
