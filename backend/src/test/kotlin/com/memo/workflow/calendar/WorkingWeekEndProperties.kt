package com.memo.workflow.calendar

import net.jqwik.api.Arbitraries
import net.jqwik.api.Arbitrary
import net.jqwik.api.Example
import net.jqwik.api.ForAll
import net.jqwik.api.Property
import net.jqwik.api.Provide
import org.assertj.core.api.Assertions.assertThat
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

    @Example
    fun sundayToThursdayEndsOnThursdayAndTheWeekendLooksAhead() {
        // 2026-12-01 is a Tuesday.
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 3))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 3), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 3))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 4), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 10))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 5), sundayToThursday)).isEqualTo(LocalDate.of(2026, 12, 10))
    }

    @Example
    fun mondayToFridayEndsOnFriday() {
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), mondayToFriday)).isEqualTo(LocalDate.of(2026, 12, 4))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 6), mondayToFriday)).isEqualTo(LocalDate.of(2026, 12, 11))
    }

    @Example
    fun theLongestRunOfDaysOffIsTheWeekend() {
        // Wednesday off mid-week; Friday and Saturday are the weekend, so the week still ends on Thursday.
        val week = setOf(SUNDAY, MONDAY, TUESDAY, THURSDAY)
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 11, 29), week)).isEqualTo(LocalDate.of(2026, 12, 3))
    }

    @Example
    fun withoutAWeekendTheWeekIsTheIsoWeek() {
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), DayOfWeek.entries.toSet())).isEqualTo(LocalDate.of(2026, 12, 6))
        assertThat(WorkingDayRules.weekEnd(LocalDate.of(2026, 12, 1), emptySet())).isEqualTo(LocalDate.of(2026, 12, 6))
    }

    @Property
    fun theEndIsAWorkingDayBeforeADayOffWithinSixDays(
        @ForAll("weeks") week: Set<DayOfWeek>,
        @ForAll("days") date: LocalDate,
    ) {
        val end = WorkingDayRules.weekEnd(date, week)
        assertThat(end).isBetween(date, date.plusDays(6))
        assertThat(end.dayOfWeek).isIn(week)
        assertThat(end.plusDays(1).dayOfWeek).isNotIn(week)
        // Every day of the week up to the end gives the same end.
        generateSequence(date) { it.plusDays(1) }
            .takeWhile { !it.isAfter(end) }
            .forEach { assertThat(WorkingDayRules.weekEnd(it, week)).isEqualTo(end) }
    }

    @Provide
    fun weeks(): Arbitrary<Set<DayOfWeek>> = Arbitraries.subsetOf(*DayOfWeek.entries.toTypedArray()).ofMinSize(1).ofMaxSize(6)

    @Provide
    fun days(): Arbitrary<LocalDate> = Arbitraries.integers().between(0, 2 * 366).map { LocalDate.of(2026, 1, 1).plusDays(it.toLong()) }
}
