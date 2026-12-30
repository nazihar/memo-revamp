package com.memo.testsupport

import com.memo.identity.app.AppBiometrics
import com.nimbusds.jose.JOSEObjectType
import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.ECDSASigner
import com.nimbusds.jose.jwk.Curve
import com.nimbusds.jose.jwk.ECKey
import com.nimbusds.jose.jwk.gen.ECKeyGenerator
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import org.springframework.web.util.UriComponentsBuilder
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.time.Instant
import java.util.Base64
import java.util.Date
import java.util.UUID

/**
 * A phone as the apps behave (phase 6 E01 design §1–§3): a device key, PKCE, a proof per request, the newest refresh token
 * and a biometric key. Keys are made in memory; a real phone keeps them in its secure hardware.
 */
class TestPhone(
    private val mvc: MockMvcTester,
    val tenant: TestTenant,
    val name: String = "Test phone",
) {
    val key: ECKey = ECKeyGenerator(Curve.P_256).generate()
    val face: ECKey = ECKeyGenerator(Curve.P_256).generate()
    val verifier: String = secret()
    var access: String = ""
    var refresh: String = ""

    /** The person presses Connect on the web's page, signed in with [session]. */
    fun allow(
        session: Cookie,
        changes: Map<String, String> = emptyMap(),
    ): MvcTestResult {
        val body =
            mapOf(
                "clientId" to CLIENT,
                "redirectUri" to REDIRECT,
                "codeChallenge" to sha256(verifier),
                "state" to STATE,
                "keyThumbprint" to key.computeThumbprint().toString(),
                "deviceName" to name,
                "platform" to "ANDROID",
            ) + changes
        return mvc.postJson(tenant, "/api/v1/app/connections", session, JSON.writeValueAsString(body))
    }

    /** The code the browser hands back to the app. */
    fun codeFrom(allowed: MvcTestResult): String {
        assertThat(allowed).hasStatus(HttpStatus.OK)
        val redirect = json(allowed)["redirectTo"].asString()
        assertThat(redirect).startsWith("$REDIRECT?")
        val query = UriComponentsBuilder.fromUriString(redirect).build().queryParams
        assertThat(query.getFirst("state")).isEqualTo(STATE)
        return query.getFirst("code")!!
    }

    fun exchange(
        code: String,
        signedWith: ECKey? = key,
        verifier: String = this.verifier,
        redirect: String = REDIRECT,
    ): MvcTestResult =
        token(
            mapOf("grant_type" to "authorization_code", "code" to code, "redirect_uri" to redirect, "code_verifier" to verifier),
            signedWith,
        )

    fun renew(
        refresh: String = this.refresh,
        signedWith: ECKey? = key,
    ): MvcTestResult = token(mapOf("grant_type" to "refresh_token", "refresh_token" to refresh), signedWith)

    /** Connects from start to end and keeps the tokens. */
    fun connect(session: Cookie): TestPhone = apply { keep(exchange(codeFrom(allow(session)))) }

    fun keep(answer: MvcTestResult): JsonNode {
        assertThat(answer).describedAs(answer.response.contentAsString).hasStatus(HttpStatus.OK)
        return json(answer).also {
            access = it["access_token"].asString()
            refresh = it["refresh_token"].asString()
        }
    }

    private fun token(
        form: Map<String, String>,
        signedWith: ECKey?,
    ): MvcTestResult {
        val request =
            mvc
                .post()
                .uri(TOKEN)
                .with(onHost(tenant.slug))
                .with(fromIp(aClientIp()))
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
        (form + ("client_id" to CLIENT)).forEach { (name, value) -> request.formField(name, value) }
        signedWith?.let { request.header("DPoP", proof("POST", TOKEN, null, it)) }
        return request.exchange()
    }

    /** An API call as the app makes it; every part can be replaced to try what a thief or a bug would send. */
    fun call(
        method: HttpMethod,
        path: String,
        body: String? = null,
        token: String = access,
        proof: String? = proof(method.name(), path, token),
        host: TestTenant = tenant,
        cookies: List<Cookie> = emptyList(),
        headers: Map<String, String> = emptyMap(),
    ): MvcTestResult {
        val request =
            mvc
                .method(method)
                .uri(path)
                .with(onHost(host.slug))
                .with(fromIp(aClientIp()))
                .header("Authorization", "DPoP $token")
        headers.forEach { (name, value) -> request.header(name, value) }
        proof?.let { request.header("DPoP", it) }
        if (cookies.isNotEmpty()) request.cookie(*cookies.toTypedArray())
        body?.let { request.contentType(MediaType.APPLICATION_JSON).content(it) }
        return request.exchange()
    }

    fun get(path: String): MvcTestResult = call(HttpMethod.GET, path)

    fun deviceId(): UUID = UUID.fromString(json(get("/api/v1/app/device"))["id"].asString())

    /** A fresh challenge from the server. */
    fun challenge(): String =
        json(
            call(HttpMethod.POST, "/api/v1/app/challenges").also {
                assertThat(it).hasStatusOk()
            },
        )["challenge"].asString()

    fun turnOnFace(
        challenge: String = challenge(),
        signedWith: ECKey = face,
    ): MvcTestResult {
        val point = face.toPublicJWK()
        val signature = sign(challenge, signedWith)
        return call(
            HttpMethod.PUT,
            "/api/v1/app/device/biometric-key",
            """{"x":"${point.x}","y":"${point.y}","challenge":"$challenge","signature":"$signature"}""",
        )
    }

    fun confirmWithFace(
        challenge: String = challenge(),
        signedWith: ECKey = face,
        device: UUID = deviceId(),
    ): MvcTestResult =
        call(HttpMethod.POST, "/api/v1/app/step-up", """{"challenge":"$challenge","signature":"${sign(challenge, signedWith, device)}"}""")

    fun sign(
        challenge: String,
        signedWith: ECKey = face,
        device: UUID = deviceId(),
    ): String =
        base64(
            Signature.getInstance("SHA256withECDSA").run {
                initSign(signedWith.toECPrivateKey())
                update(AppBiometrics.message(device, challenge))
                sign()
            },
        )

    fun proof(
        method: String,
        path: String,
        token: String?,
        signedWith: ECKey = key,
        host: TestTenant = tenant,
        at: Instant = Instant.now(),
    ): String {
        val claims =
            JWTClaimsSet
                .Builder()
                .jwtID(UUID.randomUUID().toString())
                .claim("htm", method)
                .claim("htu", "http://${host.slug}.localhost${path.substringBefore('?')}")
                .issueTime(Date.from(at))
        token?.let { claims.claim("ath", sha256(it)) }
        val header =
            JWSHeader
                .Builder(JWSAlgorithm.ES256)
                .type(JOSEObjectType("dpop+jwt"))
                .jwk(signedWith.toPublicJWK())
                .build()
        return SignedJWT(header, claims.build()).apply { sign(ECDSASigner(signedWith)) }.serialize()
    }

    companion object {
        const val CLIENT = "memo-app"
        const val REDIRECT = "com.memo.app:/connected"
        const val TOKEN = "/api/v1/app/oauth/token"
        const val STATE = "state-of-the-test-phone"
        private val JSON = JsonMapper()

        fun json(result: MvcTestResult): JsonNode = JSON.readTree(result.response.contentAsString)

        private fun base64(bytes: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

        fun sha256(text: String): String = base64(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))

        private fun secret() = base64(ByteArray(32).also { SecureRandom().nextBytes(it) })
    }
}
