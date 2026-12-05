package com.memo.workflow.calendar

import java.time.DayOfWeek
import java.time.LocalDate

/** Counting working days backwards (design E03 §1.4: the paper deadline) and forwards (E06: the comment deadline), pure. */
object WorkingDayRules {
    /** How far back [before] looks: two years, more than any deadline needs; a calendar with no working day gives null. */
    const val MAX_DAYS = 731

    /**
     * The [n]-th working day before [date], [date] not counted: [n] working days lie in `[result, date)`, the result is
     * one of them, and it moves earlier as [n] grows. [date] itself when [n] is 0; null when none is found in [MAX_DAYS].
     */
    fun before(
        date: LocalDate,
        n: Int,
        isWorkingDay: (LocalDate) -> Boolean,
    ): LocalDate? {
        require(n >= 0) { "a count of working days is not negative" }
        return if (n == 0) {
            date
        } else {
            generateSequence(date.minusDays(1)) { it.minusDays(1) }
                .take(MAX_DAYS)
                .filter(isWorkingDay)
                .drop(n - 1)
                .firstOrNull()
        }
    }

    /**
     * The [n]-th working day after [date], [date] not counted (design E06 §1.6.3: the minutes' comment deadline; design
     * E07 §1.5: when an action with no recent update turns amber): [n] working days lie in `(date, result]`. [date] itself
     * when [n] is 0; null when none is found in [MAX_DAYS].
     */
    fun after(
        date: LocalDate,
        n: Int,
        isWorkingDay: (LocalDate) -> Boolean,
    ): LocalDate? {
        require(n >= 0) { "a count of working days is not negative" }
        return if (n == 0) {
            date
        } else {
            generateSequence(date.plusDays(1)) { it.plusDays(1) }
                .take(MAX_DAYS)
                .filter(isWorkingDay)
                .drop(n - 1)
                .firstOrNull()
        }
    }

    /**
     * The last day of the working week [date] falls in (redesign E04 design §9.3: Home's "due this week"): [date] itself
     * or one of the next six days. The week ends on the weekday of [workingWeekdays] that the longest run of days off
     * follows, the weekend (Thursday for Sunday to Thursday, Friday for Monday to Friday; the earlier weekday on a tie),
     * so on a day of the weekend it is the coming week's last day. Without a weekend (no working weekday, or all seven)
     * the week is the ISO week, ending on Sunday.
     */
    fun weekEnd(
        date: LocalDate,
        workingWeekdays: Set<DayOfWeek>,
    ): LocalDate {
        val last =
            if (workingWeekdays.isEmpty() || workingWeekdays.size == DayOfWeek.entries.size) {
                DayOfWeek.SUNDAY
            } else {
                DayOfWeek.entries.filter { it in workingWeekdays }.maxBy { daysOffAfter(it, workingWeekdays) }
            }
        return generateSequence(date) { it.plusDays(1) }.first { it.dayOfWeek == last }
    }

    /** The days off in a row after [day] in a week of [workingWeekdays]: 0 when the next day works too. */
    private fun daysOffAfter(
        day: DayOfWeek,
        workingWeekdays: Set<DayOfWeek>,
    ): Int = (1L..DayOfWeek.entries.size).takeWhile { day.plus(it) !in workingWeekdays }.size
}
