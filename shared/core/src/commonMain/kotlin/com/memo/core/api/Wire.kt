package com.memo.core.api

import com.memo.core.connect.DpopProofs
import com.memo.core.connect.ServerClock
import com.memo.core.platform.DeviceKeyGone
import io.ktor.client.HttpClient
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.forms.FormDataContent
import io.ktor.client.request.header
import io.ktor.client.request.prepareRequest
import io.ktor.client.request.setBody
import io.ktor.client.request.url
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.Parameters
import io.ktor.http.content.TextContent
import io.ktor.http.formUrlEncode
import io.ktor.http.fromHttpToGmtDate
import io.ktor.http.isSuccess
import io.ktor.http.parameters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlin.time.Instant

private const val CONNECT_MILLIS = 15_000L
private const val SILENCE_MILLIS = 30_000L

/** The [AppException.reason] of a call that this phone can no longer sign. */
internal const val KEY_GONE = "device-key-gone"

/** One answer, read whole. */
internal class Answer(
    val status: HttpStatusCode,
    val text: String,
)

/** RFC 9457, with the members the server adds. */
@Serializable
internal data class Problem(
    val type: String = "",
    val detail: String? = null,
    val reason: String? = null,
    val errors: List<FieldProblem> = emptyList(),
)

@Serializable
internal data class FieldProblem(
    val field: String = "",
    val message: String = "",
)

/** Requests as they go over the network: addresses, headers, time limits, and what a refusal means. */
internal class Wire(
    engine: HttpClientEngine,
    private val clock: ServerClock,
    private val proofs: DpopProofs,
    private val appVersion: String,
    /** Proofs are signed in the phone's secure hardware, which can be slow: never on the screen's thread. */
    val work: CoroutineDispatcher,
) {
    private val http =
        HttpClient(engine) {
            expectSuccess = false
            followRedirects = false
            install(HttpTimeout) {
                connectTimeoutMillis = CONNECT_MILLIS
                socketTimeoutMillis = SILENCE_MILLIS
            }
        }

    fun address(
        origin: String,
        path: String,
        query: Parameters = Parameters.Empty,
    ): String = origin + path + if (query.isEmpty()) "" else "?${query.formUrlEncode()}"

    /** A public call, without a token. */
    suspend fun ask(place: Place): Answer = open(place, Call(), token = null) { Answer(it.status, it.bodyAsText()) }

    /** A call as this phone when it has a [token]; [read] gets the answer while it is still arriving. */
    suspend fun <T> open(
        place: Place,
        call: Call,
        token: String?,
        read: suspend (HttpResponse) -> T,
    ): T =
        reach {
            http
                .prepareRequest {
                    method = place.method
                    url(address(place.origin, place.path, call.query))
                    header(HttpHeaders.Accept, call.accept)
                    header("X-Memo-App", appVersion)
                    call.idempotencyKey?.let { header("Idempotency-Key", it) }
                    call.body?.let { setBody(TextContent(it, ContentType.Application.Json)) }
                    token?.let {
                        header(HttpHeaders.Authorization, "DPoP $it")
                        header("DPoP", proofs.proof(place.method.value, place.origin + place.path, it))
                    }
                }.execute { response ->
                    response.setClock()
                    read(response)
                }
        }

    suspend fun sendForm(
        origin: String,
        path: String,
        form: Map<String, String>,
    ): Answer =
        reach {
            http
                .prepareRequest {
                    method = HttpMethod.Post
                    url(origin + path)
                    header("DPoP", proofs.proof(HttpMethod.Post.value, origin + path))
                    setBody(FormDataContent(parameters { form.forEach { (name, value) -> append(name, value) } }))
                }.execute { response ->
                    response.setClock()
                    Answer(response.status, response.bodyAsText())
                }
        }

    private fun HttpResponse.setClock() {
        val date = headers[HttpHeaders.Date] ?: return
        runCatching { Instant.fromEpochMilliseconds(date.fromHttpToGmtDate().timestamp) }.onSuccess(clock::heard)
    }

    /** Whatever the network throws means one thing to the app: no answer. So does a key that refuses for the moment. */
    @Suppress("TooGenericExceptionCaught")
    private suspend fun <T> reach(block: suspend () -> T): T =
        try {
            withContext(work) { block() }
        } catch (e: CancellationException) {
            throw e
        } catch (e: AppException) {
            throw e
        } catch (e: DeviceKeyGone) {
            throw AppException(AppProblem.REFUSED, reason = KEY_GONE, cause = e)
        } catch (e: Exception) {
            throw AppException(AppProblem.OFFLINE, cause = e)
        }

    fun problemOf(answer: Answer): AppException {
        val problem = runCatching { coreJson.decodeFromString<Problem>(answer.text) }.getOrDefault(Problem())
        val detail = problem.errors.firstOrNull()?.message ?: problem.detail
        val kind = BY_TYPE[problem.type.removePrefix(PROBLEM_PREFIX)] ?: byStatus(answer.status)
        return AppException(kind, detail, problem.reason ?: problem.type.removePrefix(PROBLEM_PREFIX).ifEmpty { null })
    }

    private fun byStatus(status: HttpStatusCode) =
        when (status) {
            HttpStatusCode.NotFound, HttpStatusCode.Gone -> AppProblem.NOT_FOUND
            HttpStatusCode.Conflict, HttpStatusCode.PreconditionFailed -> AppProblem.CONFLICT
            HttpStatusCode.BadRequest, HttpStatusCode.UnprocessableEntity -> AppProblem.INVALID
            HttpStatusCode.TooManyRequests -> AppProblem.TOO_MANY_TRIES
            HttpStatusCode.BadGateway, HttpStatusCode.ServiceUnavailable, HttpStatusCode.GatewayTimeout -> AppProblem.OFFLINE
            else -> if (status.isSuccess() || status.value >= SERVER_ERRORS) AppProblem.SERVER else AppProblem.REFUSED
        }

    internal companion object {
        const val PROBLEM_PREFIX = "urn:memo:problem:"
        const val SERVER_ERRORS = 500
        private val BY_TYPE =
            mapOf(
                "step-up-required" to AppProblem.STEP_UP_REQUIRED,
                "invalid-credentials" to AppProblem.WRONG_CODE,
                "invalid-code" to AppProblem.WRONG_CODE,
                "tenant-suspended" to AppProblem.SUSPENDED,
                "conflict" to AppProblem.CONFLICT,
                "document-being-edited" to AppProblem.CONFLICT,
                "rate-limited" to AppProblem.TOO_MANY_TRIES,
                "validation" to AppProblem.INVALID,
                "not-found" to AppProblem.NOT_FOUND,
            )
    }
}

/** Where a call goes. */
internal class Place(
    val method: HttpMethod,
    val origin: String,
    val path: String,
)

/** What goes with a call besides its method and path. */
internal class Call(
    val query: Parameters = Parameters.Empty,
    val body: String? = null,
    val idempotencyKey: String? = null,
    val accept: String = "application/json",
)
