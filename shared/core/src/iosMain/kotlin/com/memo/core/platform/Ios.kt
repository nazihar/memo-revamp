package com.memo.core.platform

import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.darwin.Darwin
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.usePinned
import okio.FileSystem
import okio.SYSTEM
import platform.Foundation.NSDate
import platform.Foundation.NSHTTPCookieAcceptPolicy
import platform.Foundation.NSTimeZone
import platform.Foundation.NSURLRequestReloadIgnoringLocalCacheData
import platform.Foundation.dateWithTimeIntervalSince1970
import platform.Foundation.localTimeZone
import platform.Security.SecRandomCopyBytes
import platform.Security.errSecSuccess
import platform.Security.kSecRandomDefault
import kotlin.time.Instant

@OptIn(ExperimentalForeignApi::class)
internal actual fun secureRandom(count: Int): ByteArray {
    val bytes = ByteArray(count)
    val status = bytes.usePinned { SecRandomCopyBytes(kSecRandomDefault, count.toULong(), it.addressOf(0)) }
    check(status == errSecSuccess) { "No random bytes ($status)" }
    return bytes
}

// NSURLSession shares cookies and a disk cache unless it is told not to: tokens and memos must reach neither.
internal actual fun platformEngine(): HttpClientEngine =
    Darwin.create {
        configureSession {
            setHTTPCookieStorage(null)
            setHTTPShouldSetCookies(false)
            setHTTPCookieAcceptPolicy(NSHTTPCookieAcceptPolicy.NSHTTPCookieAcceptPolicyNever)
            setURLCache(null)
            setURLCredentialStorage(null)
            setRequestCachePolicy(NSURLRequestReloadIgnoringLocalCacheData)
        }
    }

internal actual val platformFiles: FileSystem = FileSystem.SYSTEM

private const val DAY_SECONDS = 86_400L

internal actual fun localDay(at: Instant): Long {
    val moment = NSDate.dateWithTimeIntervalSince1970(at.epochSeconds.toDouble())
    return (at.epochSeconds + NSTimeZone.localTimeZone.secondsFromGMTForDate(moment)).floorDiv(DAY_SECONDS)
}
