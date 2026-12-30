package com.memo.core.connect

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlin.time.Instant

/** What stays between two starts of the app, in the phone's secret store. */
@Serializable
internal data class Kept(
    val server: Server? = null,
    val pending: Pending? = null,
    val tokens: Tokens? = null,
    /** The sign-in ended and the person has not yet been told. */
    val signedOut: Boolean = false,
)

/** A sign-in under way in the browser: the app may be closed meanwhile. */
@Serializable
internal data class Pending(
    val server: Server,
    val state: String,
    val verifier: String,
)

@Serializable
internal data class Tokens(
    val access: String,
    val refresh: String,
    val accessEndsAt: Instant,
)

@Serializable
internal data class TokenAnswer(
    @SerialName("access_token") val access: String,
    @SerialName("refresh_token") val refresh: String,
    @SerialName("expires_in") val expiresIn: Long,
)

@Serializable
internal data class TokenRefusal(
    val error: String = "",
)
