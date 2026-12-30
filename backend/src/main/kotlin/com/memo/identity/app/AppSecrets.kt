package com.memo.identity.app

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Codes, tokens and challenges of the apps: 256 random bits, base64url; only their SHA-256 is stored. */
internal object AppSecrets {
    private const val BYTES = 32
    private val random = SecureRandom()

    fun next(): String = base64(ByteArray(BYTES).also { random.nextBytes(it) })

    fun hash(secret: String): ByteArray = MessageDigest.getInstance("SHA-256").digest(secret.toByteArray(Charsets.UTF_8))

    fun base64(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    /** The bytes of a base64url text; null when it is not one. */
    fun bytes(text: String): ByteArray? = runCatching { Base64.getUrlDecoder().decode(text) }.getOrNull()
}
