package com.memo.core.connect

import kotlinx.serialization.Serializable

internal const val PRODUCT = "memo"

/** `GET /api/v1/app/server`: what an organisation's address says about itself (E01 design §1). */
@Serializable
internal data class ServerAnswer(
    val product: String = "",
    val organisation: String = "",
    val clientId: String = "",
    val redirectUri: String = "",
    val authorizationPath: String = "",
    val tokenPath: String = "",
    val minimumAppVersion: String? = null,
)

/** The organisation this phone is connected, or connecting, to. */
@Serializable
data class Server(
    /** Scheme, host and port: "https://memo.example.org". */
    val origin: String,
    val organisation: String,
    internal val clientId: String,
    internal val redirectUri: String,
    internal val authorizationPath: String,
    internal val tokenPath: String,
) {
    /** The address as a person reads it. */
    val host: String get() = origin.substringAfter("://")
}

/** What the platform opens in the system's browser, and the scheme that brings the person back. */
class SignInPage(
    val url: String,
    val callbackScheme: String,
)

/** "1.4.2" against "1.10": number by number, so 1.10 is newer than 1.4.2. What is not a number counts as 0. */
internal fun olderThan(
    version: String,
    minimum: String,
): Boolean {
    val (mine, least) = listOf(version, minimum).map { v -> v.split('.').map { it.toIntOrNull() ?: 0 } }
    for (i in 0 until maxOf(mine.size, least.size)) {
        val difference = mine.getOrElse(i) { 0 } - least.getOrElse(i) { 0 }
        if (difference != 0) return difference < 0
    }
    return false
}
