package com.memo.common.id

import io.kotest.property.Arb
import io.kotest.property.arbitrary.int
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class IdGeneratorProperties {
    private val generator = UuidV7Generator()

    @Test
    fun `ids are version 7, unique and strictly increasing`() =
        runBlocking<Unit> {
            checkAll(50, Arb.int(2..2_000)) { count ->
                val ids = List(count) { generator.next() }
                assertThat(ids).allSatisfy { assertThat(it.version()).isEqualTo(7) }
                assertThat(ids.toSet()).hasSize(count)
                // UUIDv7 sorts by time in its textual/byte order; JUG's TimeBasedEpochGenerator is monotonic within a millisecond.
                assertThat(ids.map { it.toString() }).isSorted()
            }
        }
}
