package com.memo.notification

import io.swagger.v3.oas.annotations.media.Schema
import java.time.Instant
import java.util.UUID

/**
 * A notice's second line (ADR-0074), worked out when the list is read, never stored: what the reader may read **now**
 * of the object the notice is about. Every field is optional; a notice with nothing readable has no context at all.
 * Text fields are the objects' current values (a corrected note reads as corrected).
 */
@Schema(name = "NotificationContext")
data class NotificationContext(
    @field:Schema(description = "The memo's subject, when the reader may read the memo") val subject: String? = null,
    @field:Schema(description = "The workflow step the task is at (its name)") val step: String? = null,
    @field:Schema(description = "When the task or action is due") val dueAt: Instant? = null,
    @field:Schema(description = "The mentioning note's current text, at most 140 characters") val excerpt: String? = null,
    @field:Schema(description = "The display name of the note's author") val excerptBy: String? = null,
    @field:Schema(description = "The meeting's title (the committee's name and number)") val meeting: String? = null,
    @field:Schema(description = "When the meeting starts") val startsAt: Instant? = null,
    @field:Schema(description = "The meeting's time zone (IANA)", example = "Asia/Dhaka") val timeZone: String? = null,
    @field:Schema(description = "True when the reader is invited as a guest, not a member") val guest: Boolean? = null,
    @field:Schema(description = "The action's title, when the reader may read the action") val actionTitle: String? = null,
    @field:Schema(description = "The unit's name (a role granted for a unit)") val unit: String? = null,
) {
    /** True when nothing is set: such a context is answered as none. */
    fun isEmpty(): Boolean = this == EMPTY

    /** This context with every field [other] sets that this one does not. */
    fun merge(other: NotificationContext): NotificationContext =
        NotificationContext(
            subject ?: other.subject,
            step ?: other.step,
            dueAt ?: other.dueAt,
            excerpt ?: other.excerpt,
            excerptBy ?: other.excerptBy,
            meeting ?: other.meeting,
            startsAt ?: other.startsAt,
            timeZone ?: other.timeZone,
            guest ?: other.guest,
            actionTitle ?: other.actionTitle,
            unit ?: other.unit,
        )

    companion object {
        val EMPTY = NotificationContext()

        /** The longest excerpt of a note a context carries. */
        const val EXCERPT_MAX = 140

        /** [text] shortened to [EXCERPT_MAX] characters, an ellipsis added when it was longer. */
        fun excerptOf(text: String): String {
            val flat = text.replace(Regex("\\s+"), " ").trim()
            return if (flat.length <= EXCERPT_MAX) flat else flat.take(EXCERPT_MAX - 1).trimEnd() + "…"
        }
    }
}

/** One notice of the page being read, as a [NotificationContextSource] sees it: ids and display parameters only. */
data class NotificationRef(
    val id: UUID,
    val kind: NotificationKind,
    val params: Map<String, String>,
    val link: String?,
) {
    /** The id in the link after [prefix] (`/memos/` gives the memo's id), or null. */
    fun linkedId(prefix: String): UUID? =
        link
            ?.takeIf { it.startsWith(prefix) }
            ?.removePrefix(prefix)
            ?.substringBefore('/')
            ?.substringBefore('?')
            ?.let { runCatching { UUID.fromString(it) }.getOrNull() }

    /** The id in [params] under [key], or null. */
    fun paramId(key: String): UUID? = params[key]?.let { runCatching { UUID.fromString(it) }.getOrNull() }
}

/**
 * The second line of a page of notices (ADR-0074), implemented by the modules that make notices (`memo`, `meeting`,
 * `minutes`, `actions`, `authz`). `notification` calls every source once per page, inside the reader's tenant
 * transaction; a source answers for the items it knows, in one batched query, checking the reader's access **now** with
 * the rule of the page the link opens. Anything the reader may not read gets no entry. A source that throws leaves its
 * items without context; the list still answers.
 */
interface NotificationContextSource {
    /** The kinds this source answers for; items of other kinds are never passed. */
    val kinds: Set<NotificationKind>

    /** Context for some of [items] (each of [kinds]), by item id, as [reader] may read it now. */
    fun contexts(
        reader: UUID,
        items: List<NotificationRef>,
    ): Map<UUID, NotificationContext>
}
