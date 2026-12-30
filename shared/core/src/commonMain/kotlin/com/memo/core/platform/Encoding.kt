package com.memo.core.platform

import okio.ByteString.Companion.toByteString

private const val COORDINATE = 32
private const val DER_SEQUENCE = 0x30
private const val DER_INTEGER = 0x02
private const val DER_HEADER = 2
private const val BYTE_MASK = 0xff

/** Base64url without padding, as JWS and PKCE write it. */
internal fun ByteArray.base64Url(): String = toByteString().base64Url().trimEnd('=')

internal fun String.sha256Base64Url(): String =
    encodeToByteArray()
        .toByteString()
        .sha256()
        .toByteArray()
        .base64Url()

/**
 * A JWS carries an ES256 signature as r and s, 32 bytes each (RFC 7518 §3.4); the Secure Enclave and the Android
 * Keystore give the DER form: SEQUENCE { INTEGER r, INTEGER s }. A P-256 signature's lengths always fit in one byte.
 */
internal fun derToRaw(der: ByteArray): ByteArray {
    require(der.size > DER_HEADER && der[0].toInt() == DER_SEQUENCE) { "Not a DER signature" }
    val raw = ByteArray(COORDINATE * 2)
    var at = DER_HEADER
    for (part in 0..1) {
        require(der[at].toInt() == DER_INTEGER) { "Not a DER signature" }
        val length = der[at + 1].toInt() and BYTE_MASK
        val start = at + DER_HEADER
        val number = der.copyOfRange(start, start + length).dropWhile { it == 0.toByte() }.toByteArray()
        require(number.size <= COORDINATE) { "Not a P-256 signature" }
        number.copyInto(raw, (part + 1) * COORDINATE - number.size)
        at = start + length
    }
    return raw
}
