package com.memo.notification.internal

import com.memo.common.authz.SignedIn
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.tenant.TenantTransactions
import com.memo.jooq.tables.references.NOTIFICATION_ITEM
import com.memo.notification.NotificationCategory
import com.memo.notification.NotificationChannel
import com.memo.notification.NotificationContext
import com.memo.notification.NotificationsChanged
import com.memo.notification.internal.push.PushStore
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.Parameter
import io.swagger.v3.oas.annotations.media.ArraySchema
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.jooq.Condition
import org.jooq.impl.DSL
import org.springframework.context.ApplicationEventPublisher
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.time.Clock
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID

data class NotificationView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val kind: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val category: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val params: Map<String, String>,
    val link: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val createdAt: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val read: Boolean,
    @field:Schema(
        description =
            "The second line (ADR-0074): what the reader may read now of the notice's object, worked out when the list is " +
                "read. Absent when nothing is readable (old notices, access taken away, a recused reader)",
    )
    val context: NotificationContext? = null,
)

data class NotificationPage(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<NotificationView>,
    /** Pass as `cursor` for older items; null at the end. */
    val nextCursor: String?,
)

data class UnreadCount(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val count: Int,
)

data class PreferenceView(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val category: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val channel: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val enabled: Boolean,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mandatory: Boolean,
)

data class PreferenceChange(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val category: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val channel: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val enabled: Boolean,
)

/** Which of the user's notifications a page lists (E06-a): unread only, and some categories (none: every category). */
internal data class NotificationFilter(
    val unreadOnly: Boolean = false,
    val categories: Set<NotificationCategory> = emptySet(),
) {
    companion object {
        /** The filter from the query: [categories] must each be a [NotificationCategory] name, else 400. */
        fun of(
            unread: Boolean?,
            categories: List<String>?,
        ): NotificationFilter {
            val parsed =
                categories.orEmpty().flatMap { it.split(',') }.map { it.trim() }.filter { it.isNotEmpty() }.map { name ->
                    NotificationCategory.entries.firstOrNull { it.name == name } ?: throw IllegalArgumentException("unknown category")
                }
            return NotificationFilter(unread == true, parsed.toSet())
        }
    }
}

/**
 * The signed-in user's own notifications (ADR-0030): every query is limited to the actor, on top of tenant RLS. Marking
 * read publishes [NotificationsChanged] when something was unread, so the user's other tabs are told (ADR-0079).
 */
@Component
internal class Inbox(
    private val tenantDsl: TenantDsl,
    private val json: JsonMapper,
    private val contexts: NotificationContexts,
    private val clock: Clock,
    private val events: ApplicationEventPublisher,
) {
    private val dsl get() = tenantDsl.current()

    fun page(
        user: UUID,
        cursor: String?,
        limit: Int,
        filter: NotificationFilter = NotificationFilter(),
    ): NotificationPage {
        val after = cursor?.let(::decode)
        val n = NOTIFICATION_ITEM
        val rows =
            dsl
                .selectFrom(n)
                .where(n.USER_ID.eq(user))
                .and(filter.condition())
                .and(
                    if (after == null) {
                        DSL.noCondition()
                    } else {
                        DSL.row(n.CREATED_AT, n.ID).lt(after.first.atOffset(ZoneOffset.UTC), after.second)
                    },
                ).orderBy(n.CREATED_AT.desc(), n.ID.desc())
                .limit(limit + 1)
                .fetch()
        val items =
            rows.take(limit).map {
                @Suppress("UNCHECKED_CAST")
                val params = json.readValue(it.params!!.data(), Map::class.java) as Map<String, String>
                NotificationView(it.id, it.kind, it.category, params, it.link, it.createdAt.toInstant(), it.readAt != null)
            }
        val next = if (rows.size > limit) items.last().let { encode(it.createdAt, it.id) } else null
        return NotificationPage(contexts.withContext(user, items), next)
    }

    fun unread(user: UUID): Int =
        dsl.fetchCount(NOTIFICATION_ITEM, NOTIFICATION_ITEM.USER_ID.eq(user).and(NOTIFICATION_ITEM.READ_AT.isNull))

    /** False when the item is not the user's (or does not exist). */
    fun markRead(
        user: UUID,
        id: UUID,
    ): Boolean {
        val mine = dsl.fetchExists(NOTIFICATION_ITEM, NOTIFICATION_ITEM.ID.eq(id).and(NOTIFICATION_ITEM.USER_ID.eq(user)))
        if (mine) {
            val read =
                dsl
                    .update(NOTIFICATION_ITEM)
                    .set(NOTIFICATION_ITEM.READ_AT, now())
                    .where(NOTIFICATION_ITEM.ID.eq(id))
                    .and(NOTIFICATION_ITEM.USER_ID.eq(user))
                    .and(NOTIFICATION_ITEM.READ_AT.isNull)
                    .execute()
            if (read > 0) changed(user)
        }
        return mine
    }

    fun markAllRead(user: UUID): Int {
        val read =
            dsl
                .update(NOTIFICATION_ITEM)
                .set(NOTIFICATION_ITEM.READ_AT, now())
                .where(NOTIFICATION_ITEM.USER_ID.eq(user))
                .and(NOTIFICATION_ITEM.READ_AT.isNull)
                .execute()
        if (read > 0) changed(user)
        return read
    }

    private fun changed(user: UUID) = events.publishEvent(NotificationsChanged(tenantDsl.tenant().value, user))

    private fun NotificationFilter.condition(): Condition {
        val n = NOTIFICATION_ITEM
        val unread = if (unreadOnly) n.READ_AT.isNull else DSL.noCondition()
        val category =
            when (categories.size) {
                0 -> DSL.noCondition()
                1 -> n.CATEGORY.eq(categories.single().name)
                else -> n.CATEGORY.`in`(categories.map { it.name })
            }
        return unread.and(category)
    }

    private fun now() = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC)

    private fun encode(
        at: Instant,
        id: UUID,
    ) = Base64.getUrlEncoder().withoutPadding().encodeToString("${at.epochSecond}~${at.nano}~$id".toByteArray())

    private fun decode(cursor: String): Pair<Instant, UUID> {
        val decoded =
            runCatching {
                val parts = String(Base64.getUrlDecoder().decode(cursor)).split('~')
                Instant.ofEpochSecond(parts[0].toLong(), parts[1].toLong()) to UUID.fromString(parts[2])
            }
        return decoded.getOrNull() ?: throw IllegalArgumentException("invalid cursor")
    }
}

/** Own notifications and preferences (design §5). Any signed-in user, always about themselves. */
@RestController
@Tag(name = "notifications")
internal class NotificationsController(
    private val inbox: Inbox,
    private val preferences: NotificationPreferences,
    private val push: PushStore,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/me/notifications")
    @SignedIn
    @Operation(
        operationId = "listMyNotifications",
        summary = "My notifications, newest first",
        description = "Optionally unread only and of some categories (both kept by the cursor); each with its context (ADR-0074).",
    )
    fun list(
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "20") limit: Int,
        @Parameter(description = "Only unread notifications") @RequestParam(required = false) unread: Boolean?,
        @Parameter(
            description = "Only these categories (repeat the parameter); an unknown one is a 400",
            array = ArraySchema(schema = Schema(implementation = NotificationCategory::class)),
        )
        @RequestParam(required = false)
        category: List<String>?,
    ): NotificationPage {
        val filter = NotificationFilter.of(unread, category)
        return read { inbox.page(me(), cursor, limit.coerceIn(1, MAX_PAGE), filter) }
    }

    @GetMapping("/api/v1/me/notifications/unread-count")
    @SignedIn
    @Operation(operationId = "getMyUnreadCount", summary = "How many of my notifications are unread")
    fun unread(): UnreadCount = read { UnreadCount(inbox.unread(me())) }

    @PostMapping("/api/v1/me/notifications/{id}/read")
    @SignedIn
    @Operation(operationId = "markNotificationRead", summary = "Mark one of my notifications as read")
    fun markRead(
        @PathVariable id: UUID,
    ): ResponseEntity<Unit> =
        if (write { inbox.markRead(me(), id) }) ResponseEntity.noContent().build() else throw NotificationNotFoundException()

    @PostMapping("/api/v1/me/notifications/read-all")
    @SignedIn
    @Operation(operationId = "markAllNotificationsRead", summary = "Mark all my notifications as read")
    fun markAllRead(): ResponseEntity<Unit> {
        write { inbox.markAllRead(me()) }
        return ResponseEntity.noContent().build()
    }

    @GetMapping("/api/v1/me/notification-preferences")
    @SignedIn
    @Operation(operationId = "getMyNotificationPreferences", summary = "My notification channels per category", description = PHONES)
    fun getPreferences(): List<PreferenceView> = read { views() }

    @PutMapping("/api/v1/me/notification-preferences")
    @SignedIn
    @Operation(operationId = "setMyNotificationPreferences", summary = "Change my notification channels")
    fun setPreferences(
        @RequestBody changes: List<PreferenceChange>,
    ): List<PreferenceView> =
        write {
            val user = me()
            changes.forEach { change ->
                val category = NotificationCategory.entries.firstOrNull { it.name == change.category }
                val channel = NotificationChannel.entries.firstOrNull { it.name == change.channel }
                require(category != null && channel != null) { "unknown category or channel" }
                preferences.set(user, category, channel, change.enabled)
            }
            views()
        }

    private fun views(): List<PreferenceView> {
        val stored = preferences.stored(me())
        val channels = NotificationChannel.entries.filter { it != NotificationChannel.PUSH || push.reaches(me()) }
        return NotificationCategory.entries.flatMap { category ->
            channels.map { channel ->
                PreferenceView(category.name, channel.name, category.mandatory || stored[category to channel] ?: true, category.mandatory)
            }
        }
    }

    private fun me(): UUID = (ActorContext.current().actor as? Actor.User)?.userId ?: error("signed-in user expected")

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)

    private fun <T> write(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)

    private companion object {
        const val MAX_PAGE = 50
        const val PHONES = "PUSH is listed only while the person has a phone that gets notifications (ADR-0093)."
    }
}

/** An unknown notification, or another user's: 404. */
internal class NotificationNotFoundException : RuntimeException("notification not found")
