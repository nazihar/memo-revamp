package com.memo.app

import android.Manifest
import android.app.KeyguardManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.core.graphics.createBitmap
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.time.Duration.Companion.seconds

private const val PHONE = "w411dp-h891dp-xhdpi"

/** The whole app on a pretended phone, against a server on this computer. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(application = TestApp::class, sdk = [36], qualifiers = PHONE)
abstract class PhoneTest {
    @get:Rule
    val screen = createEmptyComposeRule()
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

    /** Waits, and says what was on the page when it was in vain. */
    protected fun wait(
        what: String,
        until: () -> Boolean,
    ) = try {
        screen.waitUntil(what, WAIT) {
            // Lets the app's own work come through, also when the condition does not look at the page.
            screen.waitForIdle()
            until()
        }
    } catch (e: ComposeTimeoutException) {
        val shown = screen.onAllNodes(isRoot()).fetchSemanticsNodes().flatMap(::textsOf)
        throw AssertionError("Waited in vain for $what. On the page: $shown. Asked: ${server.asked.map { it.call }}", e)
    }

    private fun textsOf(node: SemanticsNode): List<String> =
        node.config
            .getOrNull(SemanticsProperties.Text)
            .orEmpty()
            .map { it.text } + node.children.flatMap(::textsOf)

    protected fun see(
        text: String,
        part: Boolean = false,
    ) = wait("“$text” on the page") {
        screen.onAllNodes(hasText(text, substring = part), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
    }

    protected fun gone(text: String) =
        wait("no “$text” on the page") {
            screen.onAllNodes(hasText(text)).fetchSemanticsNodes().isEmpty()
        }

    protected fun press(text: String) {
        see(text)
        // The last one is on top: a sheet's button over the page's.
        screen
            .onAllNodes(hasText(text))
            .onLast()
            .performScrollIfNeeded()
            .performClick()
    }

    protected fun seeIcon(label: String) =
        wait("“$label” on the page") { screen.onAllNodes(hasContentDescription(label)).fetchSemanticsNodes().isNotEmpty() }

    protected fun pressIcon(label: String) {
        seeIcon(label)
        screen.onAllNodes(hasContentDescription(label)).onFirst().performClick()
    }

    /** Into the field called [label]. */
    protected fun type(
        label: String,
        text: String,
    ) {
        val field = hasSetTextAction() and hasContentDescription(label)
        wait("the field “$label”") { screen.onAllNodes(field).fetchSemanticsNodes().isNotEmpty() }
        screen.onNode(field).performTextInput(text)
    }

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

    private fun SemanticsNodeInteraction.performScrollIfNeeded() =
        try {
            performScrollTo()
        } catch (_: AssertionError) {
            // Not in something that scrolls.
            this
        }

    private companion object {
        val WAIT = 10.seconds.inWholeMilliseconds
    }
}
