package com.memo.signature.internal

import com.memo.common.authz.StepUpCheck
import com.memo.common.context.ActorContext
import com.memo.identity.AuthenticationContext
import org.springframework.stereotype.Component
import tools.jackson.databind.SerializationFeature
import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest
import java.time.Duration
import java.time.Instant
import java.util.HexFormat

/**
 * ADR-0051's evidence of a signer's authorisation (design E06 §1.3, threat model R1): how they were authenticated (the
 * session's factors and times, the step-up and its age, the session's hash), from where (IP address, user agent), and what
 * they authorised (the request, the slot, the head they saw, the certificate, the claimed time). Stored as canonical JSON
 * (keys sorted), and hashed: at authorisation on its own, and once signed, chained to the previous revision's signature
 * ([chained]): the SHA-256 of the canonical JSON followed by the previous signature's evidence hash.
 */
@Component
class SigningEvidence(
    private val authentication: AuthenticationContext,
    private val stepUp: StepUpCheck,
    json: JsonMapper,
) {
    private val canonical: JsonMapper = json.rebuild().enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS).build()

    /** The actor's evidence now, for authorising [what] at [at]; the step-up's age in seconds alongside. */
    fun of(
        at: Instant,
        what: Map<String, Any?>,
    ): Map<String, Any?> {
        val evidence = authentication.current()
        val proven = stepUp.provenAt()
        val client = ActorContext.current().client
        return what +
            mapOf(
                "authentication" to
                    mapOf(
                        "factors" to evidence?.factors.orEmpty(),
                        "authenticatedAt" to evidence?.authenticatedAt?.toString(),
                        "passwordAt" to evidence?.passwordAt?.toString(),
                        "secondFactorAt" to evidence?.secondFactorAt?.toString(),
                        "stepUpRequired" to true,
                        "stepUpAt" to proven?.toString(),
                        "stepUpAgeSeconds" to proven?.let { Duration.between(it, at).seconds.coerceAtLeast(0) },
                        "sessionHash" to evidence?.sessionHash,
                    ) + evidence?.deviceId?.let { mapOf("deviceId" to it.toString()) }.orEmpty(),
                "client" to mapOf("ip" to client?.ip, "userAgent" to client?.userAgent),
            )
    }

    /** [evidence] as canonical JSON (keys sorted at every level). */
    fun canonical(evidence: Map<String, Any?>): String = canonical.writeValueAsString(evidence)

    /** Stored evidence ([stored], as the database gives it back) as canonical JSON again. */
    fun recanonical(stored: String): String = canonical.writeValueAsString(canonical.readValue(stored, Map::class.java))

    /** The SHA-256 of [canonicalJson], chained to [previous] (the previous revision's signature), or on its own. */
    fun chained(
        canonicalJson: String,
        previous: String?,
    ): String = sha256(canonicalJson + previous.orEmpty())

    companion object {
        fun sha256(text: String): String =
            HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)))
    }
}
