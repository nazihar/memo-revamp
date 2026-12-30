package com.memo.app.notifications

import android.content.Context
import android.icu.text.MessageFormat
import android.text.format.DateFormat
import com.memo.app.R
import com.memo.app.look.Words
import com.memo.core.notifications.AppNotification
import com.memo.core.notifications.NotificationContext
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeParseException
import java.util.Date
import java.util.TimeZone

private val NAME = Regex("""\{(\w+)""")
private val NUMBER = Regex("""\{(\w+), plural""")
private val DUE_KINDS = setOf("TASK_OVERDUE", "TASK_REMINDER")
private const val SIGN_IN = "SIGN_IN_ALERT"
private const val ROOM = "MEETING_ROOM_"

/** Each notification's sentences: the web's own, taken from its catalogue when the app is built. */
class Sentences(
    private val context: Context,
    private val words: Words,
) {
    private val catalogue by lazy {
        JSONObject(context.assets.open("notification_kinds.json").use { it.readBytes().decodeToString() })
    }

    /** "Memo CR/2026/0142 is waiting for your approval". A kind this version does not know has a general sentence. */
    fun title(item: AppNotification): String {
        val given = item.params.mapValues { withDay(it.value) }
        return when (item.kind) {
            SIGN_IN -> {
                val device = deviceName(item.params["device"])
                if (device == null) say("signInAlertUnknown", emptyMap()) else say("signInAlert", mapOf("device" to device))
            }

            // The committee is the one who asks.
            "MEMO_MEETING_ASKED" -> {
                say("memoMeetingAsked", given + mapOf("person" to given["committee"].orEmpty()))
            }

            else -> {
                say(keyOf(item.kind), given)
            }
        }
    }

    /** The second line, by the web's rules (`context-line.ts`); null when there is nothing to say. */
    fun context(item: AppNotification): String? {
        val now = item.context
        val dueAt = now?.dueAt
        return when {
            item.kind == SIGN_IN -> {
                val check = context.getString(R.string.notice_check_devices)
                deviceName(item.params["device"])?.let { context.getString(R.string.two_parts, it, check) } ?: check
            }

            now == null -> {
                null
            }

            now.excerpt != null -> {
                excerpt(now)
            }

            dueAt != null && item.kind in DUE_KINDS -> {
                context.getString(R.string.notice_due, words.moment(dueAt, inline = true))
            }

            else -> {
                about(now)
            }
        }
    }

    private fun excerpt(now: NotificationContext): String {
        val by = now.excerptBy
        return if (by == null) context.getString(R.string.quoted, now.excerpt) else context.getString(R.string.row_said, by, now.excerpt)
    }

    private fun about(now: NotificationContext): String? {
        val second = if (now.subject != null) now.step else now.startsAt?.let { words.moment(it, inline = true) }
        val first = now.subject ?: now.meeting
        return when {
            first == null -> now.actionTitle ?: now.unit?.let { context.getString(R.string.notice_role, it) }
            second == null -> first
            else -> context.getString(R.string.two_parts, first, second)
        }
    }

    private fun say(
        key: String,
        given: Map<String, String>,
    ): String {
        val pattern = catalogue.optString(key).ifEmpty { catalogue.getString("unknown") }
        val locale = context.resources.configuration.locales[0]
        // An older notification may lack a value a newer sentence names: it is left empty rather than shown as {name}.
        val values: Map<String, Any> = NAME.findAll(pattern).associate { it.groupValues[1] to given[it.groupValues[1]].orEmpty() }
        val numbers = NUMBER.findAll(pattern).associate { it.groupValues[1] to (given[it.groupValues[1]]?.toIntOrNull() ?: 0) }
        return MessageFormat(pattern, locale).format(values + numbers)
    }

    /** "2026-12-28 14:00 Asia/Dhaka" as "28 Dec 2026, 14:00 Asia/Dhaka": the clock time stays the committee's own. */
    private fun withDay(value: String): String {
        val day =
            try {
                LocalDate.parse(value.substringBefore(' '))
            } catch (_: DateTimeParseException) {
                return value
            }
        val locale = context.resources.configuration.locales[0]
        val format = SimpleDateFormat(DateFormat.getBestDateTimePattern(locale, "d MMM y"), locale)
        format.timeZone = TimeZone.getTimeZone("UTC")
        val said = format.format(Date.from(day.atStartOfDay(ZoneOffset.UTC).toInstant()))
        return listOf(said, value.substringAfter(' ', "")).filter { it.isNotEmpty() }.joinToString(", ")
    }

    /** "Chrome on Windows"; good enough to recognise one's own devices. The names are the products' own. */
    private fun deviceName(userAgent: String?): String? {
        val browser = BROWSERS.firstOrNull { it.second in userAgent.orEmpty() }?.first
        val system = SYSTEMS.firstOrNull { (_, marks) -> marks.any { it in userAgent.orEmpty() } }?.first
        return if (browser != null && system != null) {
            context.getString(R.string.notice_device, browser, system)
        } else {
            browser ?: system
        }
    }

    private companion object {
        val BROWSERS = listOf("Edge" to "Edg/", "Firefox" to "Firefox/", "Chrome" to "Chrome/", "Safari" to "Safari/")
        val SYSTEMS =
            listOf(
                "iOS" to listOf("iPhone", "iPad"),
                "Android" to listOf("Android"),
                "Windows" to listOf("Windows"),
                "macOS" to listOf("Mac OS X", "Macintosh"),
                "Linux" to listOf("Linux"),
            )
    }
}

/** TASK_ASSIGNED is `taskAssigned` in the catalogue, and MEETING_ROOM_OPENED is `roomOpened`. */
internal fun keyOf(kind: String): String {
    val name = if (kind.startsWith(ROOM)) "ROOM_" + kind.removePrefix(ROOM) else kind
    val parts = name.lowercase().split('_')
    return parts.first() + parts.drop(1).joinToString("") { it.replaceFirstChar(Char::uppercase) }
}
