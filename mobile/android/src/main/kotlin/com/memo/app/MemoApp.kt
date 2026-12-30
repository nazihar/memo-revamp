package com.memo.app

import android.app.Application
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import com.memo.app.platform.AppLock
import com.memo.app.platform.CurrentActivity
import com.memo.app.platform.GcmSealer
import com.memo.app.platform.KeystoreBiometricKey
import com.memo.app.platform.KeystoreDeviceKey
import com.memo.app.platform.KeystoreSecrets
import com.memo.core.MemoCore
import com.memo.core.connect.AppFacts
import com.memo.core.platform.PlatformParts
import kotlin.time.Duration.Companion.milliseconds

const val CALLBACK_SCHEME = "com.memo.app"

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

    /** The phone's own keys and folders; the tests have others. */
    protected open fun parts(): PlatformParts =
        PlatformParts(
            deviceKey = KeystoreDeviceKey(),
            biometricKey = KeystoreBiometricKey(this, activity),
            sealer = GcmSealer,
            secrets = KeystoreSecrets(noBackupFilesDir.resolve("secrets")),
            savedFolder = noBackupFilesDir.resolve("saved").path,
        )

    /** The name its owner gave it, which they know it by in the list on My security; otherwise the model. */
    private fun deviceName(): String =
        Settings.Global.getString(contentResolver, Settings.Global.DEVICE_NAME)?.takeIf { it.isNotBlank() }
            ?: Build.MODEL
}
