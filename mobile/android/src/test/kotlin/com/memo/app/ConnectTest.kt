package com.memo.app

import android.app.KeyguardManager
import android.content.Intent
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.performTextInput
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

/** Connecting, signing in, the lock and signing out (boards 1, 9 and 10). */
class ConnectTest : PhoneTest() {
    @Test
    fun `connecting, signing in and the list`() {
        see("Connect to your organisation to start.")
        picture("01-connect")
        signIn()
        see("Use your fingerprint or face on this phone?")
        picture("01-biometrics")
        press("Not now, use a code instead")
        see("Overdue 2 days")
        see("Due tomorrow")
        picture("02-waiting")
    }

    @Test
    fun `signing in is enough, and the lock does not ask again`() {
        val token = server.answer("POST /api/v1/app/oauth/token")
        var locked = true
        server.on("POST /api/v1/app/oauth/token") {
            locked = app.lock.locked.value
            token
        }
        signIn()
        see("Use your fingerprint or face on this phone?")
        assert(!locked) { "the lock page could show before the lock opens" }
    }

    @Test
    fun `an answer nobody asked for does not open the lock`() {
        home()
        leaveFor(Duration.ofMinutes(2))
        see("Open")
        val back = Intent(Intent.ACTION_VIEW, "$CALLBACK_SCHEME:/connected?code=c0de&state=x".toUri())
        scenario.onActivity { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(it, back) }
        screen.waitForIdle()
        assert(app.lock.locked.value)
    }

    @Test
    fun `turning on fingerprint or face shows the prompt once and opens the list`() {
        server.on("PUT /api/v1/app/device/biometric-key", "")
        signIn()
        press("Use fingerprint or face")
        see("Term loan, Delta Textiles")
        assert(app.biometric.asked == 1)
        assert(server.calls("PUT /api/v1/app/device/biometric-key").size == 1)
    }

    @Test
    fun `an address that is not one`() {
        type("Your organisation’s web address", "not an address")
        press("Continue")
        see("Type the address you use on the web, for example memo.example.org.")
        picture("10-wrong-address")
    }

    @Test
    fun `another website`() {
        server.on("GET /api/v1/app/server", "<html></html>")
        type("Your organisation’s web address", server.address)
        press("Continue")
        see("This address is not Memo & Meetings. Check it with your administrator.")
    }

    @Test
    fun `an address that does not answer`() {
        server.online = false
        type("Your organisation’s web address", server.address)
        press("Continue")
        see("We could not reach this address. Check it and your connection, then try again.")
    }

    @Test
    fun `an app that is too old`() {
        server.on("GET /api/v1/app/server", Board.SERVER.replace("1.0.0", "9.0.0"))
        type("Your organisation’s web address", server.address)
        press("Continue")
        see("Update the app to continue")
        picture("10-update")
    }

    @Test
    fun `saying no on the page that asks`() {
        signIn("error=access_denied")
        see("This phone was not connected")
        picture("10-declined")
        press("Try again")
        see("Connect to your organisation to start.")
    }

    @Test
    fun `another app's answer does not sign anyone in`() {
        type("Your organisation’s web address", server.address)
        press("Continue")
        finishInBrowser("code=c0de&state=made-up&x=")
        see("Signing in was not finished. Try again.")
        assert(server.calls("POST /api/v1/app/oauth/token").isEmpty())
    }

    @Test
    fun `after a minute away the phone asks who is there`() {
        memo()
        leaveFor(Duration.ofSeconds(59))
        see("Who approves")
        leaveFor(Duration.ofSeconds(61))
        see("Locked")
        gone("Who approves")
        picture("09-lock")
        app.lock.open()
        // The same page is there again.
        see("Who approves")
    }

    @Test
    fun `without a screen lock no memo is shown`() {
        home()
        shadowOf(app.getSystemService(KeyguardManager::class.java)).setIsDeviceSecure(false)
        leaveFor(Duration.ofSeconds(1))
        see("Set a screen lock to continue")
        gone("Term loan, Delta Textiles")
        picture("99-no-screen-lock")
    }

    @Test
    fun `a phone that was removed forgets everything`() {
        memo()
        server.on("GET /api/v1/app/device") { refusal(401, "unauthenticated", "app-token-invalid") }
        server.on("POST /api/v1/app/oauth/token") { Reply("""{"error":"invalid_grant"}""", 400) }
        leaveFor(Duration.ofSeconds(1))
        see("This phone was signed out")
        picture("06-signed-out")
        press("Sign in again")
        see("Connect to your organisation to start.")
        assert(!app.noBackupFilesDir.resolve("saved").exists())
    }

    @Test
    fun `signing out, and nothing of the last person is left for the next`() {
        home()
        press("You")
        see("Farhana Rahman")
        see("farhana.rahman@example.org")
        picture("09-you")
        press("Sign out of this phone")
        see("Sign out of this phone?")
        press("Sign out")
        see("Connect to your organisation to start.")
        assert(server.calls("DELETE /api/v1/app/device").size == 1)
        server.on("POST /api/v1/inbox/tasks/query") { refusal(500, "server") }
        server.on("POST /api/v1/inbox/memos/query") { refusal(500, "server") }
        screen.onNode(hasSetTextAction()).performTextInput(server.address)
        press("Continue")
        finishInBrowser("code=c0de")
        press("Not now, use a code instead")
        see("This list could not be loaded")
        gone("Term loan, Delta Textiles")
    }

    private fun leaveFor(time: Duration) {
        scenario.moveToState(Lifecycle.State.CREATED)
        ShadowSystemClock.advanceBy(time)
        scenario.moveToState(Lifecycle.State.RESUMED)
    }
}
