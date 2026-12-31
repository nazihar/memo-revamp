package com.memo.app.platform

import android.annotation.SuppressLint
import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.memo.app.MemoApp
import com.memo.core.api.AppException
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.time.Duration.Companion.seconds

/** The line that the server's notifications come by. The tests have one of their own. */
interface MessageLine {
    /** Whether this phone, and this build of the app, have it. */
    val works: Boolean

    /** Asks for this phone's address; [PushMessages] passes it to the server, every time. */
    fun open()

    fun close()
}

/** Google's, which has to be there for Android to wake an app that is closed (ADR-0091). */
class GoogleLine(
    private val context: Context,
) : MessageLine {
    override val works: Boolean
        get() =
            FirebaseApp.getApps(context).isNotEmpty() &&
                GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS

    // Without a connection nothing happens, and the next start asks again.
    override fun open() {
        if (works) FirebaseMessaging.getInstance().register()
    }

    override fun close() {
        if (works) FirebaseMessaging.getInstance().unregister()
    }
}

/** Android lets a message take about twenty seconds. */
private val LONGEST = 15.seconds

/**
 * What comes by Google's line while the app is closed. A count is shown by Android itself, from the message alone. While
 * the app is open, its own pages say what is new.
 *
 * The address is the installation's own ID, given to [onRegistered]. The older token of `onNewToken` is not used.
 */
@SuppressLint("MissingFirebaseInstanceTokenRefresh")
class PushMessages : FirebaseMessagingService() {
    private val push get() = (application as MemoApp).core.push

    override fun onRegistered(installationId: String) = finish { push.register(installationId) }

    /** "See whether you still belong": a phone that was removed hears it from its own server, and erases itself. */
    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data["memo"] == "check") finish { push.check() }
    }

    /** Google calls on a thread of its own, and the phone may sleep again as soon as it is let go. */
    private fun finish(work: suspend () -> Unit) =
        runBlocking {
            try {
                withTimeoutOrNull(LONGEST) { work() }
            } catch (_: AppException) {
                // No connection, or this phone was just signed out. The next start does the same again.
            }
            Unit
        }
}
