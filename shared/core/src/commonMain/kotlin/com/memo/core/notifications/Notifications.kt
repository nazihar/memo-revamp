package com.memo.core.notifications

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.Call
import com.memo.core.api.coreJson
import io.ktor.http.HttpMethod
import io.ktor.http.parameters
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable
import kotlin.time.Instant

private const val PAGE_SIZE = 50
private const val PATH = "/api/v1/me/notifications"
private const val PREFERENCES = "/api/v1/me/notification-preferences"
private const val MEMO_LINK = "/memos/"
private val UUID = Regex("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")

/** One notification. The platform has the words for each [kind], filled from [params]. */
@Serializable
data class AppNotification(
    val id: String,
    val kind: String,
    val category: String = "",
    val params: Map<String, String> = emptyMap(),
    val context: NotificationContext? = null,
    val link: String? = null,
    val createdAt: Instant,
    val read: Boolean = false,
) {
    /** The memo it opens in the app; null when it is about something only the web shows so far. */
    val memoId: String? get() =
        link
            ?.takeIf { it.startsWith(MEMO_LINK) }
            ?.removePrefix(MEMO_LINK)
            ?.takeWhile { it != '/' && it != '?' && it != '#' }
            ?.takeIf { UUID.matches(it) }

    /** Shown in red while unread: something ran late, or an edit was not saved. */
    val urgent: Boolean get() = kind.endsWith("_OVERDUE") || kind == "EDIT_NOT_SAVED"
}

/** What the person may read now of what the notification is about. */
@Serializable
data class NotificationContext(
    val subject: String? = null,
    val step: String? = null,
    val dueAt: Instant? = null,
    val excerpt: String? = null,
    val excerptBy: String? = null,
    val meeting: String? = null,
    val startsAt: Instant? = null,
    val actionTitle: String? = null,
    val unit: String? = null,
)

@Serializable
data class NotificationPage(
    val items: List<AppNotification> = emptyList(),
    /** Pass it back for older ones; null at the end. */
    val nextCursor: String? = null,
)

/** Whether one kind of notification comes over one channel. */
@Serializable
data class NotificationPreference(
    val category: String,
    val channel: String,
    val enabled: Boolean,
    /** Always on, to protect the account. */
    val mandatory: Boolean = false,
)

@Serializable
private data class PreferenceChange(
    val category: String,
    val channel: String,
    val enabled: Boolean,
)

@Serializable
private data class Unread(
    val count: Int = 0,
)

/** The Notifications tab, and what the person wants to be told about. */
class Notifications internal constructor(
    private val api: Api,
) {
    /** Newest first. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun page(after: String?): NotificationPage {
        val query =
            parameters {
                append("limit", "$PAGE_SIZE")
                after?.let { append("cursor", it) }
            }
        return api.get(PATH, Call(query))
    }

    @Throws(AppException::class, CancellationException::class)
    suspend fun unreadCount(): Int = api.get<Unread>("$PATH/unread-count").count

    @Throws(AppException::class, CancellationException::class)
    suspend fun markRead(id: String) {
        api.ask(HttpMethod.Post, "$PATH/$id/read")
    }

    @Throws(AppException::class, CancellationException::class)
    suspend fun markAllRead() {
        api.ask(HttpMethod.Post, "$PATH/read-all")
    }

    @Throws(AppException::class, CancellationException::class)
    suspend fun preferences(): List<NotificationPreference> = api.get(PREFERENCES)

    @Throws(AppException::class, CancellationException::class)
    suspend fun setPreference(
        category: String,
        channel: String,
        enabled: Boolean,
    ): List<NotificationPreference> {
        val change = listOf(PreferenceChange(category, channel, enabled))
        return api.decode(api.ask(HttpMethod.Put, PREFERENCES, Call(body = coreJson.encodeToString(change))))
    }
}
