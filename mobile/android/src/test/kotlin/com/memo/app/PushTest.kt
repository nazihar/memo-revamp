package com.memo.app

import android.Manifest
import android.app.NotificationManager
import android.content.Intent
import android.provider.Settings
import androidx.lifecycle.Lifecycle
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Before
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

private const val PUSH = "/api/v1/app/device/push"

/** The question before Android's own, the switch on You, and coming in from a notification (boards 9 and 10). */
class PushTest : PhoneTest() {
    private val system = shadowOf(app.getSystemService(NotificationManager::class.java))

    @Before
    fun pushOnTheServer() {
        server.on("GET /api/v1/app/device", Board.device(on = false, push = true))
        server.on("DELETE $PUSH", "")
        system.setNotificationsEnabled(true)
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
    }

    @Test
    fun `asked once, after the fingerprint page`() {
        signIn()
        press("Not now, use a code instead")
        see("Know when something needs you?")
        see("Your phone only says how many new items you have. It never names a memo or a person.")
        picture("10-notifications")
        assertFalse(app.messages.open)
        press("Turn on notifications")
        see("Term loan, Delta Textiles")
        assertTrue(app.messages.open)
        val before = app.messages.opened
        restart()
        see("Term loan, Delta Textiles")
        gone("Know when something needs you?")
        // The address is given again at every start.
        wait("Google’s line") { app.messages.opened > before }
    }

    @Test
    fun `not now, and the switch on You afterwards`() {
        toYou("Not now")
        assertFalse(app.messages.open)
        see("They never name a memo or a person")
        picture("09-you-notifications")
        press("Notifications on this phone")
        wait("Google’s line") { app.messages.open }
        press("Notifications on this phone")
        asked("DELETE $PUSH")
        wait("Google’s line") { !app.messages.open }
    }

    @Test
    fun `turning off without a connection says so and stays on`() {
        toYou("Turn on notifications")
        server.on("DELETE $PUSH") { refusal(503, "unavailable") }
        press("Notifications on this phone")
        asked("DELETE $PUSH")
        screen.waitForIdle()
        assertTrue(app.messages.open)
        assertTrue(app.core.push.wanted)
    }

    @Test
    fun `when Android refuses, the switch leads to its settings`() {
        toYou("Not now")
        system.setNotificationsEnabled(false)
        press("Notifications on this phone")
        see("Turned off in your phone’s settings")
        assertFalse(app.messages.open)
        press("Notifications on this phone")
        assertEquals(Settings.ACTION_APP_NOTIFICATION_SETTINGS, shadowOf(app).nextStartedActivity.action)
        system.setNotificationsEnabled(true)
        scenario.moveToState(Lifecycle.State.CREATED)
        scenario.moveToState(Lifecycle.State.RESUMED)
        see("They never name a memo or a person")
    }

    @Test
    fun `a server without notifications is not spoken of`() {
        server.on("GET /api/v1/app/device", Board.device(on = false))
        home()
        press("You")
        see("Farhana Rahman")
        see("Sign out of this phone")
        gone("Notifications on this phone")
    }

    @Test
    fun `after signing out Google need not know the phone`() {
        toYou("Turn on notifications")
        press("Sign out of this phone")
        press("Sign out")
        see("Connect to your organisation to start.")
        assertFalse(app.messages.open)
    }

    @Test
    fun `touching a notification opens the Notifications tab`() {
        toYou("Turn on notifications")
        val touched = Intent(Intent.ACTION_MAIN).putExtra("google.message_id", "0:1")
        scenario.onActivity { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(it, touched) }
        see("Memo CR/2026/0142 is waiting for your approval")
    }

    private fun toYou(answer: String) {
        signIn()
        press("Not now, use a code instead")
        press(answer)
        press("You")
        see("Farhana Rahman")
        see("Notifications on this phone")
    }
}
