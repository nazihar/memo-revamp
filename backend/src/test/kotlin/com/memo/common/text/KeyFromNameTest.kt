package com.memo.common.text

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class KeyFromNameTest {
    private fun key(
        name: String,
        vararg taken: String,
    ) = KeyFromName.of(name, "queue") { it in taken }

    @Test
    fun `a name becomes lower case words with dashes`() {
        assertThat(key("Credit Desk")).isEqualTo("credit-desk")
        assertThat(key("  Trésorerie & Paiements (HQ) ")).isEqualTo("tresorerie-paiements-hq")
        assertThat(key("2nd line review")).isEqualTo("nd-line-review")
    }

    @Test
    fun `a name without Latin letters takes the fallback`() {
        assertThat(key("أمانة السر")).isEqualTo("queue")
        assertThat(key("123")).isEqualTo("queue")
    }

    @Test
    fun `a taken key gets a number, within the longest key`() {
        assertThat(key("Desk", "desk")).isEqualTo("desk-2")
        assertThat(key("Desk", "desk", "desk-2")).isEqualTo("desk-3")
        val long = "a".repeat(150)
        assertThat(key(long)).hasSize(100)
        assertThat(key(long, "a".repeat(100))).hasSize(100).endsWith("-2")
    }

    @Test
    fun `every key keeps the form a typed key must have`() {
        listOf("Credit Desk", "-- x --", "Ünit 9", "a-", "نص a", "9 9 b 9").forEach {
            assertThat(key(it)).matches("^[a-z][a-z0-9-]{0,99}$").doesNotEndWith("-")
        }
    }
}
