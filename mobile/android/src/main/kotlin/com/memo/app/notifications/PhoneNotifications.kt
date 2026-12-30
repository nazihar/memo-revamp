package com.memo.app.notifications

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.runtime.Composable
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.memo.app.platform.MessageLine
import com.memo.core.connect.DeviceInfo
import com.memo.core.notifications.Push

/** Notifications on this phone: what the person wants, what Android allows, and the line they come by. */
class PhoneNotifications(
    private val context: Context,
    private val push: Push,
    private val line: MessageLine,
) {
    private val system get() = NotificationManagerCompat.from(context)
    val allowed: Boolean get() = system.areNotificationsEnabled()
    val on: Boolean get() = push.wanted && allowed

    fun canCome(device: DeviceInfo) = device.pushAvailable && line.works

    /** Asked once for each person who signs in; afterwards the switch on You is there. */
    fun shouldAsk(device: DeviceInfo) = canCome(device) && !push.asked

    /** The person's answer on the page, or on Android's own question after it. */
    fun answer(yes: Boolean) {
        push.answer(yes)
        if (yes) line.open()
    }

    suspend fun turnOff() {
        push.turnOff()
        line.close()
    }

    /** At every start and return. The address is given again, since the server forgets one that it was not given for long. */
    fun cameBack(device: DeviceInfo) {
        if (push.wanted && canCome(device)) line.open()
    }

    /** Nobody is signed in here any more: Google need not know this phone. */
    fun signedOut() = line.close()

    /** The person is in the app and sees for themselves what is new. */
    fun clear() = system.cancelAll()
}

/** Asks Android's own question where it has one, and says whether notifications may be shown. */
@Composable
fun rememberAskAndroid(
    notifications: PhoneNotifications,
    onAnswer: (Boolean) -> Unit,
): (Context) -> Unit {
    val question = rememberLauncherForActivityResult(RequestPermission(), onAnswer)
    return { context ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            question.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            onAnswer(notifications.allowed)
        }
    }
}
