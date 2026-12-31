package com.memo.core.notifications

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.Call
import com.memo.core.api.coreJson
import com.memo.core.connect.SignIn
import com.memo.core.platform.SecretStore
import io.ktor.http.HttpMethod
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.Serializable

private const val PATH = "/api/v1/app/device/push"
private const val WANTED = "push"

@Serializable
private data class PushAddress(
    val address: String,
)

/** Notifications on this phone (E04 design §1, §2). They say how many new items there are and nothing about them. */
class Push internal constructor(
    private val api: Api,
    private val signIn: SignIn,
    private val secrets: SecretStore,
) {
    /** The person has answered on this phone. Forgotten when it is signed out, so the next person is asked. */
    val asked: Boolean get() = signIn.signedIn && secrets.read(WANTED) != null

    /** They said yes. */
    val wanted: Boolean get() = signIn.signedIn && secrets.read(WANTED).contentEquals(YES)

    /** The person's answer. After a yes [register] follows, once the phone has its address. Asked again if it was not kept. */
    fun answer(yes: Boolean) {
        try {
            secrets.write(WANTED, if (yes) YES else NO)
        } catch (_: Exception) {
            // A full phone, or keys that fail: the switch shows what is kept.
        }
    }

    /** Where Apple or Google reach this phone. Told at every start, because it changes at times; nothing when it is not wanted. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun register(address: String) {
        if (wanted) api.ask(HttpMethod.Put, PATH, Call(body = coreJson.encodeToString(PushAddress(address))))
    }

    /** The server stops first: when it cannot be told, notifications stay on and the switch says so. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun turnOff() {
        api.ask(HttpMethod.Delete, PATH)
        answer(yes = false)
    }

    /**
     * The server asked this phone to get in touch ("memo": "check"). It is a hint anyone could forge, so it erases
     * nothing: only this phone's own server does, by refusing to renew its sign-in.
     */
    @Throws(AppException::class, CancellationException::class)
    suspend fun check() {
        if (signIn.signedIn) signIn.accessToken(refused = signIn.accessToken())
    }

    private companion object {
        val YES = byteArrayOf(1)
        val NO = byteArrayOf(0)
    }
}
