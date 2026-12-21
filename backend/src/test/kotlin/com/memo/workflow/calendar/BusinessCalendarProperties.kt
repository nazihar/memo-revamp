package com.memo.workflow.calendar

import io.kotest.property.Arb
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/**
 * Properties of working-time arithmetic (test plan T1), over random starts, durations, holidays and zones with and
 * without daylight saving: a due time is never before its start, lands inside a working period, grows with the
 * duration, and adding in two parts equals adding at once.
 */
class BusinessCalendarProperties {
    private val zones = listOf("Asia/Dhaka", "Europe/London", "America/New_York", "UTC").map(ZoneId::of)

    private fun calendar(
        zone: ZoneId,
        holidays: List<Int>,
    ): BusinessCalendar {
        val base = LocalDate.of(2026, 1, 1)
        return BusinessCalendar(
            zone,
            BusinessCalendar.DEFAULT_WEEK,
            holidays.associate {
                base.plusDays(it.toLong()) to
                    emptyList<WorkingPeriod>()
            },
        )
    }

    private val starts: Arb<Instant> =
        Arb.long(0L..365L * 24 * 60).map {
            Instant.parse("2026-01-01T00:00:00Z").plusSeconds(it * 60)
        }

    private val minutes: Arb<Long> = Arb.long(0L..5L * 8 * 60)

    private val holidays: Arb<List<Int>> = Arb.list(Arb.int(0..400), 0..40)

    private val zoneIndex: Arb<Int> = Arb.int(0..3)

    @Test
    fun dueLandsInAWorkingPeriodNeverBeforeTheStart() =
        runBlocking<Unit> {
            checkAll(300, starts, minutes, holidays, zoneIndex) { start, minutes, holidays, zone ->
                val calendar = calendar(zones[zone], holidays)
                val due = checkNotNull(calendar.due(start, SlaDuration.ofMinutes(minutes), workingTime = true))
                assertThat(due).isAfterOrEqualTo(start)
                val local = due.atZone(calendar.zone)
                val inside =
                    calendar.periods(local.toLocalDate()).any {
                        !local.toLocalTime().isBefore(it.start) && !local.toLocalTime().isAfter(it.end)
                    }
                assertThat(inside).describedAs("due $local is inside a working period").isTrue()
            }
        }

    @Test
    fun addingInTwoPartsEqualsAddingAtOnce() =
        runBlocking<Unit> {
            checkAll(300, starts, minutes, minutes, holidays, zoneIndex) { start, first, second, holidays, zone ->
                val calendar = calendar(zones[zone], holidays)
                val once = checkNotNull(calendar.due(start, SlaDuration.ofMinutes(first + second), workingTime = true))
                val half = checkNotNull(calendar.due(start, SlaDuration.ofMinutes(first), workingTime = true))
                val twice = checkNotNull(calendar.due(half, SlaDuration.ofMinutes(second), workingTime = true))
                // The end of one working period and the start of the next are the same moment in working time.
                assertThat(calendar.nextWorkingMoment(twice)).isEqualTo(calendar.nextWorkingMoment(once))
                assertThat(once).isAfterOrEqualTo(half)
            }
        }

    @Test
    fun aWorkingDayLaterIsAWorkingDayAtAWorkingMoment() =
        runBlocking<Unit> {
            checkAll(200, starts, holidays, zoneIndex) { start, holidays, zone ->
                val calendar = calendar(zones[zone], holidays)
                val due = checkNotNull(calendar.due(start, SlaDuration.ofDays(1), workingTime = true))
                val date = due.atZone(calendar.zone).toLocalDate()
                assertThat(calendar.isWorkingDay(date)).isTrue()
                assertThat(date.dayOfWeek).isNotIn(DayOfWeek.FRIDAY, DayOfWeek.SATURDAY)
                assertThat(due.atZone(calendar.zone).toLocalTime()).isBetween(LocalTime.of(9, 0), LocalTime.of(17, 0))
            }
        }
}
