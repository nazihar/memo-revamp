package com.memo.identity

import com.memo.common.context.ActorNames
import com.memo.common.events.TenantScopedEvent
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.IDENTITY_NAME_HISTORY
import com.memo.jooq.tables.references.IDENTITY_USER
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** What other modules show about a user (org holders, people picker). */
data class UserSummary(
    val id: UUID,
    val displayName: String,
    val email: String,
    val status: UserStatus,
)

/** A user was deactivated (ids only, ADR-0017); published inside the deactivating transaction. */
data class UserDeactivated(
    override val tenantId: UUID,
    val userId: UUID,
) : TenantScopedEvent

/** Batch reads of user summaries for other modules, one query per call. Inside a tenant transaction. */
@Component
class UserSummaries(
    private val tenantDsl: TenantDsl,
) : ActorNames {
    override fun names(users: Collection<UUID>): Map<UUID, String> = of(users).mapValues { it.value.displayName }

    override fun signInNames(users: Collection<UUID>): Map<UUID, String> = of(users).mapValues { it.value.email.substringBefore('@') }

    fun of(ids: Collection<UUID>): Map<UUID, UserSummary> {
        if (ids.isEmpty()) return emptyMap()
        return tenantDsl
            .current()
            .select(IDENTITY_USER.ID, IDENTITY_USER.DISPLAY_NAME, IDENTITY_USER.EMAIL, IDENTITY_USER.STATUS)
            .from(IDENTITY_USER)
            .where(IDENTITY_USER.ID.`in`(ids))
            .fetch { UserSummary(it.value1()!!, it.value2()!!, it.value3()!!, UserStatus.valueOf(it.value4()!!)) }
            .associateBy { it.id }
    }

    /**
     * The names [users] had at [at] (feature update 23): a corrected name shows from the correction on, so what was
     * approved before it keeps the name it was approved with.
     */
    fun namesAt(
        users: Collection<UUID>,
        at: Instant,
    ): Map<UUID, String> {
        if (users.isEmpty()) return emptyMap()
        val h = IDENTITY_NAME_HISTORY
        val before =
            tenantDsl
                .current()
                .select(h.USER_ID, h.DISPLAY_NAME)
                .distinctOn(h.USER_ID)
                .from(h)
                .where(h.USER_ID.`in`(users))
                .and(h.VALID_UNTIL.gt(at.atOffset(ZoneOffset.UTC)))
                .orderBy(h.USER_ID, h.VALID_UNTIL)
                .fetch { it.value1()!! to it.value2()!! }
                .toMap()
        return names(users) + before
    }

    fun of(id: UUID): UserSummary? = of(listOf(id))[id]

    /**
     * Users of any status (a deactivated leaver too) whose email is one of [emails], by email (E06 legacy import: people
     * are linked only by an explicit identifier). [emails] are normalised as accounts store them: trimmed, lower case.
     */
    fun byEmails(emails: Collection<String>): Map<String, UserSummary> =
        emails
            .toSet()
            .chunked(LOOKUP_CHUNK)
            .flatMap { chunk ->
                tenantDsl
                    .current()
                    .select(IDENTITY_USER.ID, IDENTITY_USER.DISPLAY_NAME, IDENTITY_USER.EMAIL, IDENTITY_USER.STATUS)
                    .from(IDENTITY_USER)
                    .where(IDENTITY_USER.EMAIL.`in`(chunk))
                    .fetch { UserSummary(it.value1()!!, it.value2()!!, it.value3()!!, UserStatus.valueOf(it.value4()!!)) }
            }.associateBy { it.email }

    /**
     * Active and invited users whose name has a word starting with [term], or whose email starts with it (people picker,
     * E04 research R14). [term] is already normalised (lower case, NFC); at most [limit] results, by name.
     */
    fun search(
        term: String,
        limit: Int,
    ): List<UserSummary> {
        val escaped = escapeLike(term)
        val name = DSL.lower(IDENTITY_USER.DISPLAY_NAME)
        return tenantDsl
            .current()
            .select(IDENTITY_USER.ID, IDENTITY_USER.DISPLAY_NAME, IDENTITY_USER.EMAIL, IDENTITY_USER.STATUS)
            .from(IDENTITY_USER)
            .where(IDENTITY_USER.STATUS.`in`(UserStatus.ACTIVE.name, UserStatus.INVITED.name))
            .and(
                name
                    .like("$escaped%", '\\')
                    .or(name.like("% $escaped%", '\\'))
                    .or(IDENTITY_USER.EMAIL.like("$escaped%", '\\')),
            ).orderBy(name, IDENTITY_USER.ID)
            .limit(limit)
            .fetch { UserSummary(it.value1()!!, it.value2()!!, it.value3()!!, UserStatus.valueOf(it.value4()!!)) }
    }

    /**
     * People of any status (someone who left too) with a word of their name starting with [word], any case: whose memos to
     * look among. At most [limit], and none when more match, since such a word says nothing about who.
     */
    fun named(
        word: String,
        limit: Int,
    ): Set<UUID> {
        val escaped = escapeLike(word.lowercase())
        val name = DSL.lower(IDENTITY_USER.DISPLAY_NAME)
        val found =
            tenantDsl
                .current()
                .select(IDENTITY_USER.ID)
                .from(IDENTITY_USER)
                .where(name.like("$escaped%", '\\').or(name.like("% $escaped%", '\\')))
                .limit(limit + 1)
                .fetch(IDENTITY_USER.ID)
                .filterNotNull()
        return if (found.size > limit) emptySet() else found.toSet()
    }
}

private fun escapeLike(text: String): String = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")

private const val LOOKUP_CHUNK = 1_000
