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

    fun now(): Instant = phone.now() + ahead

    fun heard(serverNow: Instant) {
        val difference = serverNow - phone.now()
        ahead = if (difference.absoluteValue <= TOLERANCE) Duration.ZERO else difference
    }
}
