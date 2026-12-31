package com.memo.core

import com.memo.core.connect.AppFacts
import com.memo.core.connect.SignInPage
import com.memo.core.platform.BiometricKey
import com.memo.core.platform.BiometricOutcome
import com.memo.core.platform.DeviceKey
import com.memo.core.platform.PlatformParts
import com.memo.core.platform.PublicPoint
import com.memo.core.platform.STORE_KEY
import com.memo.core.platform.Sealer
import com.memo.core.platform.SecretStore
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import io.ktor.http.headersOf
import io.ktor.http.toHttpDate
import io.ktor.util.date.GMTDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import okio.IOException
import okio.fakefilesystem.FakeFileSystem
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Instant

internal const val ORIGIN = "https://memo.example.org"
internal val NOW = Instant.parse("2026-11-18T09:00:00Z")

internal class FakeClock(
    var at: Instant = NOW,
) : Clock {
    override fun now() = at

    fun pass(time: Duration) {
        at += time
    }
}

/** A key whose "signature" is a well-formed DER one; the JVM tests use real keys. */
internal class FakeDeviceKey : DeviceKey {
    private var point: PublicPoint? = null

    /** As a phone whose key store answers with an error. */
    var stuck = false

    /** What the phone says instead of signing. */
    var refusal: Exception? = null

    override fun create() = PublicPoint(ByteArray(32) { 1 }, ByteArray(32) { 2 }).also { point = it }

    override fun current() = if (stuck) error("the key store does not answer") else point

    override fun sign(message: ByteArray) = refusal?.let { throw it } ?: byteArrayOf(0x30, 6, 2, 1, 5, 2, 1, 7)

    override fun erase() {
        check(!stuck) { "the key store does not answer" }
        point = null
    }
}

internal class FakeBiometricKey : BiometricKey {
    var ready = true
    var makesKeys = true
    var outcome = BiometricOutcome.SIGNED
    val signed = mutableListOf<String>()
    var erased = false

    override fun available() = ready

    override fun create() = if (makesKeys) PublicPoint(ByteArray(32) { 3 }, ByteArray(32) { 4 }) else null

    override fun sign(
        message: ByteArray,
        done: (BiometricOutcome, ByteArray?) -> Unit,
    ) {
        signed += message.decodeToString()
        done(outcome, if (outcome == BiometricOutcome.SIGNED) byteArrayOf(9) else null)
    }

    override fun erase() {
        erased = true
    }
}

/** Not encryption: it only notices, as a real one does, a wrong key, nonce, context or byte. */
internal object ToySealer : Sealer {
    override fun seal(
        key: ByteArray,
        nonce: ByteArray,
        plain: ByteArray,
        context: ByteArray,
    ): ByteArray {
        val hidden = ByteArray(plain.size) { (plain[it].toInt() xor key[it % key.size].toInt()).toByte() }
        return hidden + tag(key, nonce, hidden, context)
    }

    override fun open(
        key: ByteArray,
        nonce: ByteArray,
        sealed: ByteArray,
        context: ByteArray,
    ): ByteArray? {
        val hidden = sealed.copyOf(maxOf(0, sealed.size - TAG))
        if (!(hidden + tag(key, nonce, hidden, context)).contentEquals(sealed)) return null
        return ByteArray(hidden.size) { (hidden[it].toInt() xor key[it % key.size].toInt()).toByte() }
    }

    private fun tag(vararg parts: ByteArray): ByteArray {
        var hash = 17L
        parts.forEach { part ->
            hash = hash * 31 + part.size
            part.forEach { hash = hash * 31 + it }
        }
        return ByteArray(TAG) { (hash shr (it % 8 * 8)).toByte() }
    }

    private const val TAG = 16
}

internal class FakeSecrets : SecretStore {
    val values = mutableMapOf<String, ByteArray>()

    /** As a phone that has no room, or does not give its key now. */
    var broken = false

    /** Nothing more fits on the phone. */
    var full = false

    /** The phone is locked: only the key to the saved memos is held back. */
    var locked = false

    override fun read(name: String) = if (broken || (locked && name == STORE_KEY)) error("no key") else values[name]

    override fun write(
        name: String,
        value: ByteArray,
    ) {
        check(!full) { "no room" }
        values[name] = value
    }

    override fun eraseAll() = values.clear()
}

@Suppress("LongParameterList") // One request, as the server saw it.
internal class Asked(
    val method: String,
    val path: String,
    val query: String,
    val body: String,
    val token: String?,
    val proof: String?,
    val key: String?,
)

internal class Reply(
    val text: String = "",
    val status: HttpStatusCode = HttpStatusCode.OK,
    val bytes: ByteArray = text.encodeToByteArray(),
)

/** The server: what each path answers, and what it was asked. Signing in works from the start. */
internal class FakeServer(
    private val clock: FakeClock,
) {
    /** The app asks several things at once, from several threads. */
    private val heard = MutableStateFlow(emptyList<Asked>())
    val asked: List<Asked> get() = heard.value
    private val answers = mutableMapOf<String, suspend (Asked) -> Reply>()
    var online = true

    /** How far the server's clock is ahead of the phone's. */
    var ahead: Duration = Duration.ZERO
    var tokensGiven = 0

    init {
        on("GET /api/v1/app/server") { Reply(SERVER) }
        on("POST /api/v1/app/oauth/token") { giveTokens() }
        on("GET /api/v1/app/device") { Reply("""{"id":"d1","savedMemoDays":7}""") }
    }

    fun on(
        call: String,
        answer: suspend (Asked) -> Reply,
    ) {
        answers[call] = answer
    }

    fun giveTokens(): Reply {
        tokensGiven++
        return Reply(
            """{"access_token":"access-$tokensGiven","refresh_token":"refresh-$tokensGiven","expires_in":600,"token_type":"DPoP"}""",
        )
    }

    fun calls(path: String) = asked.filter { "${it.method} ${it.path}" == path }

    val engine =
        MockEngine { request ->
            if (!online) throw IOException("no network")
            answer(request)
        }

    private suspend fun MockRequestHandleScope.answer(request: HttpRequestData): HttpResponseData {
        val call =
            Asked(
                method = request.method.value,
                path = request.url.encodedPath,
                query = request.url.encodedQuery,
                body = request.body.toByteArray().decodeToString(),
                token = request.headers["Authorization"],
                proof = request.headers["DPoP"],
                key = request.headers["Idempotency-Key"],
            )
        heard.update { it + call }
        val reply = answers["${call.method} ${call.path}"]?.invoke(call) ?: problem(404, "not-found")
        val date = GMTDate((clock.now() + ahead).toEpochMilliseconds())
        return respond(reply.bytes, reply.status, headersOf("Date", date.toHttpDate()))
    }

    companion object {
        const val SERVER =
            """{"product":"memo","organisation":"Example Bank","clientId":"memo-app","redirectUri":"com.memo.app:/connected",""" +
                """"authorizationPath":"/api/v1/app/oauth/authorize","tokenPath":"/api/v1/app/oauth/token","minimumAppVersion":"1.0.0"}"""
    }
}

internal fun problem(
    status: Int,
    type: String,
    reason: String? = null,
) = Reply(
    """{"type":"urn:memo:problem:$type","status":$status,"detail":"In words"${reason?.let { ""","reason":"$it"""" }.orEmpty()}}""",
    HttpStatusCode.fromValue(status),
)

/** A phone with the app on it. [restart] is the app closed and opened again. */
internal class Phone {
    val clock = FakeClock()
    val server = FakeServer(clock)
    val files = FakeFileSystem()
    val secrets = FakeSecrets()
    val deviceKey = FakeDeviceKey()
    val biometric = FakeBiometricKey()
    var core = start()
        private set

    private fun start() =
        MemoCore(
            AppFacts("1.2.0", "ANDROID", "Pixel 9", "com.memo.app"),
            PlatformParts(deviceKey, biometric, ToySealer, secrets, FOLDER),
            server.engine,
            files,
            SystemParts(clock),
        )

    fun restart() {
        core = start()
    }

    suspend fun signIn() {
        val page = core.connection.begin(core.connection.find("memo.example.org"))
        core.connection.finish("com.memo.app:/connected?code=c0de&state=${page.state()}")
    }

    companion object {
        const val FOLDER = "/data/saved"
    }
}

internal fun SignInPage.state() = Url(url).parameters["state"].orEmpty()
