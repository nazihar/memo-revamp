package com.memo.app.journey

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import java.nio.ByteBuffer
import java.time.Clock
import java.util.Locale
import java.util.UUID
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

private const val STEP = 30_000L
private const val JSON = "application/json"

/** The secrets of the demo organisation's people, as `ci/e2e-stack.sh` made them. */
class Demo(
    val password: String,
    val authenticator: String,
)

/**
 * Someone of the demo organisation at a computer: what the web does for them, over the same addresses. They sign in with
 * their password and a code, as everyone does.
 */
class Colleague(
    private val server: String,
    private val demo: Demo,
    private val email: String,
    private val clock: Clock = Clock.systemUTC(),
) {
    private val cookies = mutableMapOf<String, String>()
    val id: String

    init {
        call("GET", "/auth/csrf")
        call("POST", "/auth/login", JSONObject().put("email", email).put("password", demo.password))
        withCode { call("POST", "/auth/mfa", JSONObject().put("code", it)) }
        id = json("GET", "/auth/session").getJSONObject("user").getString("id")
    }

    /** The server takes each half minute's code once, and the next one a little early. */
    private fun withCode(attempt: (String) -> Unit) {
        val now = clock.millis() / STEP
        for (step in listOf(now, now + 1)) {
            if (runCatching { attempt(code(step)) }.isSuccess) return
        }
        Thread.sleep((now + 1) * STEP - clock.millis() + 1_000)
        attempt(code(now + 2))
    }

    /** RFC 6238. */
    private fun code(step: Long): String {
        val mac = Mac.getInstance("HmacSHA1").apply { init(SecretKeySpec(base32(demo.authenticator), "HmacSHA1")) }
        val hash = mac.doFinal(ByteBuffer.allocate(Long.SIZE_BYTES).putLong(step).array())
        val number = ByteBuffer.wrap(hash, hash.last().toInt() and 0xf, Int.SIZE_BYTES).int and Int.MAX_VALUE
        return String.format(Locale.ROOT, "%06d", number % 1_000_000)
    }

    /** Presses Connect on the page the app opened at [address]; where the browser then goes. */
    fun connect(address: URL): String {
        val asked = address.query.split('&').associate { it.substringBefore('=') to URLDecoder.decode(it.substringAfter('='), "UTF-8") }
        val body =
            mapOf(
                "clientId" to "client_id",
                "redirectUri" to "redirect_uri",
                "codeChallenge" to "code_challenge",
                "state" to "state",
                "keyThumbprint" to "dpop_jkt",
                "deviceName" to "device_name",
                "platform" to "platform",
            ).mapValues { asked.getValue(it.value) }
        return json("POST", "/app/connections", JSONObject(body)).getString("redirectTo")
    }

    /** Takes every phone of theirs away, as on My security. */
    fun removePhones() = list("/me/app-devices").forEach { call("DELETE", "/me/app-devices/${it.getString("id")}") }

    fun phones(): Int = list("/me/app-devices").size

    /** Writes a memo with a document and an attachment, and sends it to [approver]. */
    fun sendMemo(
        subject: String,
        approver: Colleague,
        attachment: ByteArray,
    ): String {
        val type = list("/memo-types").first { it.getString("name") == "General memo" }.getString("id")
        val memo = json("POST", "/memos", JSONObject().put("subject", subject).put("typeId", type)).getString("id")
        upload("/files?purpose=memo.document&owner=$memo", "memo.docx", docx("Version 1"))
        upload("/files?purpose=memo.attachment&owner=$memo", "annex.pdf", attachment)
        call(
            "PUT",
            "/memos/$memo/route",
            JSONObject().put("approvers", JSONArray(listOf(approver.id))),
            version = memo(memo).getLong("version"),
        )
        call("POST", "/memos/$memo/submit", JSONObject())
        return memo
    }

    /** Puts a new version in, and sends it again. */
    fun sendAgain(memo: String) {
        val document = memo(memo).getJSONObject("document")
        val file = document.getString("fileId")
        upload("/files/$file/versions", "memo.docx", docx("Version 2, with the annex"), document.getLong("fileVersion"))
        call("POST", "/memos/$memo/resubmit", JSONObject())
    }

    fun memo(id: String) = json("GET", "/memos/$id")

    private fun json(
        method: String,
        path: String,
        body: JSONObject? = null,
    ) = JSONTokener(call(method, path, body)).nextValue() as JSONObject

    private fun list(path: String): List<JSONObject> {
        val all = JSONTokener(call("GET", path)).nextValue()
        val items = all as? JSONArray ?: (all as JSONObject).getJSONArray("items")
        return (0 until items.length()).map(items::getJSONObject)
    }

    private fun call(
        method: String,
        path: String,
        body: JSONObject? = null,
        version: Long? = null,
    ): String =
        send(method, path, body?.toString()?.encodeToByteArray(), version) {
            if (body != null) setRequestProperty("Content-Type", JSON)
        }

    private fun upload(
        path: String,
        name: String,
        bytes: ByteArray,
        version: Long? = null,
    ) = send("POST", path, bytes, version) {
        setRequestProperty("Content-Type", "application/octet-stream")
        setRequestProperty("Content-Disposition", "attachment; filename=\"$name\"")
    }

    private fun send(
        method: String,
        path: String,
        body: ByteArray?,
        version: Long?,
        more: HttpURLConnection.() -> Unit,
    ): String {
        val connection = URL("$server/api/v1$path").openConnection() as HttpURLConnection
        connection.requestMethod = method
        connection.setRequestProperty("Cookie", cookies.entries.joinToString("; ") { "${it.key}=${it.value}" })
        cookies["XSRF-TOKEN"]?.let { connection.setRequestProperty("X-XSRF-TOKEN", URLDecoder.decode(it, "UTF-8")) }
        connection.setRequestProperty("Idempotency-Key", UUID.randomUUID().toString())
        version?.let { connection.setRequestProperty("If-Match", "\"$it\"") }
        connection.more()
        if (body != null) {
            connection.doOutput = true
            connection.outputStream.use { it.write(body) }
        }
        val status = connection.responseCode
        connection.headerFields
            .filterKeys { it.equals("Set-Cookie", ignoreCase = true) }
            .values
            .flatten()
            .map { it.substringBefore(';') }
            .forEach { cookies[it.substringBefore('=')] = it.substringAfter('=') }
        val answer =
            (
                if (status <
                    400
                ) {
                    connection.inputStream
                } else {
                    connection.errorStream
                }
            )?.use { it.readBytes().decodeToString() }.orEmpty()
        check(status < 400) { "$email: $method $path answered $status $answer" }
        return answer
    }
}

private fun base32(text: String): ByteArray {
    val bits = text.map { "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(it).toString(2).padStart(5, '0') }.joinToString("")
    return bits
        .chunked(Byte.SIZE_BITS)
        .filter { it.length == Byte.SIZE_BITS }
        .map { it.toInt(2).toByte() }
        .toByteArray()
}

/** The smallest Word document. [text] makes each version's bytes different. */
private fun docx(text: String): ByteArray {
    val head = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"""
    val kinds = "application/vnd.openxmlformats"
    val schemas = "http://schemas.openxmlformats.org"
    val word = "$kinds-officedocument.wordprocessingml.document.main+xml"
    val parts =
        listOf(
            "[Content_Types].xml" to
                """<Types xmlns="$schemas/package/2006/content-types"><Default Extension="rels" """ +
                """ContentType="$kinds-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>""" +
                """<Override PartName="/word/document.xml" ContentType="$word"/></Types>""",
            "_rels/.rels" to
                """<Relationships xmlns="$schemas/package/2006/relationships"><Relationship Id="rId1" """ +
                """Type="$schemas/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>""",
            "word/document.xml" to
                """<w:document xmlns:w="$schemas/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>$text</w:t></w:r></w:p>""" +
                "</w:body></w:document>",
        )
    val bytes = ByteArrayOutputStream()
    ZipOutputStream(bytes).use { zip ->
        parts.forEach { (name, content) ->
            zip.putNextEntry(ZipEntry(name))
            zip.write((head + content).encodeToByteArray())
        }
    }
    return bytes.toByteArray()
}
