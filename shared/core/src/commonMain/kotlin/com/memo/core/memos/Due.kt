package com.memo.core.memos

import com.memo.core.platform.localDay
import kotlin.time.Instant

private const val WEEK = 7

/** The due words, as the web chooses them (`dueWords`): each platform writes the sentence. */
enum class DueWords {
    /** "Overdue since 09:00": it ended today. */
    OVERDUE_TODAY,

    /** "Overdue 2 days". */
    OVERDUE_DAYS,

    /** "Due today, 17:00". */
    TODAY,
    TOMORROW,

    /** "Due in 3 days". */
    IN_DAYS,

    /** "Due 20 Nov". */
    ON_DATE,
}

data class Due(
    val words: DueWords,
    val days: Int,
    val at: Instant,
) {
    val overdue: Boolean get() = words == DueWords.OVERDUE_TODAY || words == DueWords.OVERDUE_DAYS

    /** Today or tomorrow: shown in amber. */
    val soon: Boolean get() = words == DueWords.TODAY || words == DueWords.TOMORROW
}

fun dueOf(
    at: Instant,
    now: Instant,
): Due {
    val days = daysBetween(now, at)
    val words =
        when {
            at < now && days == 0 -> DueWords.OVERDUE_TODAY
            at < now -> DueWords.OVERDUE_DAYS
            days == 0 -> DueWords.TODAY
            days == 1 -> DueWords.TOMORROW
            days < WEEK -> DueWords.IN_DAYS
            else -> DueWords.ON_DATE
        }
    return Due(words, if (days < 0) -days else days, at)
}

/** Calendar days in the phone's time zone, so tomorrow morning is one day away tonight too. */
fun daysBetween(
    from: Instant,
    to: Instant,
): Int = (localDay(to) - localDay(from)).toInt()
