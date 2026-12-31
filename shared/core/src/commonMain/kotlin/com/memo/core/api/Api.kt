package com.memo.core.api

import com.memo.core.connect.Server
import com.memo.core.connect.SignIn
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.isSuccess

private const val TOKEN_INVALID = "app-token-invalid"

/** The server's API as the signed-in person: a call whose token ended is renewed and repeated once. */
internal class Api(
    private val wire: Wire,
    private val signIn: SignIn,
) {
    suspend inline fun <reified T> get(
        path: String,
        call: Call = Call(),
    ): T = decode(ask(HttpMethod.Get, path, call))

    suspend inline fun <reified T> post(
        path: String,
        call: Call = Call(),
    ): T = decode(ask(HttpMethod.Post, path, call))

    inline fun <reified T> decode(text: String): T =
        runCatching { coreJson.decodeFromString<T>(text) }.getOrElse { throw AppException(AppProblem.SERVER, cause = it) }

    /** The answer's text; anything but success is an [AppException]. */
    suspend fun ask(
        method: HttpMethod,
        path: String,
        call: Call = Call(),
    ): String = stream(method, path, call) { it.bodyAsText() }

    suspend fun <T> stream(
        method: HttpMethod,
        path: String,
        call: Call = Call(),
        read: suspend (HttpResponse) -> T,
    ): T {
        val server = signIn.server()
        val place = Place(method, server.origin, path)
        val token = signIn.accessToken()
        val answer =
            try {
                answer(place, call, token, read)
            } catch (e: AppException) {
                // A call whose key was erased under it also looks like no network.
                sameSignIn(server)
                if (e.reason != KEY_GONE) throw e
                signIn.erase(signedOut = true, only = server)
                throw AppException(AppProblem.SIGNED_OUT, cause = e)
            }
        sameSignIn(server)
        return answer
    }

    /** Signed out while a call was on its way, perhaps in again as someone else: its answer is for nobody now. */
    private fun sameSignIn(server: Server) {
        if (signIn.server() !== server) throw AppException(AppProblem.SIGNED_OUT)
    }

    private suspend fun <T> answer(
        place: Place,
        call: Call,
        token: String,
        read: suspend (HttpResponse) -> T,
    ): T =
        when (val first = attempt(place, call, token, read)) {
            is Tried.Done -> {
                first.value
            }

            is Tried.Refused -> {
                if (!first.tokenEnded) throw first.problem
                when (val second = attempt(place, call, signIn.accessToken(refused = token), read)) {
                    is Tried.Done -> second.value
                    is Tried.Refused -> throw second.problem
                }
            }
        }

    private suspend fun <T> attempt(
        place: Place,
        call: Call,
        token: String,
        read: suspend (HttpResponse) -> T,
    ): Tried<T> =
        wire.open(place, call, token) { response ->
            if (response.status.isSuccess()) {
                Tried.Done(read(response))
            } else {
                val problem = wire.problemOf(Answer(response.status, response.bodyAsText()))
                Tried.Refused(problem, response.status == HttpStatusCode.Unauthorized && problem.reason == TOKEN_INVALID)
            }
        }

    private sealed interface Tried<out T> {
        class Done<T>(
            val value: T,
        ) : Tried<T>

        class Refused(
            val problem: AppException,
            val tokenEnded: Boolean,
        ) : Tried<Nothing>
    }
}
