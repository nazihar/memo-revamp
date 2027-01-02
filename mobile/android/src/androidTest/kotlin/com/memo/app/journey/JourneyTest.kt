package com.memo.app.journey

import android.app.Activity
import android.app.Instrumentation.ActivityMonitor
import android.app.Instrumentation.ActivityResult
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.os.ParcelFileDescriptor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.accessibility.enableAccessibilityChecks
import androidx.compose.ui.test.performTextInput
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.apps.common.testing.accessibility.framework.AccessibilityCheckResult.AccessibilityCheckResultType.ERROR
import com.google.android.apps.common.testing.accessibility.framework.integrations.espresso.AccessibilityValidator
import com.memo.app.MainActivity
import com.memo.app.MemoApp
import com.memo.app.OnScreen
import com.memo.app.R
import com.memo.app.platform.KeystoreSecrets
import com.memo.core.platform.STORE_KEY
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.net.URL
import java.util.Locale
import java.util.UUID
import kotlin.concurrent.Volatile
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.seconds

private const val PIN = "2580"
private const val PORT = 8080

/**
 * The whole way on a phone, with the phone's own keys and files, against a server that `ci/e2e-stack.sh` started (E05 T3).
 * `ci/android-emulator-tests.sh` makes the server reachable from the emulator and hands over the demo people's secrets.
 */
@RunWith(AndroidJUnit4::class)
class JourneyTest : OnScreen(patience = 40.seconds) {
    private val phone = InstrumentationRegistry.getInstrumentation()
    private val app = phone.targetContext.applicationContext as MemoApp
    private val demo = Demo(given("demoPassword"), given("demoAuthenticator"))
    private val line = Line(PORT)
    private val browser = Browser()
    private val hard = mutableSetOf<String>()
    private lateinit var scenario: ActivityScenario<MainActivity>

    private fun given(name: String) =
        assertNotNull(InstrumentationRegistry.getArguments().getString(name), "$name: run ci/android-emulator-tests.sh")

    private fun colleague(name: String) = Colleague("http://localhost:$PORT", demo, "$name@demo.example")

    @Before
    fun start() {
        shell("locksettings set-pin $PIN")
        phone.addMonitor(browser)
        scenario = ActivityScenario.launch(MainActivity::class.java)
        // Before every press, all that is on the page: names, sizes and contrast. Android 14 and later can tell.
        screen.enableAccessibilityChecks(
            AccessibilityValidator().setRunChecksFromRootView(true).setThrowExceptionFor(null).addCheckListener { _, results ->
                hard += results.filter { it.type == ERROR }.map { "${it.getMessage(Locale.ENGLISH)} ${it.element?.text ?: it.element}" }
            },
        )
    }

    @After
    fun stop() {
        scenario.close()
        // A test that failed half-way leaves the phone signed in, and the next one would fail for that alone.
        runBlocking { app.core.connection.signOut() }
        phone.removeMonitor(browser)
        line.close()
        shell("locksettings clear --old $PIN")
    }

    @Test
    fun aMemoIsReturnedSentAgainAndApproved() {
        val subject = "Phone journey ${UUID.randomUUID()}"
        val author = colleague("user")
        val approver = colleague("head.credit")
        val memo = author.sendMemo(subject, approver, annex())
        connect(approver)

        open(subject)
        read("annex.pdf")
        press(words(R.string.act_return))
        type(words(R.string.remark_return), "Please add the annex.")
        press(words(R.string.act_return))
        see(words(R.string.done_return))
        assertEquals("RETURNED", author.memo(memo).getString("status"))

        author.sendAgain(memo)
        press(words(R.string.back_to_memos))
        comeBack()
        open(subject)
        line.loseAnswerTo("/approve")
        press(words(R.string.action_approve))
        see(words(R.string.on_the_memo))
        press(words(R.string.action_approve))
        see(words(R.string.not_sent_title), part = true)
        assertEquals("APPROVED", author.memo(memo).getString("status"), "the server had it all along")
        line.mend()
        press(words(R.string.try_again))
        see(words(R.string.done_approve))

        press(words(R.string.back_to_memos))
        leave()
        assertEquals(emptySet(), hard, "hard to use with a screen reader or weak eyes")
    }

    @Test
    fun aRemovedPhoneKeepsNothing() {
        val subject = "Phone journey ${UUID.randomUUID()}"
        val approver = colleague("director")
        colleague("user").sendMemo(subject, approver, annex())
        connect(approver)
        open(subject)
        read("annex.pdf")

        back()
        line.cut()
        comeBack()
        see(words(R.string.offline_title), part = true)
        open(subject)
        read("annex.pdf")
        back()
        val kept = app.noBackupFilesDir.resolve("secrets")
        val copy = app.cacheDir.resolve("copy").also { kept.copyRecursively(it, overwrite = true) }
        assertTrue(savedFiles().isNotEmpty(), "the memo is on the phone")
        assertNotNull(KeystoreSecrets(copy) { false }.read(STORE_KEY), "a copy opens while the phone has its keys")

        approver.removePhones()
        line.mend()
        comeBack()
        see(words(R.string.signed_out_title))
        assertEquals(emptyList(), savedFiles())
        assertEquals(listOf("sign-in"), kept.list()?.toList(), "only that it was signed out")
        copy.list()?.forEach { assertNull(KeystoreSecrets(copy) { false }.read(it), "$it, from a copy made before") }
        copy.deleteRecursively()
        press(words(R.string.signed_out_button))
        see(words(R.string.connect_lead))
        assertEquals(emptySet(), hard, "hard to use with a screen reader or weak eyes")
    }

    /** Types the address; [person] signs in and allows it in the browser. */
    private fun connect(person: Colleague) {
        // Those of an earlier run against the same server.
        person.removePhones()
        see(words(R.string.connect_lead))
        screen.onNode(hasSetTextAction()).performTextInput(line.address)
        press(words(R.string.connect_continue))
        wait("the browser to open") { browser.page != null }
        val back = person.connect(URL(browser.page))
        scenario.onActivity { phone.callActivityOnNewIntent(it, Intent(Intent.ACTION_VIEW, back.toUri())) }
        see(words(R.string.tab_memos))
        assertEquals(1, person.phones())
    }

    private fun open(subject: String) {
        press(subject)
        see(words(R.string.who_approves))
    }

    /** Opens [file], sees its page, and comes back to the memo. */
    private fun read(file: String) {
        press(words(R.string.memo_attachments))
        press(file)
        see(words(R.string.page_of).format(1, 1))
        back()
        see(file)
        back()
        see(words(R.string.who_approves))
    }

    /** Away for a moment, as when the person looks at another app. */
    private fun comeBack() {
        scenario.moveToState(Lifecycle.State.CREATED)
        scenario.moveToState(Lifecycle.State.RESUMED)
    }

    private fun back() {
        scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
        screen.waitForIdle()
    }

    private fun leave() {
        press(words(R.string.tab_you))
        press(words(R.string.you_sign_out))
        press(words(R.string.you_sign_out_yes))
        see(words(R.string.connect_lead))
    }

    private fun savedFiles() =
        app.noBackupFilesDir
            .resolve("saved")
            .walk()
            .filter { it.isFile }
            .toList()

    /** One page, blue. */
    private fun annex(): ByteArray =
        PdfDocument().run {
            val page = startPage(PdfDocument.PageInfo.Builder(300, 400, 1).create())
            page.canvas.drawRect(50f, 50f, 250f, 350f, Paint().apply { color = Color.BLUE })
            finishPage(page)
            ByteArrayOutputStream()
                .also {
                    writeTo(it)
                    close()
                }.toByteArray()
        }

    private fun words(id: Int) = phone.targetContext.getString(id)

    private fun shell(command: String) {
        ParcelFileDescriptor.AutoCloseInputStream(phone.uiAutomation.executeShellCommand(command)).use { it.readBytes() }
    }

    /** Stands in for the phone's browser: keeps the page the app asks for, and opens nothing. */
    private class Browser : ActivityMonitor() {
        @Volatile
        var page: String? = null

        override fun onStartActivity(intent: Intent): ActivityResult? {
            val address = intent.dataString?.takeIf { intent.action == Intent.ACTION_VIEW } ?: return null
            page = address
            return ActivityResult(Activity.RESULT_OK, null)
        }
    }
}
