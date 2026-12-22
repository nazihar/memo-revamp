package com.memo.meeting

import com.memo.testsupport.SqlRecorder
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired

/**
 * The register's refetch (E07 T5, `log/T05.md` follow-up): after every live hint each client reads the register, so it reads
 * each thing once. 19 statements before (the rows, the moves and the names read two to four times), 12 after; the count
 * does not grow with the people on it.
 */
class RegisterReadsIT : AttendanceTestSupport() {
    @Autowired lateinit var recorder: SqlRecorder

    override fun label() = "register-reads"

    private fun statements(
        by: com.memo.identity.UserAccount,
        meeting: com.memo.meeting.internal.MeetingRow,
    ): List<String> = asUser(by) { recorder.record { attendanceReads.register(meeting.id) }.second }

    @Test
    fun `the register reads each table once, for an officer and a member, however many are present`() {
        val (meeting, items) = started()
        asUser(secretary) { attendance.progress(meeting.id, items.getValue("Credit proposal")) }
        arrive(meeting, listOf(chair, director))
        listOf(secretary, director).forEach { statements(it, meeting) } // the caches warm
        val few = listOf(secretary, director).map { statements(it, meeting).size }
        arrive(meeting, others + director2)
        val many = listOf(secretary, director).map { statements(it, meeting) }
        assertThat(many.map { it.size }).isEqualTo(few).allMatch { it <= MAX_STATEMENTS }
        val repeated =
            many.first().groupingBy { Regex("from \"memo\".\"(\\w+)\"").find(it)?.groupValues?.get(1) }.eachCount().filter {
                it.value > 1
            }
        // The audience twice: the guard's own row, then everyone's.
        assertThat(repeated.keys).containsOnly("meeting_audience")
    }

    private companion object {
        const val MAX_STATEMENTS = 12
    }
}
