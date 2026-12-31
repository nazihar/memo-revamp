package com.memo.app

import android.Manifest
import android.app.KeyguardManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import androidx.core.graphics.createBitmap
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Before
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

private const val PHONE = "w411dp-h891dp-xhdpi"

/** The whole app on a pretended phone, against a server on this computer. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(application = TestApp::class, sdk = [36], qualifiers = PHONE)
abstract class PhoneTest : OnScreen() {
    protected val server = FakeServer()
    protected val app: TestApp = ApplicationProvider.getApplicationContext()
    protected lateinit var scenario: ActivityScenario<MainActivity>

    @Before
    fun start() {
        shadowOf(app.getSystemService(KeyguardManager::class.java)).setIsDeviceSecure(true)
        // A phone gives it when the app is installed.
        shadowOf(app).grantPermissions(Manifest.permission.HIDE_OVERLAY_WINDOWS)
        launch()
    }

    protected fun launch() {
        scenario = ActivityScenario.launch(MainActivity::class.java)
    }

    /** The app closed and opened again, the phone unlocked. */
    protected fun restart() {
        scenario.close()
        launch()
        app.lock.open()
    }

    @After
    fun stop() {
        scenario.close()
        server.close()
    }

    override fun clue() = "Asked: ${server.asked.map { it.call }}"

    /** The phone's back button or gesture. */
    protected fun back() {
        scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        screen.waitForIdle()
    }

    /** Opens the memo of the drawings. */
    protected fun memo() {
        home()
        press("Term loan, Delta Textiles")
        see("Who approves")
    }

    protected fun asked(call: String) = wait("the server to be asked $call") { server.calls(call).isNotEmpty() }

    /** Types the address, and answers as the browser does after signing in. */
    protected fun signIn(answer: String = "code=c0de") {
        see("Continue")
        screen.onNode(hasSetTextAction()).performTextInput(server.address)
        press("Continue")
        finishInBrowser(answer)
    }

    protected fun finishInBrowser(answer: String) {
        var page: Intent? = null
        wait("the browser to open") {
            page = shadowOf(app).nextStartedActivity
            page?.data != null
        }
        val state = page?.data?.getQueryParameter("state")
        val back = Intent(Intent.ACTION_VIEW, "$CALLBACK_SCHEME:/connected?$answer&state=$state".toUri())
        scenario.onActivity { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(it, back) }
    }

    /** Signed in, past the fingerprint page, with the lists on screen. */
    protected fun home() {
        signIn()
        press("Not now, use a code instead")
        see("Term loan, Delta Textiles")
    }

    /** A picture to compare with the drawings, in build/pictures. */
    protected fun picture(name: String) {
        screen.waitForIdle()
        reachable(name)
        val roots = screen.onAllNodes(isRoot()).fetchSemanticsNodes().map { (it.root as ViewRootForTest).view.rootView }
        val over = screen.onAllNodes(isDialog()).fetchSemanticsNodes().map { (it.root as ViewRootForTest).view.rootView }
        val page = roots.first { it !in over }
        val image = createBitmap(page.width, page.height)
        // A sheet or a question has a window of its own, over a darkened page.
        listOf(page).plus(over).distinct().forEachIndexed { index, view ->
            val canvas = Canvas(image)
            if (index > 0) canvas.translate((page.width - view.width) / 2f, (page.height - view.height) / 2f)
            view.draw(canvas)
        }
        val file = File("build/pictures/$name.png").apply { parentFile?.mkdirs() }
        file.outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** Everything one can press says what it is to a screen reader, and is large enough for a finger. */
    private fun reachable(page: String) {
        val finger = with(screen.density) { FINGER.toPx() } - 1
        val poor =
            screen.onAllNodes(hasClickAction()).fetchSemanticsNodes().filterNot { node ->
                val place = node.touchBoundsInRoot
                NAMES.any { it in node.config } && place.width >= finger && place.height >= finger
            }
        assert(poor.isEmpty()) { "On $page: ${poor.map { "${it.touchBoundsInRoot} ${it.config}" }}" }
    }

    private companion object {
        val FINGER = 48.dp
        val NAMES = listOf(SemanticsProperties.Text, SemanticsProperties.ContentDescription, SemanticsProperties.EditableText)
    }
}
