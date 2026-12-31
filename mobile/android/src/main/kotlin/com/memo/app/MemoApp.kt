package com.memo.app

import android.app.Application
import android.app.KeyguardManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import com.memo.app.notifications.PhoneNotifications
import com.memo.app.platform.AppLock
import com.memo.app.platform.CurrentActivity
import com.memo.app.platform.GcmSealer
import com.memo.app.platform.GoogleLine
import com.memo.app.platform.KeystoreBiometricKey
import com.memo.app.platform.KeystoreDeviceKey
import com.memo.app.platform.KeystoreSecrets
import com.memo.app.platform.MessageLine
import com.memo.core.MemoCore
import com.memo.core.connect.AppFacts
import com.memo.core.platform.PlatformParts
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.time.Duration.Companion.milliseconds

const val CALLBACK_SCHEME = "com.memo.app"

/** The server names it in every notification. */
private const val NEWS = "news"

/** What lives as long as the app does. */
open class MemoApp : Application() {
    val activity = CurrentActivity()
    val lock = AppLock { SystemClock.elapsedRealtime().milliseconds }
    val core: MemoCore by lazy {
        MemoCore(
            AppFacts(
                version = BuildConfig.VERSION_NAME,
                platform = "ANDROID",
                deviceName = deviceName(),
                callbackScheme = CALLBACK_SCHEME,
                allowLocalHttp = BuildConfig.DEBUG,
            ),
            parts(),
        )
    }

    val notifications: PhoneNotifications by lazy { PhoneNotifications(this, core.push, line()) }

    /** A notification was touched, and its tab is still to be opened. */
    val fromNotification = MutableStateFlow(false)

    override fun onCreate() {
        super.onCreate()
        val news = NotificationChannel(NEWS, getString(R.string.channel_news), NotificationManager.IMPORTANCE_DEFAULT)
        getSystemService(NotificationManager::class.java).createNotificationChannel(news)
    }

    protected open fun line(): MessageLine = GoogleLine(this)

    /** The phone's own keys and folders; the tests have others. */
    protected open fun parts(): PlatformParts =
        PlatformParts(
            deviceKey = KeystoreDeviceKey(),
            biometricKey = KeystoreBiometricKey(this, activity),
            sealer = GcmSealer,
            secrets = KeystoreSecrets(noBackupFilesDir.resolve("secrets"), getSystemService(KeyguardManager::class.java)::isDeviceLocked),
            savedFolder = noBackupFilesDir.resolve("saved").path,
        )

    /** The name its owner gave it, which they know it by in the list on My security; otherwise the model. */
    private fun deviceName(): String =
        Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME)?.takeIf { it.isNotBlank() }
            ?: Build.MODEL
}
