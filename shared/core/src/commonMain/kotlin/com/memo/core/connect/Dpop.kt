package com.memo.core.connect

import com.memo.core.platform.DeviceKey
import com.memo.core.platform.DeviceKeyGone
import com.memo.core.platform.PublicPoint
import com.memo.core.platform.base64Url
import com.memo.core.platform.derToRaw
import com.memo.core.platform.secureRandom
import com.memo.core.platform.sha256Base64Url
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

private const val PROOF_ID_BYTES = 16

/** RFC 7638: the SHA-256 of the key's required members, in this order and without spaces. */
internal fun thumbprint(key: PublicPoint): String =
    """{"crv":"P-256","kty":"EC","x":"${key.x.base64Url()}","y":"${key.y.base64Url()}"}""".sha256Base64Url()

/**
 * Proofs that a request comes from this phone (DPoP, RFC 9449; E01 design §2): a signed note of the method, the address
 * and the access token, good for one request.
 */
internal class DpopProofs(
    private val deviceKey: DeviceKey,
    private val clock: ServerClock,
) {
    fun proof(
        method: String,
        /** The address without its query or fragment. */
        address: String,
        accessToken: String? = null,
    ): String {
        val key = deviceKey.current() ?: throw DeviceKeyGone()
        val header =
            buildJsonObject {
                put("typ", "dpop+jwt")
                put("alg", "ES256")
                putJsonObject("jwk") {
                    put("kty", "EC")
                    put("crv", "P-256")
                    put("x", key.x.base64Url())
                    put("y", key.y.base64Url())
                }
            }
        val claims =
            buildJsonObject {
                put("jti", secureRandom(PROOF_ID_BYTES).base64Url())
                put("htm", method)
                put("htu", address)
                put("iat", JsonPrimitive(clock.now().epochSeconds))
                accessToken?.let { put("ath", it.sha256Base64Url()) }
            }
        val signed = listOf(header, claims).joinToString(".") { it.toString().encodeToByteArray().base64Url() }
        return "$signed.${derToRaw(deviceKey.sign(signed.encodeToByteArray())).base64Url()}"
    }
}
