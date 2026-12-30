package com.memo.core.memos

import com.memo.core.NOW
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.minutes

class DueTest {
    private fun words(at: kotlin.time.Instant) = dueOf(at, NOW).let { it.words to it.days }

    @Test
    fun dueWordsFollowTheCalendar() {
        assertEquals(DueWords.OVERDUE_DAYS to 2, words(NOW - 2.days))
        assertEquals(DueWords.TOMORROW to 1, words(NOW + 1.days))
        assertEquals(DueWords.IN_DAYS to 6, words(NOW + 6.days))
        assertEquals(DueWords.ON_DATE to 7, words(NOW + 7.days))
        assertEquals(DueWords.TODAY to 0, words(NOW + 1.minutes))
        assertEquals(DueWords.OVERDUE_TODAY to 0, words(NOW - 1.minutes))
    }
}
