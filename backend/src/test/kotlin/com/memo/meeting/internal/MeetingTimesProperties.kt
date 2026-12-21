package com.memo.meeting.internal

import com.memo.testsupport.PropertyRuns
import io.kotest.property.Arb
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.of
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/**
 * Meeting times round-trip through UTC (test plan T1): a local start that exists in its zone comes back unchanged from
 * the stored instant; one in a daylight-saving gap is refused; one in an overlap takes the earlier offset.
 */
class MeetingTimesProperties {
    @Test
    fun localTimesRoundTripThroughUtc() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, zones, days, Arb.int(0..1439), Arb.int(15..600)) { zone, day, minute, length ->
                val start = LocalDateTime.of(day, LocalTime.MIN.plusMinutes(minute.toLong()))
                val end = start.plusMinutes(length.toLong())
                val (resolved, problems) = MeetingTimes.resolve(LocalTimes(start, end, zone.id))
                val gap = { local: LocalDateTime -> zone.rules.getValidOffsets(local).isEmpty() }
                if (gap(start) || gap(end)) {
                    assertThat(problems.map { it.code }).contains("UNKNOWN_LOCAL_TIME")
                    assertThat(resolved).isNull()
                    return@checkAll
                }
                val back = checkNotNull(resolved).startsAt.atZone(zone).toLocalDateTime()
                assertThat(back).isEqualTo(start)
                val offsets = zone.rules.getValidOffsets(start)
                assertThat(resolved.startsAt.atZone(zone).offset).isEqualTo(offsets.maxBy { it.totalSeconds })
            }
        }

    private val zones: Arb<ZoneId> =
        Arb
            .of("Asia/Dhaka", "Europe/London", "America/New_York", "Australia/Lord_Howe", "Asia/Kathmandu", "UTC", "America/Santiago")
            .map(ZoneId::of)

    private val days: Arb<LocalDate> = Arb.int(0..3 * 366).map { LocalDate.of(2025, 1, 1).plusDays(it.toLong()) }
}
