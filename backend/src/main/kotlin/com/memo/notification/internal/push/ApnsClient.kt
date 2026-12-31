package com.memo.notification.internal.push

import com.memo.notification.PushPlatform
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.ECDSASigner
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import tools.jackson.databind.json.JsonMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.security.interfaces.ECPrivateKey
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Date

/** Apple's signing key and what goes with it. */
internal class ApnsKey(
    val key: ECPrivateKey,
    val keyId: String,
    val teamId: String,
    val topic: String,
)

/**
 * Apple Push Notification service over HTTP/2 with a signed provider token (ADR-0093). Apple refuses a token older than an
 * hour, and one renewed more often than every 20 minutes: ours is kept for 40.
 */
internal class ApnsClient(
    private val credentials: ApnsKey,
    private val base: URI,
    private val json: JsonMapper,
    private val clock: Clock,
) : PushClient {
    override val platform = PushPlatform.IOS
    private val http = PushHttp.client(HttpClient.Version.HTTP_2)
    private val signer = ECDSASigner(credentials.key)
    private var token: Pair<String, Instant>? = null

    override fun send(
        address: String,
        message: PushMessage,
    ): PushAnswer {
        val request =
            HttpRequest
                .newBuilder(base.resolve("/3/device/$address"))
                .timeout(PushHttp.TIMEOUT)
                .header("authorization", "bearer ${token()}")
                .header("apns-topic", credentials.topic)
                .header("apns-push-type", if (message is PushMessage.News) "alert" else "background")
                .header("apns-priority", if (message is PushMessage.News) "10" else "5")
                .header(
                    "apns-expiration",
                    clock
                        .instant()
                        .plus(PushHttp.keep(message))
                        .epochSecond
                        .toString(),
                ).header("apns-collapse-id", message.name.lowercase())
                .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(body(message))))
                .build()
        return PushHttp.send(http, request) { status, body -> answer(status, body) }
    }

    private fun body(message: PushMessage): Map<String, Any> =
        when (message) {
            is PushMessage.News -> {
                mapOf("aps" to mapOf("alert" to mapOf("title" to message.title), "badge" to message.count, "sound" to "default"))
            }

            PushMessage.Check -> {
                mapOf("aps" to mapOf("content-available" to 1), "memo" to "check")
            }
        }

    private fun answer(
        status: Int,
        body: ByteArray,
    ): PushAnswer {
        val reason = runCatching { json.readTree(body)["reason"]?.asString() }.getOrNull().let { PushHttp.code(it, status) }
        return when {
            status == PushHttp.OK -> PushAnswer.Accepted
            status == PushHttp.GONE || reason in LEADS_NOWHERE -> PushAnswer.Gone(reason)
            reason == EXPIRED -> PushAnswer.Later(reason).also { synchronized(this) { token = null } }
            PushHttp.passes(status) -> PushAnswer.Later(reason)
            else -> PushAnswer.Refused(reason)
        }
    }

    @Synchronized
    private fun token(): String {
        val now = clock.instant()
        token?.takeIf { (_, made) -> Duration.between(made, now) < KEEP_TOKEN }?.let { return it.first }
        val header = JWSHeader.Builder(JWSAlgorithm.ES256).keyID(credentials.keyId).build()
        val claims =
            JWTClaimsSet
                .Builder()
                .issuer(credentials.teamId)
                .issueTime(Date.from(now))
                .build()
        return SignedJWT(header, claims).apply { sign(signer) }.serialize().also { token = it to now }
    }

    companion object {
        val PRODUCTION: URI = URI.create("https://api.push.apple.com")
        val SANDBOX: URI = URI.create("https://api.sandbox.push.apple.com")
        private val KEEP_TOKEN = Duration.ofMinutes(40)
        private const val EXPIRED = "ExpiredProviderToken"
        private val LEADS_NOWHERE = setOf("BadDeviceToken", "DeviceTokenNotForTopic", "Unregistered", "ExpiredToken")
    }
}
