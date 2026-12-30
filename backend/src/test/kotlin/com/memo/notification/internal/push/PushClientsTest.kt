package com.memo.notification.internal.push

import com.nimbusds.jose.crypto.ECDSAVerifier
import com.nimbusds.jose.crypto.RSASSAVerifier
import com.nimbusds.jose.jwk.Curve
import com.nimbusds.jose.jwk.gen.ECKeyGenerator
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator
import com.nimbusds.jwt.SignedJWT
import com.sun.net.httpserver.HttpServer
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.URI
import java.net.URLDecoder
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList

/** What Apple and Google get from us, and what we make of their answers (design E04 §2, §5), against a local server. */
class PushClientsTest {
    private class Got(
        val path: String,
        val headers: Map<String, String>,
        val body: String,
    )

    private class Moving : Clock() {
        var now: Instant = Instant.parse("2026-12-30T10:00:00Z")

        override fun instant(): Instant = now

        override fun getZone(): ZoneId = ZoneOffset.UTC

        override fun withZone(zone: ZoneId): Clock = this
    }

    private val json = JsonMapper()
    private val clock = Moving()
    private val got = CopyOnWriteArrayList<Got>()
    private var answer: Pair<Int, String> = 200 to "{}"
    private var tokenAnswer: Pair<Int, String> = 200 to """{"access_token":"google-1","expires_in":3600}"""
    private val server =
        HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
            createContext("/") { exchange ->
                val headers = exchange.requestHeaders.entries.associate { it.key.lowercase() to it.value.single() }
                got += Got(exchange.requestURI.path, headers, String(exchange.requestBody.readAllBytes()))
                val (status, body) = if (exchange.requestURI.path == "/token") tokenAnswer else answer
                exchange.sendResponseHeaders(status, body.length.toLong())
                exchange.responseBody.use { it.write(body.toByteArray()) }
            }
            start()
        }
    private val base = URI.create("http://${server.address.hostString}:${server.address.port}")
    private val apple = ECKeyGenerator(Curve.P_256).generate()
    private val google = RSAKeyGenerator(2048).generate()
    private val apns = ApnsClient(ApnsKey(apple.toECPrivateKey(), "KEY1234567", "TEAM123456", "com.memo.app"), base, json, clock)
    private val fcm =
        FcmClient(
            FcmAccount("memo-test", "push@memo-test.example", "key-1", google.toPrivateKey()),
            base,
            base.resolve("/token"),
            json,
            clock,
        )
    private val news = PushMessage.News("You have 3 new items", 3)

    @AfterEach
    fun stop() = server.stop(0)

    private fun body(): JsonNode = json.readTree(got.last().body)

    @Test
    fun `Apple gets the count and nothing else, signed with the installation's key`() {
        assertThat(apns.send("ab12", news)).isEqualTo(PushAnswer.Accepted)
        val sent = got.single()
        assertThat(sent.path).isEqualTo("/3/device/ab12")
        assertThat(sent.headers).containsAllEntriesOf(
            mapOf(
                "apns-topic" to "com.memo.app",
                "apns-push-type" to "alert",
                "apns-priority" to "10",
                "apns-collapse-id" to "news",
                "apns-expiration" to
                    clock.now
                        .plus(Duration.ofDays(1))
                        .epochSecond
                        .toString(),
            ),
        )
        assertThat(body()).isEqualTo(json.readTree("""{"aps":{"alert":{"title":"You have 3 new items"},"badge":3,"sound":"default"}}"""))
        val token = SignedJWT.parse(sent.headers.getValue("authorization").removePrefix("bearer "))
        assertThat(token.verify(ECDSAVerifier(apple.toPublicJWK()))).isTrue()
        assertThat(token.header.keyID).isEqualTo("KEY1234567")
        assertThat(token.jwtClaimsSet.claims.keys).containsExactlyInAnyOrder("iss", "iat")
    }

    @Test
    fun `Apple's check is a background message at priority 5`() {
        apns.send("ab12", PushMessage.Check)
        assertThat(got.single().headers).containsAllEntriesOf(mapOf("apns-push-type" to "background", "apns-priority" to "5"))
        assertThat(body()).isEqualTo(json.readTree("""{"aps":{"content-available":1},"memo":"check"}"""))
    }

    @Test
    fun `Apple's token is used again for 40 minutes, and renewed at once when Apple calls it expired`() {
        val token = { got.last().headers.getValue("authorization") }
        apns.send("ab12", news)
        val first = token()
        clock.now = clock.now.plus(Duration.ofMinutes(39))
        apns.send("ab12", news)
        assertThat(token()).isEqualTo(first)
        clock.now = clock.now.plus(Duration.ofMinutes(1))
        apns.send("ab12", news)
        val second = token()
        assertThat(second).isNotEqualTo(first)
        answer = 403 to """{"reason":"ExpiredProviderToken"}"""
        assertThat(apns.send("ab12", news)).isEqualTo(PushAnswer.Later("ExpiredProviderToken"))
        apns.send("ab12", news)
        assertThat(token()).isNotEqualTo(second)
    }

    @Test
    fun `Apple's answers`() {
        val after = { status: Int, reason: String ->
            answer = status to """{"reason":"$reason"}"""
            apns.send("ab12", news)
        }
        assertThat(after(410, "Unregistered")).isEqualTo(PushAnswer.Gone("Unregistered"))
        assertThat(after(400, "BadDeviceToken")).isEqualTo(PushAnswer.Gone("BadDeviceToken"))
        assertThat(after(400, "DeviceTokenNotForTopic")).isEqualTo(PushAnswer.Gone("DeviceTokenNotForTopic"))
        assertThat(after(429, "TooManyRequests")).isEqualTo(PushAnswer.Later("TooManyRequests"))
        assertThat(after(503, "ServiceUnavailable")).isEqualTo(PushAnswer.Later("ServiceUnavailable"))
        assertThat(after(403, "InvalidProviderToken")).isEqualTo(PushAnswer.Refused("InvalidProviderToken"))
        assertThat(after(400, "line one\\nline two")).describedAs("free text never reaches a log").isEqualTo(PushAnswer.Refused("HTTP_400"))
    }

    @Test
    fun `Google gets the count for the installation id, with an access token it gave for our signed assertion`() {
        assertThat(fcm.send("fid-1", news)).isEqualTo(PushAnswer.Accepted)
        assertThat(got.map { it.path }).containsExactly("/token", "/v1/projects/memo-test/messages:send")
        val form =
            got.first().body.split('&').associate {
                it.substringBefore('=') to
                    URLDecoder.decode(it.substringAfter('='), Charsets.UTF_8)
            }
        val assertion = SignedJWT.parse(form.getValue("assertion"))
        assertThat(assertion.verify(RSASSAVerifier(google.toPublicJWK()))).isTrue()
        assertThat(assertion.jwtClaimsSet.audience).containsExactly("https://oauth2.googleapis.com/token")
        assertThat(got.last().headers["authorization"]).isEqualTo("Bearer google-1")
        assertThat(body()).isEqualTo(
            json.readTree(
                """{"message":{"fid":"fid-1","notification":{"title":"You have 3 new items"},"android":{"priority":"HIGH",
                "ttl":"86400s","collapse_key":"news","notification":{"channel_id":"news","tag":"news","notification_count":3,
                "visibility":"PRIVATE"}}}}""",
            ),
        )
    }

    @Test
    fun `Google's check is data only, and its access token is used until five minutes before it ends`() {
        fcm.send("fid-1", PushMessage.Check)
        assertThat(body()).isEqualTo(
            json.readTree(
                """{"message":{"fid":"fid-1","data":{"memo":"check"},
                "android":{"priority":"HIGH","ttl":"2419200s","collapse_key":"check"}}}""",
            ),
        )
        clock.now = clock.now.plus(Duration.ofMinutes(54))
        fcm.send("fid-1", news)
        assertThat(got.count { it.path == "/token" }).isEqualTo(1)
        clock.now = clock.now.plus(Duration.ofMinutes(1))
        fcm.send("fid-1", news)
        assertThat(got.count { it.path == "/token" }).isEqualTo(2)
    }

    @Test
    fun `Google's answers`() {
        val after = { status: Int, error: String ->
            answer = status to """{"error":$error}"""
            fcm.send("fid-1", news)
        }
        assertThat(
            after(404, """{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}"""),
        ).isEqualTo(PushAnswer.Gone("UNREGISTERED"))
        assertThat(after(400, """{"status":"INVALID_ARGUMENT","details":[{"fieldViolations":[{"field":"message.fid"}]}]}"""))
            .isEqualTo(PushAnswer.Gone("INVALID_ARGUMENT"))
        assertThat(after(400, """{"status":"INVALID_ARGUMENT","details":[{"fieldViolations":[{"field":"message.android.ttl"}]}]}"""))
            .describedAs("a message we built wrongly deletes nobody's address")
            .isEqualTo(PushAnswer.Refused("INVALID_ARGUMENT"))
        assertThat(after(429, """{"status":"RESOURCE_EXHAUSTED"}""")).isEqualTo(PushAnswer.Later("RESOURCE_EXHAUSTED"))
        assertThat(after(503, """{"status":"UNAVAILABLE"}""")).isEqualTo(PushAnswer.Later("UNAVAILABLE"))
        assertThat(after(403, """{"status":"PERMISSION_DENIED"}""")).isEqualTo(PushAnswer.Refused("PERMISSION_DENIED"))
        val tokens = got.count { it.path == "/token" }
        assertThat(after(401, """{"status":"UNAUTHENTICATED"}""")).isEqualTo(PushAnswer.Later("UNAUTHENTICATED"))
        after(200, "{}")
        assertThat(got.count { it.path == "/token" }).describedAs("a refused access token is not used again").isEqualTo(tokens + 1)
    }

    @Test
    fun `without an access token nothing is sent, and no connection may pass later`() {
        tokenAnswer = 400 to """{"error":"invalid_grant"}"""
        assertThat(fcm.send("fid-1", news)).isEqualTo(PushAnswer.Refused("invalid_grant"))
        tokenAnswer = 503 to "busy"
        assertThat(fcm.send("fid-1", news)).isEqualTo(PushAnswer.Later("HTTP_503"))
        assertThat(got.map { it.path }.toSet()).containsExactly("/token")
        server.stop(0)
        assertThat(fcm.send("fid-1", news)).isInstanceOf(PushAnswer.Later::class.java)
        assertThat(apns.send("ab12", news)).isInstanceOf(PushAnswer.Later::class.java)
    }

    @Test
    fun `a platform is off without settings, on with all of them, and half of them stop the start`(
        @TempDir dir: Path,
    ) {
        val pem = { bytes: ByteArray ->
            "-----BEGIN $PEM_LABEL-----\n${Base64.getMimeEncoder().encodeToString(bytes)}\n-----END $PEM_LABEL-----\n"
        }
        val p8 = Files.writeString(dir.resolve("apple.p8"), pem(apple.toECPrivateKey().encoded)).toString()
        val account =
            mapOf(
                "project_id" to "memo-test",
                "client_email" to "push@memo-test.example",
                "private_key_id" to "key-1",
                "private_key" to pem(google.toPrivateKey().encoded),
                "token_uri" to "http://elsewhere.example/token",
            )
        val file = Files.writeString(dir.resolve("firebase.json"), json.writeValueAsString(account)).toString()

        assertThat(PushConfig.apns(PushSettings(), json, clock)).isNull()
        assertThat(PushConfig.fcm(PushSettings(), json, clock)).isNull()
        assertThat(PushConfig.fcm(PushSettings(fcmCredentialsFile = file), json, clock)).isNotNull()
        val complete = PushSettings(apnsKeyFile = p8, apnsKeyId = "KEY1234567", apnsTeamId = "TEAM123456", apnsTopic = "com.memo.app")
        assertThat(PushConfig.apns(complete, json, clock)).isNotNull()
        assertThatThrownBy { PushConfig.apns(complete.copy(apnsTopic = ""), json, clock) }.hasMessageContaining("together")
        assertThatThrownBy { PushConfig.fcm(PushSettings(fcmCredentialsFile = "$dir/missing.json"), json, clock) }
            .isInstanceOf(java.io.IOException::class.java)
    }
}

/** Apart from the header, so that the secret scan does not take the template for a key. */
private const val PEM_LABEL = "PRIVATE KEY"
