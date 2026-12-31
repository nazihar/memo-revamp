package com.memo.app

import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.net.toUri
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.memo.app.connect.ConnectModel
import com.memo.app.connect.ConnectTrouble
import com.memo.app.look.ForgetfulKeyboard
import com.memo.app.look.MemoTheme
import com.memo.app.look.OnlyDirectTouches
import com.memo.app.platform.askToUnlock
import com.memo.app.platform.phoneHasLock
import kotlinx.coroutines.launch

private const val MESSAGE_NUMBER = "google.message_id"

class MainActivity : FragmentActivity() {
    private val app get() = application as MemoApp
    private val connect: ConnectModel by lazy {
        val factory = viewModelFactory { initializer { ConnectModel(app.core, app.notifications) { app.lock.open() } } }
        ViewModelProvider(this, factory)[ConnectModel::class.java]
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        allowScreenshots(false)
        hideFromRecents()
        hideOtherWindows()
        if (savedInstanceState == null) comeBack(intent)
        setContent {
            MemoTheme {
                OnlyDirectTouches()
                ForgetfulKeyboard {
                    AppScreen(
                        app = app,
                        connect = connect,
                        phone = phoneActions(),
                    )
                }
            }
        }
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { connect.pages.collect { openSignIn(it.url) } }
        }
        lifecycleScope.launch {
            app.core.confirming.screenshotsAllowed
                .collect(::allowScreenshots)
        }
    }

    private fun phoneActions() =
        PhoneActions(
            hasLock = { phoneHasLock(this) },
            unlock = { askToUnlock(this) { app.lock.open() } },
            openWeb = { start(Intent(Intent.ACTION_VIEW, it.toUri()).addCategory(Intent.CATEGORY_BROWSABLE)) },
            openStore = { start(Intent(Intent.ACTION_VIEW, "market://details?id=$CALLBACK_SCHEME".toUri())) },
            openLockSettings = { start(Intent(Settings.ACTION_SECURITY_SETTINGS)) },
            openNotificationSettings = {
                start(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            },
        )

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        comeBack(intent)
    }

    override fun onStart() {
        super.onStart()
        app.activity.value = this
        app.lock.returned()
        connect.cameBack()
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) app.lock.left()
        if (app.activity.value === this) app.activity.value = null
    }

    /**
     * Signing in brought the person back from the browser, and the core checks that the answer is to its own question. Or
     * they touched a notification: Google leaves its message's number, and it says no more than that there is news.
     */
    private fun comeBack(intent: Intent?) {
        if (intent?.hasExtra(MESSAGE_NUMBER) == true) app.fromNotification.value = true
        val answer = intent?.data?.takeIf { it.scheme == CALLBACK_SCHEME } ?: return
        connect.finish(answer.toString())
    }

    /** The system's browser, in a tab of its own that keeps nothing afterwards (RFC 8252). */
    private fun openSignIn(url: String) {
        try {
            CustomTabsIntent
                .Builder()
                .setShowTitle(true)
                .setEphemeralBrowsingEnabled(true)
                .setShareState(CustomTabsIntent.SHARE_STATE_OFF)
                .build()
                .launchUrl(this, url.toUri())
        } catch (_: ActivityNotFoundException) {
            connect.stopped(ConnectTrouble.NO_BROWSER)
        }
    }

    /** A phone without the app this needs stays on the page, which says what to do. */
    private fun start(intent: Intent) {
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(this, R.string.nothing_opens, Toast.LENGTH_LONG).show()
        }
    }

    /** The list of open apps never shows a memo (board 9). Before Android 13, [allowScreenshots] sees to it. */
    private fun hideFromRecents() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            setRecentsScreenshotEnabled(false)
        }
    }

    /** As the organisation says. Before Android 13 never, because the list of open apps would show the memo. */
    private fun allowScreenshots(allowed: Boolean) {
        val open = allowed && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
        window.setFlags(if (open) 0 else WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
    }

    /**
     * Another app's window over this one could show a different memo than the one being approved. Android 10 and 11 cannot
     * hide them; there a press that came through one does not count ([OnlyDirectTouches]).
     */
    private fun hideOtherWindows() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) window.setHideOverlayWindows(true)
    }
}
