package com.memo.workflow.calendar

import com.memo.testsupport.PropertyRuns
import com.memo.workflow.calendar.WorkingDaysBeforeProperties.Companion.calendars
import com.memo.workflow.calendar.WorkingDaysBeforeProperties.Companion.days
import io.kotest.property.Arb
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

/**
 * `WorkingDays.after` (design E07 §1.5: when an action without a recent update turns amber, test plan T4) over random
 * weeks and holidays: the result is a working day, n working days lie in (date, result], and it never moves earlier as
 * n grows.
 */
class WorkingDaysAfterProperties {
    @Test
    fun theResultIsAWorkingDayWithNWorkingDaysAfterTheDate() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, calendars, days, Arb.int(1..30)) { calendar, date, n ->
                val result = checkNotNull(WorkingDayRules.after(date, n, calendar::working))
                assertThat(result).isAfter(date)
                assertThat(calendar.working(result)).isTrue()
                val between =
                    generateSequence(date.plusDays(1)) { it.plusDays(1) }.takeWhile { !it.isAfter(result) }.count(calendar::working)
                assertThat(between).isEqualTo(n)
            }
        }

    @Test
    fun moreWorkingDaysNeverGiveAnEarlierDay() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, calendars, days, Arb.int(0..29)) { calendar, date, n ->
                val fewer = checkNotNull(WorkingDayRules.after(date, n, calendar::working))
                val more = checkNotNull(WorkingDayRules.after(date, n + 1, calendar::working))
                assertThat(more).isAfter(fewer)
            }
        }

    @Test
    fun zeroIsTheDateAndACalendarWithoutWorkingDaysHasNone() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, days, Arb.int(1..30)) { date, n ->
                assertThat(WorkingDayRules.after(date, 0) { false }).isEqualTo(date)
                assertThat(WorkingDayRules.after(date, n) { false }).isNull()
            }
        }
}
