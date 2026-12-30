package com.memo.core.platform

import kotlin.time.Instant

/** [count] bytes from the platform's cryptographic random source. */
internal expect fun secureRandom(count: Int): ByteArray

/** The number of the calendar day [at] falls on in the phone's time zone. */
internal expect fun localDay(at: Instant): Long
