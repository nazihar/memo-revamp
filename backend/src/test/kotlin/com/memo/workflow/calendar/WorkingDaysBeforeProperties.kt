package com.memo.workflow.calendar

import com.memo.testsupport.PropertyRuns
import com.memo.testsupport.subsetOf
import io.kotest.property.Arb
import io.kotest.property.arbitrary.bind
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.set
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.DayOfWeek
import java.time.LocalDate

/**
 * `WorkingDays.before` (design E03 §1.4, test plan T1) over random weeks and holidays: the result is a working day, n
 * working days lie in [result, date), and it never moves later as n grows.
 */
class WorkingDaysBeforeProperties {
    data class Calendar(
        val week: Set<DayOfWeek>,
        val holidays: Set<LocalDate>,
    ) {
        fun working(day: LocalDate): Boolean = day.dayOfWeek in week && day !in holidays
    }

    @Test
    fun theResultIsAWorkingDayWithNWorkingDaysBeforeTheDate() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, calendars, days, Arb.int(1..30)) { calendar, date, n ->
                val result = checkNotNull(WorkingDayRules.before(date, n, calendar::working))
                assertThat(result).isBefore(date)
                assertThat(calendar.working(result)).isTrue()
                val between = generateSequence(result) { it.plusDays(1) }.takeWhile { it.isBefore(date) }.count(calendar::working)
                assertThat(between).isEqualTo(n)
            }
        }

    @Test
    fun moreWorkingDaysNeverGiveALaterDay() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, calendars, days, Arb.int(0..29)) { calendar, date, n ->
                val fewer = checkNotNull(WorkingDayRules.before(date, n, calendar::working))
                val more = checkNotNull(WorkingDayRules.before(date, n + 1, calendar::working))
                assertThat(more).isBefore(fewer)
            }
        }

    @Test
    fun zeroIsTheDateAndACalendarWithoutWorkingDaysHasNone() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, days, Arb.int(1..30)) { date, n ->
                assertThat(WorkingDayRules.before(date, 0) { false }).isEqualTo(date)
                assertThat(WorkingDayRules.before(date, n) { false }).isNull()
            }
        }

    companion object {
        /** Days from 2026-01-01 over two years. */
        val days: Arb<LocalDate> = Arb.int(0..2 * 366).map { LocalDate.of(2026, 1, 1).plusDays(it.toLong()) }

        /** A working week of at least one day and up to 40 holidays. */
        val calendars: Arb<Calendar> =
            Arb.bind(Arb.subsetOf(DayOfWeek.entries, 1..DayOfWeek.entries.size), Arb.set(days, 0..40), ::Calendar)
    }
}
