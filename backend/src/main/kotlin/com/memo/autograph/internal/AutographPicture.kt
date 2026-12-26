package com.memo.autograph.internal

import com.memo.audit.AuditLog
import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.files.ContentRefusal
import com.memo.files.ContentRefused
import com.memo.files.FileInfo
import com.memo.files.FilePurpose
import com.memo.files.FileType
import com.memo.files.FileVersionCreated
import com.memo.files.Files
import com.memo.files.StorageClass
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.io.ByteArrayInputStream
import java.nio.ByteBuffer
import java.nio.channels.SeekableByteChannel
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID
import javax.imageio.ImageIO

/**
 * The picture of a saved signature (ADR-0084): a small PNG the browser made from what the person drew or chose, scanned and
 * checked like every upload, encrypted at rest. Only the person themselves may upload one, and nobody reads it through the
 * files endpoints: the owner sees theirs under `/me/signature`, others only on a document they may read.
 */
@Component
class AutographPicture : FilePurpose {
    override val key = KEY
    override val allowedTypes = setOf(FileType.PNG)
    override val maxBytes = MAX_BYTES
    override val storage = StorageClass.ORDINARY
    override val auditReads = true

    override fun mayUpload(ownerId: String?): Boolean =
        ownerId != null && (ActorContext.currentOrNull()?.actor as? Actor.User)?.userId?.toString() == ownerId

    override fun mayRead(file: FileInfo): Boolean = false

    override fun inspectContent(
        type: FileType,
        open: () -> SeekableByteChannel,
    ) {
        val bytes =
            open().use { channel ->
                val buffer = ByteBuffer.allocate(MAX_BYTES.toInt() + 1)
                while (buffer.hasRemaining()) if (channel.read(buffer) < 0) break
                buffer.array().copyOf(buffer.position())
            }
        PlainPng.problem(bytes)?.let { throw ContentRefused(listOf(ContentRefusal(it, "picture"))) }
    }

    companion object {
        const val KEY = "autograph.picture"
        const val MAX_BYTES = 512L * 1024
    }
}

/**
 * Whether bytes are a plain PNG of a sensible size: only picture chunks (no text, no profile, no animation, nothing after
 * the end), so a photo's place, device or hidden data never travels with a signature; bounded sides, read before the
 * pixels are; and it decodes.
 */
internal object PlainPng {
    const val MAX_WIDTH = 1600
    const val MAX_HEIGHT = 800
    private const val MIN_SIDE = 8
    private const val HEADER = 8
    private const val CHUNK_EXTRA = 12
    private const val WIDTH_AT = 16
    private const val HEIGHT_AT = 20
    private val CHUNKS = setOf("IHDR", "PLTE", "tRNS", "IDAT", "IEND", "sRGB", "gAMA", "cHRM", "pHYs", "sBIT")

    /** The rule [bytes] break, or null. */
    fun problem(bytes: ByteArray): String? {
        val chunks = chunks(bytes)
        return when {
            chunks == null || chunks.first() != "IHDR" || chunks.last() != "IEND" -> "NOT_A_PICTURE"
            !CHUNKS.containsAll(chunks) -> "EXTRA_DATA"
            !fits(ByteBuffer.wrap(bytes)) -> "PICTURE_SIZE"
            !decodes(bytes) -> "NOT_A_PICTURE"
            else -> null
        }
    }

    private fun fits(header: ByteBuffer): Boolean =
        header.getInt(WIDTH_AT) in MIN_SIDE..MAX_WIDTH && header.getInt(HEIGHT_AT) in MIN_SIDE..MAX_HEIGHT

    /** A broken picture makes the reader throw more than IOException. */
    private fun decodes(bytes: ByteArray): Boolean = runCatching { ImageIO.read(ByteArrayInputStream(bytes)) }.getOrNull() != null

    /** The chunk names in order, or null when the bytes are not whole chunks to the last one. */
    private fun chunks(bytes: ByteArray): List<String>? {
        val names = mutableListOf<String>()
        val buffer = ByteBuffer.wrap(bytes)
        var at = HEADER
        while (at + CHUNK_EXTRA <= bytes.size) {
            val length = buffer.getInt(at)
            if (length < 0 || length > bytes.size - at - CHUNK_EXTRA) return null
            names += String(bytes, at + Int.SIZE_BYTES, Int.SIZE_BYTES, Charsets.US_ASCII)
            at += length + CHUNK_EXTRA
        }
        return names.takeIf { at == bytes.size && it.isNotEmpty() }
    }
}

/** A stored picture becomes the person's signature, in the upload's transaction; the one before is retired, not changed. */
@Component
class AutographListener(
    private val store: AutographStore,
    private val files: Files,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    @EventListener
    fun onVersion(event: FileVersionCreated) {
        if (event.purposeKey != AutographPicture.KEY) return
        val user = UUID.fromString(checkNotNull(event.ownerId))
        check((ActorContext.current().actor as? Actor.User)?.userId == user) { "a signature is added by its owner" }
        val picture = checkNotNull(files.version(event.versionId))
        store.lock(user)
        // Read once the save before has ended: a time from before the wait could retire that one before it was made.
        val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
        val before = store.retire(user, now)
        val saved = store.insert(user, picture.id, picture.sha256.lowercase(), now)
        audit.record(
            if (before == null) "autograph.added" else "autograph.changed",
            OBJECT_TYPE,
            saved.id.toString(),
            before = before?.let { mapOf("autographId" to it.id.toString(), "sha256" to it.sha256) },
            after = mapOf("autographId" to saved.id.toString(), "sha256" to saved.sha256),
        )
    }

    companion object {
        const val OBJECT_TYPE = "autograph"
    }
}
