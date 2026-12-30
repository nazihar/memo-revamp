package com.memo.app

import android.os.ParcelFileDescriptor
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

private const val PIN = "2580"
private const val WAIT = 20_000L

/** The app itself starts on a phone, with the real parts. A phone with no screen lock is not let in. */
@RunWith(AndroidJUnit4::class)
@OptIn(ExperimentalTestApi::class)
class StartTest {
    @get:Rule
    val screen = createEmptyComposeRule()
    private val phone = InstrumentationRegistry.getInstrumentation()

    @After
    fun noLock() = shell("locksettings clear --old $PIN")

    @Test
    fun itAsksForAScreenLockAndThenForTheAddress() {
        ActivityScenario.launch(MainActivity::class.java).use {
            screen.waitUntilAtLeastOneExists(hasText(words(R.string.no_lock_title)), WAIT)
        }
        shell("locksettings set-pin $PIN")
        ActivityScenario.launch(MainActivity::class.java).use {
            screen.waitUntilAtLeastOneExists(hasText(words(R.string.connect_lead)), WAIT)
        }
    }

    private fun words(id: Int) = phone.targetContext.getString(id)

    private fun shell(command: String) =
        ParcelFileDescriptor
            .AutoCloseInputStream(phone.uiAutomation.executeShellCommand(command))
            .use { it.readBytes() }
            .let { }
}
