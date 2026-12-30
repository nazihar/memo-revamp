package com.memo.core.platform

import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import okio.FileSystem
import okio.SYSTEM
import java.security.SecureRandom
import java.time.ZoneId
import kotlin.time.Instant
import kotlin.time.toJavaInstant

private val random = SecureRandom()

internal actual fun secureRandom(count: Int): ByteArray = ByteArray(count).also(random::nextBytes)

// OkHttp keeps no cookies and no cache unless it is given one.
internal actual fun platformEngine(): HttpClientEngine =
    OkHttp.create {
        config {
            followRedirects(false)
            followSslRedirects(false)
        }
    }

internal actual val platformFiles: FileSystem = FileSystem.SYSTEM

internal actual fun localDay(at: Instant): Long =
    at
        .toJavaInstant()
        .atZone(ZoneId.systemDefault())
        .toLocalDate()
        .toEpochDay()
