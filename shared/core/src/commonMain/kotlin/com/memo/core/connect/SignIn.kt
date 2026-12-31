package com.memo.core.connect

import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.api.KEY_GONE
import com.memo.core.api.Place
import com.memo.core.api.Wire
import com.memo.core.api.coreJson
import com.memo.core.platform.PlatformParts
import com.memo.core.platform.base64Url
import com.memo.core.platform.secureRandom
import com.memo.core.platform.sha256Base64Url
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import io.ktor.http.parameters
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlin.concurrent.Volatile
import kotlin.time.Duration.Companion.seconds

private const val STATE_BYTES = 24
private const val VERIFIER_BYTES = 32
private const val NAME_MAX = 60
private const val SERVER_PATH = "/api/v1/app/server"

/** Renewed this long before it ends, so a slow request does not arrive with an ended token. */
private val RENEW_EARLY = 30.seconds

enum class SignInStage {
    /** No organisation yet. */
    NOT_CONNECTED,
    SIGNED_IN,

    /** It was signed in and no longer is: the phone was removed, or the sign-in ended. What it kept is erased. */
    SIGNED_OUT,
}

/** Who this phone is signed in to. */
data class SignInState(
    val stage: SignInStage,
    val server: Server? = null,
)

/** The app's own facts, for the server and for the page that asks "Connect this phone?". */
data class AppFacts(
    /** "1.0.0". */
    val version: String,
    /** `IOS` or `ANDROID`. */
    val platform: String,
    /** As the person knows it: "Farhana's iPhone". */
    val deviceName: String,
    /** The scheme the app is registered for, without the colon. */
    val callbackScheme: String,
    /** Debug builds only. */
    val allowLocalHttp: Boolean = false,
)

/**
 * Connecting, signing in, and the tokens (E01 design §1, §2). One renewal at a time, and a renewal that has begun runs to
 * its end even when the screen that asked has gone: its answer replaces the refresh token, which works only once.
 */
internal class SignIn(
    private val app: AppFacts,
    private val parts: PlatformParts,
    private val wire: Wire,
    private val clock: ServerClock,
    /** Erases the saved memos. */
    private val eraseSaved: () -> Unit,
) {
    private val renewing = Mutex()

    /** Held while the sign-in changes: a renewal that ends after a sign-out must not bring it back. */
    private val changing = Mutex()
    private val store = KeptSignIn(parts)
    private val kept get() = store.value
    val state: StateFlow<SignInState> get() = store.state
    val signedIn: Boolean get() = kept.tokens != null

    /** The person is signing out: a call the server refuses meanwhile does not mean that someone removed this phone. */
    @Volatile
    var leaving = false

    init {
        // Also what an erasing that was interrupted left behind.
        if (!signedIn) eraseSaved()
    }

    /** Asks the address who it is. Nothing is kept yet. */
    suspend fun find(typed: String): Server {
        val origin = serverOrigin(typed, app.allowLocalHttp)
        val response = wire.ask(Place(HttpMethod.Get, origin, SERVER_PATH))
        val answer =
            runCatching { coreJson.decodeFromString<ServerAnswer>(response.text) }
                .getOrNull()
                ?.takeIf { response.status == HttpStatusCode.OK && it.product == PRODUCT && staysHere(it) }
                ?: throw AppException(AppProblem.NOT_MEMO)
        if (answer.minimumAppVersion?.let { olderThan(app.version, it) } == true) {
            throw AppException(AppProblem.UPDATE_NEEDED)
        }
        return Server(
            origin = origin,
            organisation = answer.organisation,
            clientId = answer.clientId,
            redirectUri = answer.redirectUri,
            authorizationPath = answer.authorizationPath,
            tokenPath = answer.tokenPath,
        )
    }

    /** Paths on this address only, and only this app's own scheme: an answer cannot send the person elsewhere. */
    private fun staysHere(answer: ServerAnswer) =
        listOf(answer.authorizationPath, answer.tokenPath).all { it.startsWith("/") && !it.startsWith("//") } &&
            answer.redirectUri.substringBefore(":") == app.callbackScheme

    /** Makes this phone's key and the page to open in the browser. */
    fun begin(server: Server): SignInPage {
        val key = parts.deviceKey.create()
        val pending =
            Pending(server, secureRandom(STATE_BYTES).base64Url(), secureRandom(VERIFIER_BYTES).base64Url())
        store.keep(kept.copy(pending = pending))
        val query =
            parameters {
                append("response_type", "code")
                append("client_id", server.clientId)
                append("redirect_uri", server.redirectUri)
                append("code_challenge", pending.verifier.sha256Base64Url())
                append("code_challenge_method", "S256")
                append("state", pending.state)
                append("dpop_jkt", thumbprint(key))
                append("device_name", app.deviceName.trim().take(NAME_MAX))
                append("platform", app.platform)
            }
        return SignInPage(
            url = wire.address(server.origin, server.authorizationPath, query),
            callbackScheme = app.callbackScheme,
        )
    }

    /** The browser came back to the app with [callback]. */
    suspend fun finish(callback: String) {
        val pending = kept.pending
        val answer = runCatching { Url(callback).parameters }.getOrNull()
        // Another app may call the scheme too: an answer that is not to this question is ignored, and the question stays.
        if (pending == null || answer?.get("state") != pending.state) throw AppException(AppProblem.REFUSED)
        store.keep(kept.copy(pending = null))
        val code =
            answer["code"]
                ?: throw AppException(if (answer["error"] == "access_denied") AppProblem.DECLINED else AppProblem.REFUSED)
        val tokens =
            askForTokens(
                pending.server,
                mapOf(
                    "grant_type" to "authorization_code",
                    "client_id" to pending.server.clientId,
                    "code" to code,
                    "redirect_uri" to pending.server.redirectUri,
                    "code_verifier" to pending.verifier,
                ),
            )
        store.keep(Kept(server = pending.server, tokens = tokens))
    }

    fun server(): Server = kept.server ?: throw AppException(AppProblem.SIGNED_OUT)

    /** An access token that works now; [refused] is the one the server just said no to. */
    suspend fun accessToken(refused: String? = null): String {
        kept.tokens?.takeIf { it.usable(clock, refused) }?.let { return it.access }
        return withContext(NonCancellable + wire.work) {
            renewing.withLock {
                val now = kept.tokens ?: throw AppException(AppProblem.SIGNED_OUT)
                // Another request renewed it while this one waited.
                if (now.usable(clock, refused)) now.access else renew(server(), now).access
            }
        }
    }

    private suspend fun renew(
        server: Server,
        old: Tokens,
    ): Tokens {
        val form = mapOf("grant_type" to "refresh_token", "client_id" to server.clientId, "refresh_token" to old.refresh)
        val tokens =
            try {
                askForTokens(server, form)
            } catch (e: AppException) {
                if (e.reason != INVALID_GRANT && e.reason != KEY_GONE) throw e
                null
            }
        return changing.withLock {
            // Signed out while the answer was on its way: it changes nothing any more.
            val still = kept.tokens === old
            if (still && tokens != null) store.keep(kept.copy(tokens = tokens))
            if (still && tokens == null && !leaving) eraseAll(signedOut = true)
            tokens?.takeIf { still } ?: throw AppException(AppProblem.SIGNED_OUT)
        }
    }

    /** The token address, once more with a corrected clock when the proof was refused. */
    private suspend fun askForTokens(
        server: Server,
        form: Map<String, String>,
        again: Boolean = true,
    ): Tokens {
        val response = wire.sendForm(server.origin, server.tokenPath, form)
        if (response.status == HttpStatusCode.OK) {
            val answer = coreJson.decodeFromString<TokenAnswer>(response.text)
            return Tokens(answer.access, answer.refresh, clock.now() + answer.expiresIn.seconds)
        }
        val error = runCatching { coreJson.decodeFromString<TokenRefusal>(response.text).error }.getOrDefault("")
        // `Wire` has already set the clock by this answer's Date.
        if (error == "invalid_dpop_proof" && again) return askForTokens(server, form, again = false)
        throw if (error.isEmpty()) wire.problemOf(response) else AppException(AppProblem.REFUSED, reason = error)
    }

    /**
     * Forgets everything this phone holds: the keys first, so what is left on it can no longer be read even when erasing
     * the files is interrupted. With [only], nothing happens once that sign-in has ended or the person is ending it.
     */
    suspend fun erase(
        signedOut: Boolean,
        only: Server? = null,
    ) = withContext(NonCancellable) {
        changing.withLock { if (only == null || (kept.server === only && !leaving)) eraseAll(signedOut) }
    }

    private fun eraseAll(signedOut: Boolean) {
        val steps =
            listOf(
                parts.secrets::eraseAll,
                parts.deviceKey::erase,
                parts.biometricKey::erase,
                // Signed out first, then the files: nothing that is still arriving can be saved after them.
                store::forget,
                { if (signedOut) store.keep(Kept(signedOut = true)) },
                eraseSaved,
            )
        // One that fails does not keep the others from erasing. Files that are left are erased at the next start.
        steps.forEach { runCatching(it) }
        leaving = false
    }

    /** The person has read "This phone was signed out". */
    fun acknowledge() = store.keep(kept.copy(signedOut = false))

    private companion object {
        const val INVALID_GRANT = "invalid_grant"
    }
}

private fun Tokens.usable(
    clock: ServerClock,
    refused: String?,
) = access != refused && clock.now() < accessEndsAt - RENEW_EARLY
