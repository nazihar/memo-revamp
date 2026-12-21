package com.memo.workflow.calendar

import com.memo.testsupport.PropertyRuns
import com.memo.testsupport.subsetOf
import com.memo.workflow.calendar.WorkingDaysBeforeProperties.Companion.days
import io.kotest.property.Arb
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.DayOfWeek
import java.time.DayOfWeek.FRIDAY
import java.time.DayOfWeek.MONDAY
import java.time.DayOfWeek.SATURDAY
import java.time.DayOfWeek.SUNDAY
import java.time.DayOfWeek.THURSDAY
import java.time.DayOfWeek.TUESDAY
import java.time.DayOfWeek.WEDNESDAY
import java.time.LocalDate

/**
 * `WorkingDayRules.weekEnd` (redesign E04 design §9.3, Home's "due this week"): the working week ends on the working
 * weekday before the weekend, never before the day itself and within six days of it.
 */
class WorkingWeekEndProperties {
    private val sundayToThursday = setOf(SUNDAY, MONDAY, TUESDAY, WEDNESDAY, THURSDAY)
    private val mondayToFriday = setOf(MONDAY, TUESDAY, WEDNESDAY, THURSDAY, FRIDAY)

    @Test
    fun sundayToThursdayEndsOnThursdayAndTheWeekendLooksAhead() {
        // 2026-12-01 is a Tuesday.
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 3))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 3), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 3))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 4), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 10))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 5), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 10))
    }

    @Test
    fun mondayToFridayEndsOnFriday() {
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), mondayToFriday)).isEqualTo(LocalDate.of(2026, 12, 4))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 6), mondayToFriday)).isEqualTo(LocalDate.of(2026, 12, 11))
    }

    @Test
    fun theLongestRunOfDaysOffIsTheWeekend() {
        // Wednesday off mid-week; Friday and Saturday are the weekend, so the week still ends on Thursday.
        val week = setOf(SUNDAY, MONDAY, TUESDAY, THURSDAY)
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 11, 29), week)).isEqualTo(LocalDate.of(2026, 12, 3))
    }

    @Test
    fun withoutAWeekendTheWeekIsTheIsoWeek() {
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), DayOfWeek.entries.toSet())).isEqualTo(LocalDate.of(2026, 12, 6))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), emptySet())).isEqualTo(LocalDate.of(2026, 12, 6))
    }

    @Test
    fun theEndIsAWorkingDayBeforeADayOffWithinSixDays() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, weeks, days) { week, date ->
                val end = WorkingDayRules.weekEnd(date, week)
                assertThat(end).isBetween(date, date.plusDays(6))
                assertThat(end.dayOfWeek).isIn(week)
                assertThat(end.plusDays(1).dayOfWeek).isNotIn(week)
                // Every day of the week up to the end gives the same end.
                generateSequence(date) { it.plusDays(1) }
                    .takeWhile { !it.isAfter(end) }
                    .forEach { assertThat(WorkingDayRules.weekEnd(it, week)).isEqualTo(end) }
            }
        }

    /** One to six working days, so every week has a weekend. */
    private val weeks: Arb<Set<DayOfWeek>> = Arb.subsetOf(DayOfWeek.entries, 1..6)
}
