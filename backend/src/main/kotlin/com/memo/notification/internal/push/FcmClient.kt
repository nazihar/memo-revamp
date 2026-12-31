package com.memo.notification.internal.push

import com.memo.notification.PushPlatform
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.RSASSASigner
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.security.PrivateKey
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Date

/** What memo uses of a Firebase service account file. Its `token_uri` is ignored: the addresses are ours to say. */
internal class FcmAccount(
    val project: String,
    val email: String,
    val keyId: String,
    val key: PrivateKey,
)

/**
 * Firebase Cloud Messaging, HTTP v1, for Android (ADR-0093). A phone is addressed by its Firebase installation id
 * (registration tokens are deprecated). The access token comes from Google for a signed assertion (RFC 7523).
 */
internal class FcmClient(
    private val account: FcmAccount,
    private val base: URI,
    private val tokenAddress: URI,
    private val json: JsonMapper,
    private val clock: Clock,
) : PushClient {
    override val platform = PushPlatform.ANDROID
    private val http = PushHttp.client(HttpClient.Version.HTTP_2)
    private val signer = RSASSASigner(account.key)
    private var token: Pair<String, Instant>? = null

    override fun send(
        address: String,
        message: PushMessage,
    ): PushAnswer {
        val bearer =
            when (val found = PushHttp.trying { token() }) {
                is PushHttp.Tried.Got -> found.value
                is PushHttp.Tried.Not -> return found.answer
            }
        val request =
            HttpRequest
                .newBuilder(base.resolve("/v1/projects/${account.project}/messages:send"))
                .timeout(PushHttp.TIMEOUT)
                .header("authorization", "Bearer $bearer")
                .header("content-type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(mapOf("message" to body(address, message)))))
                .build()
        return PushHttp.send(http, request) { status, body -> answer(status, body) }
    }

    private fun body(
        address: String,
        message: PushMessage,
    ): Map<String, Any> {
        val android =
            mapOf(
                "priority" to "HIGH",
                "ttl" to "${PushHttp.keep(message).seconds}s",
                "collapse_key" to message.name.lowercase(),
            )
        return when (message) {
            is PushMessage.News -> {
                val shown =
                    mapOf(
                        "channel_id" to CHANNEL,
                        "tag" to CHANNEL,
                        "notification_count" to message.count,
                        "visibility" to "PRIVATE",
                    )
                mapOf(
                    "fid" to address,
                    "notification" to mapOf("title" to message.title),
                    "android" to android + ("notification" to shown),
                )
            }

            PushMessage.Check -> {
                mapOf("fid" to address, "data" to mapOf("memo" to "check"), "android" to android)
            }
        }
    }

    private fun answer(
        status: Int,
        body: ByteArray,
    ): PushAnswer {
        val error = runCatching { json.readTree(body)["error"] }.getOrNull()
        val details = error?.get("details")?.toList().orEmpty()
        val reason = PushHttp.code(details.firstNotNullOfOrNull { it["errorCode"]?.asString() } ?: error?.get("status")?.asString(), status)
        return when {
            status == PushHttp.OK -> PushAnswer.Accepted
            reason == "UNREGISTERED" || (status == PushHttp.BAD_REQUEST && details.any(::blamesAddress)) -> PushAnswer.Gone(reason)
            status == PushHttp.UNAUTHORIZED -> PushAnswer.Later(reason).also { synchronized(this) { token = null } }
            PushHttp.passes(status) -> PushAnswer.Later(reason)
            else -> PushAnswer.Refused(reason)
        }
    }

    /** Google's 400 also covers a message we built wrongly: only one that names the address says the address is bad. */
    private fun blamesAddress(detail: JsonNode): Boolean =
        detail["fieldViolations"]?.toList().orEmpty().any { it["field"]?.asString() in setOf("message.fid", "message.token") }

    @Synchronized
    private fun token(): PushHttp.Tried<String> {
        val now = clock.instant()
        token?.takeIf { (_, until) -> now < until }?.let { return PushHttp.Tried.Got(it.first) }
        val form = "grant_type=${encode("urn:ietf:params:oauth:grant-type:jwt-bearer")}&assertion=${encode(assertion(now))}"
        val request =
            HttpRequest
                .newBuilder(tokenAddress)
                .timeout(PushHttp.TIMEOUT)
                .header("content-type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form))
                .build()
        return keep(http.send(request, HttpResponse.BodyHandlers.ofByteArray()), now)
    }

    private fun keep(
        response: HttpResponse<ByteArray>,
        now: Instant,
    ): PushHttp.Tried<String> {
        val status = response.statusCode()
        val body = runCatching { json.readTree(response.body()) }.getOrNull()
        val access = body?.get("access_token")?.asString()
        if (status == PushHttp.OK && access != null) {
            token = access to now.plusSeconds(body["expires_in"]?.asLong() ?: 0).minus(EARLY)
            return PushHttp.Tried.Got(access)
        }
        val reason = PushHttp.code(body?.get("error")?.takeIf { it.isString }?.asString(), status)
        return PushHttp.Tried.Not(if (PushHttp.passes(status)) PushAnswer.Later(reason) else PushAnswer.Refused(reason))
    }

    private fun assertion(now: Instant): String {
        val claims =
            JWTClaimsSet
                .Builder()
                .issuer(account.email)
                .audience(GOOGLE_TOKEN.toString())
                .claim("scope", "https://www.googleapis.com/auth/firebase.messaging")
                .issueTime(Date.from(now))
                .expirationTime(Date.from(now.plus(ASSERTION)))
                .build()
        val header = JWSHeader.Builder(JWSAlgorithm.RS256).keyID(account.keyId).build()
        return SignedJWT(header, claims).apply { sign(signer) }.serialize()
    }

    private fun encode(value: String) = URLEncoder.encode(value, Charsets.UTF_8)

    companion object {
        val GOOGLE: URI = URI.create("https://fcm.googleapis.com")
        val GOOGLE_TOKEN: URI = URI.create("https://oauth2.googleapis.com/token")
        const val CHANNEL = "news"
        private val EARLY = Duration.ofMinutes(5)
        private val ASSERTION = Duration.ofMinutes(10)
    }
}
