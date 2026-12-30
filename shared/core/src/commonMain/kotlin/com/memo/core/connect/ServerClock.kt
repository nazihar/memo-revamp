package com.memo.core.connect

import kotlin.concurrent.Volatile
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/** A smaller difference is the answer's journey and the header's whole seconds, not a wrong clock. */
private val TOLERANCE = 3.seconds

/** The phone's clock, set right by the `Date` of the server's answers: proofs and due dates follow the server. */
internal class ServerClock(
    private val phone: Clock,
) {
    @Volatile
    private var ahead: Duration = Duration.ZERO

    @Volatile
    private var told: Instant? = null

    fun now(): Instant = phone.now() + ahead

    /** What the server last said the time was, once; null when it has said nothing since. */
    fun takeTold(): Instant? = told.also { told = null }

    fun heard(serverNow: Instant) {
        told = serverNow
        val difference = serverNow - phone.now()
        ahead = if (difference.absoluteValue <= TOLERANCE) Duration.ZERO else difference
    }
}
