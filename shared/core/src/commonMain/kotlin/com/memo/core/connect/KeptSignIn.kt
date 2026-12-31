package com.memo.core.connect

import com.memo.core.api.coreJson
import com.memo.core.platform.PlatformParts
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlin.concurrent.Volatile

private const val KEPT = "sign-in"

/** The sign-in as the phone's secret store holds it, and as the screens see it. */
internal class KeptSignIn(
    private val parts: PlatformParts,
) {
    @Volatile
    var value: Kept = read()
        private set
    private val current = MutableStateFlow(value.toState())
    val state: StateFlow<SignInState> = current

    /**
     * Holds from now on, also when the phone cannot write it (it is full, or its keys fail): the person goes on, and signs
     * in again after the app was closed.
     */
    fun keep(next: Kept) {
        try {
            parts.secrets.write(KEPT, coreJson.encodeToString(next).encodeToByteArray())
        } catch (_: Exception) {
            // Nothing to tell the person now: what they do works.
        }
        show(next)
    }

    /** The store was erased. */
    fun forget() = show(Kept())

    private fun show(next: Kept) {
        value = next
        current.value = next.toState()
    }

    private fun read(): Kept {
        val stored =
            parts.secrets.read(KEPT)?.let { bytes ->
                runCatching { coreJson.decodeFromString<Kept>(bytes.decodeToString()) }.getOrNull()
            }
        // Tokens without their key cannot be used: a restored phone, or a key the phone dropped.
        // One the phone cannot look for now may still be there: the next call finds out.
        val useless = stored?.tokens != null && runCatching { parts.deviceKey.current() == null }.getOrDefault(false)
        return if (useless) Kept(signedOut = true) else stored ?: Kept()
    }
}

private fun Kept.toState() =
    when {
        tokens != null -> SignInState(SignInStage.SIGNED_IN, server)
        signedOut -> SignInState(SignInStage.SIGNED_OUT)
        else -> SignInState(SignInStage.NOT_CONNECTED)
    }
