package com.memo.app.look

import android.content.Context
import android.text.format.DateFormat
import android.text.format.Formatter
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import com.memo.app.R
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.memos.Due
import com.memo.core.memos.DueWords
import com.memo.core.memos.daysBetween
import com.memo.core.memos.dueOf
import java.util.Date
import kotlin.time.Clock
import kotlin.time.Instant

/** Sentences with days, times and counts in them, in the phone's language, time zone and clock style. */
class Words(
    private val context: Context,
    private val clock: Clock = Clock.System,
) {
    private val resources get() = context.resources

    fun due(at: Instant): Pair<Due, String> {
        val due = dueOf(at, clock.now())
        val text =
            when (due.words) {
                DueWords.OVERDUE_TODAY -> context.getString(R.string.due_overdue_since, time(at))
                DueWords.OVERDUE_DAYS -> resources.getQuantityString(R.plurals.due_overdue_days, due.days, due.days)
                DueWords.TODAY -> context.getString(R.string.due_today, time(at))
                DueWords.TOMORROW -> context.getString(R.string.due_tomorrow)
                DueWords.IN_DAYS -> resources.getQuantityString(R.plurals.due_in_days, due.days, due.days)
                DueWords.ON_DATE -> context.getString(R.string.due_on, format(at, "d MMM"))
            }
        return due to text
    }

    fun time(at: Instant): String = DateFormat.getTimeFormat(context).format(Date(at.toEpochMilliseconds()))

    /** "Yesterday", "6 November", with the year when it is another one. [inline] is for the middle of a sentence. */
    fun day(
        at: Instant,
        inline: Boolean = false,
    ): String =
        when (daysAgo(at)) {
            0 -> context.getString(if (inline) R.string.today_inline else R.string.today)
            1 -> context.getString(if (inline) R.string.yesterday_inline else R.string.yesterday)
            else -> format(at, if (format(at, "y") == format(clock.now(), "y")) "d MMMM" else "d MMMM y")
        }

    /** "Yesterday, 4:12 PM". */
    fun moment(
        at: Instant,
        inline: Boolean = false,
    ): String = context.getString(R.string.day_and_time, day(at, inline), time(at))

    /** "at 9:38 AM" today, and "yesterday, 4:12 PM" before. */
    fun since(at: Instant): String = if (daysAgo(at) == 0) context.getString(R.string.at_time, time(at)) else moment(at, inline = true)

    fun daysAgo(at: Instant): Int = daysBetween(at, clock.now())

    /** "Mon 1:10 PM". */
    fun weekday(at: Instant): String = "${format(at, "EEE")} ${time(at)}"

    fun size(bytes: Long): String = Formatter.formatShortFileSize(context, bytes)

    fun count(
        plural: Int,
        number: Int,
    ): String = resources.getQuantityString(plural, number, number)

    /** What a problem says when the screen has no better words: the server's own sentence, where it has one. */
    fun problem(e: AppException): String =
        when (e.problem) {
            AppProblem.OFFLINE -> context.getString(R.string.no_connection_short)
            AppProblem.TOO_MANY_TRIES -> context.getString(R.string.too_many_tries)
            AppProblem.NOT_SAVED -> context.getString(R.string.not_saved)
            AppProblem.SUSPENDED -> context.getString(R.string.connect_suspended)
            else -> e.detail ?: context.getString(R.string.failed)
        }

    private fun format(
        at: Instant,
        skeleton: String,
    ): String {
        val locale = resources.configuration.locales[0]
        return DateFormat.format(DateFormat.getBestDateTimePattern(locale, skeleton), at.toEpochMilliseconds()).toString()
    }
}

@Composable
fun rememberWords(): Words {
    val context = LocalContext.current
    return remember(context) { Words(context) }
}
