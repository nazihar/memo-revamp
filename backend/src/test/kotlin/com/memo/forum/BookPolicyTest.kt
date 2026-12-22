package com.memo.forum

import com.memo.forum.internal.ForumTypePreset
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.kotlinModule

/**
 * A committee type's book policy (Phase 5 E03 T2, design E03 §1.1; test plan T2 `BookPolicyTest`): the defaults, what each
 * choice allows, the idle minutes at their edges and against the organisation's sign-out after inactivity, the clamp for a
 * stored value written past the checks, JSON with missing fields as the defaults, and the presets.
 */
class BookPolicyTest {
    private val json = JsonMapper.builder().addModule(kotlinModule()).build()

    private fun problems(
        policy: BookPolicy,
        sessionIdle: Int = 30,
    ) = BookChecks.problems(policy, sessionIdle).map { "${it.field}:${it.code}" }

    @Test
    fun `the defaults are print and 15 minutes, and pass`() {
        val policy = BookPolicy()
        assertThat(policy.members).isEqualTo(MemberBookUse.PRINT)
        assertThat(policy.idleMinutes).isEqualTo(15)
        assertThat(problems(policy)).isEmpty()
        assertThat(problems(policy, sessionIdle = 15)).isEmpty()
    }

    @Test
    fun `each choice says what members may do`() {
        assertThat(MemberBookUse.entries.map { it to (it.mayPrint to it.mayDownload) }).containsExactly(
            MemberBookUse.READ_ONLY to (false to false),
            MemberBookUse.PRINT to (true to false),
            MemberBookUse.PRINT_AND_DOWNLOAD to (true to true),
        )
    }

    @Test
    fun `the idle minutes are 5 to 60`() {
        listOf(-1, 0, 3, 4, 61, 480).forEach {
            assertThat(problems(BookPolicy(idleMinutes = it), sessionIdle = 480))
                .describedAs("$it")
                .containsExactly("book/idleMinutes:RANGE")
        }
        listOf(5, 15, 59, 60).forEach {
            assertThat(problems(BookPolicy(idleMinutes = it), sessionIdle = 480)).describedAs("$it").isEmpty()
        }
    }

    @Test
    fun `the idle minutes are never longer than the organisation's sign-out after inactivity`() {
        assertThat(problems(BookPolicy(idleMinutes = 31), sessionIdle = 30)).containsExactly("book/idleMinutes:ABOVE_SESSION_IDLE")
        assertThat(problems(BookPolicy(idleMinutes = 30), sessionIdle = 30)).isEmpty()
        assertThat(problems(BookPolicy(idleMinutes = 5), sessionIdle = 5)).isEmpty()
        assertThat(problems(BookPolicy(idleMinutes = 6), sessionIdle = 5)).containsExactly("book/idleMinutes:ABOVE_SESSION_IDLE")
        // Out of range is said once, as RANGE.
        assertThat(problems(BookPolicy(idleMinutes = 61), sessionIdle = 30)).containsExactly("book/idleMinutes:RANGE")
        val message = BookChecks.problems(BookPolicy(idleMinutes = 45), 30).single().message
        assertThat(message).contains("30 minutes")
    }

    @Test
    fun `a stored value written past the checks is clamped when read`() {
        assertThat(BookPolicy(idleMinutes = 1).idleMinutesInRange()).isEqualTo(5)
        assertThat(BookPolicy(idleMinutes = 600).idleMinutesInRange()).isEqualTo(60)
        assertThat(BookPolicy(idleMinutes = 20).idleMinutesInRange()).isEqualTo(20)
    }

    @Test
    fun `every choice round-trips as JSON, and missing fields read as the defaults`() {
        MemberBookUse.entries.forEach { use ->
            val policy = BookPolicy(use, 10)
            assertThat(json.readValue(json.writeValueAsString(policy), BookPolicy::class.java)).isEqualTo(policy)
        }
        assertThat(json.readValue("{}", BookPolicy::class.java)).isEqualTo(BookPolicy())
        assertThat(json.readValue("""{"members":"READ_ONLY"}""", BookPolicy::class.java))
            .isEqualTo(BookPolicy(MemberBookUse.READ_ONLY, 15))
    }

    @Test
    fun `every preset lets members print and closes the book after 15 minutes`() {
        assertThat(ForumTypePreset.BOARD.settings.book).isEqualTo(BookPolicy(MemberBookUse.PRINT, 15))
        ForumTypePreset.entries.forEach {
            assertThat(it.settings.book).describedAs(it.name).isEqualTo(BookPolicy())
            assertThat(problems(it.settings.book)).describedAs(it.name).isEmpty()
        }
    }
}
