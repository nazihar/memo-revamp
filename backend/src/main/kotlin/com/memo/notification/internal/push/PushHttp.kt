package com.memo.notification.internal.push

import java.io.IOException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** What the two clients share: time limits, how long a message is kept, and which answers may pass later. */
internal object PushHttp {
    const val OK = 200
    const val BAD_REQUEST = 400
    const val UNAUTHORIZED = 401
    const val GONE = 410
    private const val TOO_MANY = 429
    private const val SERVER_ERROR = 500
    val TIMEOUT: Duration = Duration.ofSeconds(15)
    private val CONNECT_TIMEOUT = Duration.ofSeconds(5)
    private val NEWS_LIFE = Duration.ofDays(1)

    // The longest Google keeps one; Apple allows 30 days.
    private val CHECK_LIFE = Duration.ofDays(28)
    private val CODE = Regex("^[A-Za-z_-]{1,60}$")

    fun client(version: HttpClient.Version): HttpClient =
        HttpClient
            .newBuilder()
            .version(version)
            .followRedirects(HttpClient.Redirect.NEVER)
            .connectTimeout(CONNECT_TIMEOUT)
            .build()

    /** How long Apple or Google keeps [message] for a phone that is off. */
    fun keep(message: PushMessage): Duration = if (message is PushMessage.News) NEWS_LIFE else CHECK_LIFE

    fun passes(status: Int): Boolean = status == TOO_MANY || status >= SERVER_ERROR

    /** The provider's code when it looks like one, else the status: what is logged is never free text from outside. */
    fun code(
        reason: String?,
        status: Int,
    ): String = reason?.takeIf { CODE.matches(it) } ?: "HTTP_$status"

    fun send(
        http: HttpClient,
        request: HttpRequest,
        read: (Int, ByteArray) -> PushAnswer,
    ): PushAnswer {
        val answered =
            trying {
                val response = http.send(request, HttpResponse.BodyHandlers.ofByteArray())
                Tried.Got(read(response.statusCode(), response.body()))
            }
        return when (answered) {
            is Tried.Got -> answered.value
            is Tried.Not -> answered.answer
        }
    }

    /** What [block] answers; no connection, or none in time, may pass later. */
    fun <T> trying(block: () -> Tried<T>): Tried<T> =
        try {
            block()
        } catch (e: IOException) {
            Tried.Not(PushAnswer.Later(e.javaClass.simpleName))
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            Tried.Not(PushAnswer.Later(e.javaClass.simpleName))
        }

    sealed interface Tried<out T> {
        data class Got<T>(
            val value: T,
        ) : Tried<T>

        data class Not(
            val answer: PushAnswer,
        ) : Tried<Nothing>
    }
}
