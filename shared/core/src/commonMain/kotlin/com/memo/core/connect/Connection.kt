package com.memo.core.connect

import com.memo.core.api.Api
import com.memo.core.api.AppException
import io.ktor.http.HttpMethod
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.StateFlow

/** Connecting this phone to an organisation, and ending it (board 1 and 10). */
class Connection internal constructor(
    private val signIn: SignIn,
    private val api: Api,
    private val confirming: Confirming,
) {
    val state: StateFlow<SignInState> get() = signIn.state

    /** Asks the address a person typed or scanned which organisation it is. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun find(address: String): Server = signIn.find(address)

    /** The page to open in the system's browser; [finish] takes the address it comes back with. */
    @Throws(AppException::class)
    fun begin(server: Server): SignInPage = signIn.begin(server)

    @Throws(AppException::class, CancellationException::class)
    suspend fun finish(callback: String) {
        signIn.finish(callback)
        try {
            // Nothing is saved on the phone before the organisation has said for how long.
            confirming.device()
        } catch (_: AppException) {
            // Asked again at the next check-in.
        }
    }

    /**
     * Signs this phone out: the server ends its sign-in, and the phone forgets everything. Without a connection the phone
     * still forgets, and the server ends the sign-in when it has gone unused.
     */
    @Throws(AppException::class, CancellationException::class)
    suspend fun signOut() {
        signIn.leaving = true
        try {
            api.ask(HttpMethod.Delete, "/api/v1/app/device")
        } catch (_: AppException) {
            // Whatever the server said, this phone keeps nothing.
        } finally {
            signIn.erase(signedOut = false)
        }
    }

    /** The person has read "This phone was signed out". */
    fun acknowledge() = signIn.acknowledge()

    /**
     * The key behind the saved memos is gone (the phone's lock was turned off, for example), so everything is erased and
     * the person signs in again.
     */
    @Throws(AppException::class, CancellationException::class)
    suspend fun eraseAfterLostKey() = signIn.erase(signedOut = true)
}
