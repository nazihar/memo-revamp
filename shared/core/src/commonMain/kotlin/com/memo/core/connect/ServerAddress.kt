package com.memo.core.connect

import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import io.ktor.http.URLProtocol
import io.ktor.http.Url

/** Hosts a debug build may reach without TLS: the computer it runs on, as each simulator names it. */
private val LOCAL_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")

/**
 * The organisation's address from what a person typed or scanned: "memo.example.org", or a whole web address, of which
 * only the host and port are kept. Always HTTPS, except a debug build's own computer.
 */
internal fun serverOrigin(
    typed: String,
    allowLocalHttp: Boolean,
): String {
    val text = typed.trim()
    val address = if ("://" in text) text else "https://$text"
    val url = runCatching { Url(address) }.getOrNull()
    val local = allowLocalHttp && url?.protocol == URLProtocol.HTTP && url.host in LOCAL_HOSTS
    val usable = url != null && isHost(url.host) && url.user == null && (url.protocol == URLProtocol.HTTPS || local)
    if (!usable || text.any(Char::isWhitespace)) throw AppException(AppProblem.BAD_ADDRESS)
    val port = if (url.port == url.protocol.defaultPort) "" else ":${url.port}"
    return "${url.protocol.name}://${url.host.lowercase()}$port"
}

private fun isHost(host: String): Boolean =
    host.isNotEmpty() &&
        host != "localhost/" &&
        host.all { it.isLetterOrDigit() || it in "-.[]:" } &&
        !host.startsWith(".") &&
        !host.endsWith("..")
