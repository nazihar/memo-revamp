package com.memo.app

import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** The same pages in the dark, with the largest letters, and from right to left. */
class LooksTest : PhoneTest() {
    @Test
    @Config(qualifiers = "+night")
    fun `in the dark`() {
        memo()
        picture("20-dark-memo")
        press("Recommend")
        see("Farhana Rahman, Head of Credit")
        picture("20-dark-recommend")
        back()
        back()
        see("Overdue 2 days")
        picture("20-dark-list")
    }

    @Test
    fun `with the largest letters every button can still be reached`() {
        RuntimeEnvironment.setFontScale(2f)
        restart()
        memo()
        see("Return")
        see("Recommend")
        picture("21-large-memo")
        press("Recommend")
        press("Recommend with fingerprint or face")
        see("CR/2026/0142 is now with Shirin Akter.")
    }

    @Test
    @Config(qualifiers = "+iw-ldrtl")
    fun `from right to left`() {
        memo()
        picture("22-right-to-left-memo")
        back()
        see("Overdue 2 days")
        picture("22-right-to-left-list")
    }
}
