package com.memo.core.saved

import com.memo.core.platform.STORE_KEY
import com.memo.core.platform.Sealer
import com.memo.core.platform.SecretStore
import com.memo.core.platform.secureRandom
import okio.BufferedSink
import okio.FileHandle
import okio.FileSystem
import okio.IOException
import okio.Path
import okio.buffer
import okio.use

private const val ERASE_TRIES = 3
private const val KEY_BYTES = 32
private const val NONCE_BYTES = 12
private const val TAG_BYTES = 16
private const val WRAPPED_BYTES = KEY_BYTES + TAG_BYTES
private const val SEGMENT = 64 * 1024
private const val SEALED_SEGMENT = SEGMENT + TAG_BYTES
private const val LONG_BYTES = 8
private const val BYTE_BITS = 8
private val MAGIC = "MEMO1".encodeToByteArray()
private val HEADER = MAGIC.size + NONCE_BYTES + WRAPPED_BYTES
private val NOTHING = ByteArray(0)

/**
 * Files that only this installation can read (ADR-0092). Each has a random key of its own, sealed under the store key,
 * which the phone's secret store holds; losing that key makes every file unreadable. The content is sealed in 64 KiB
 * segments, each with its number and whether it is the last one in its nonce (the STREAM construction, as in age), so
 * a page can be read without the pages before it and a cut, reordered or changed file is refused. The plain bytes are
 * never on disk.
 */
internal class Vault(
    private val files: FileSystem,
    private val folder: Path,
    private val sealer: Sealer,
    private val secrets: SecretStore,
) {
    fun write(name: String): VaultWriter {
        files.createDirectories(folder)
        val part = folder / "$name.part"
        val key = secureRandom(KEY_BYTES)
        val nonce = secureRandom(NONCE_BYTES)
        // Before the file is made: without the phone's key there is nothing to write.
        val sealedKey = sealer.seal(storeKey(), nonce, key, context(name))
        val sink = files.sink(part).buffer()
        sink.write(MAGIC).write(nonce).write(sealedKey)
        return VaultWriter(sink, key, sealer, onDone = { files.atomicMove(part, folder / name) }, onDrop = { files.delete(part) })
    }

    fun write(
        name: String,
        bytes: ByteArray,
    ) = write(name).use {
        it.write(bytes, bytes.size)
        it.finish()
    }

    /** The file, or null when there is none or it is not whole and ours. */
    fun open(name: String): VaultFile? {
        val path = folder / name
        if (!files.exists(path)) return null
        // Before the file is opened: a locked phone does not give it.
        val storeKey = storeKey()
        val handle = files.openReadOnly(path)
        val key =
            ByteArray(HEADER)
                .takeIf { handle.readFully(0, it) }
                ?.takeIf { it.copyOf(MAGIC.size).contentEquals(MAGIC) }
                ?.let { bytes ->
                    val nonce = bytes.copyOfRange(MAGIC.size, MAGIC.size + NONCE_BYTES)
                    sealer.open(storeKey, nonce, bytes.copyOfRange(MAGIC.size + NONCE_BYTES, HEADER), context(name))
                }
        if (key == null) handle.close()
        return key?.let { VaultFile(handle, it, sealer) }
    }

    fun read(name: String): ByteArray? = open(name)?.use { it.readAll() }

    fun delete(name: String) = files.delete(folder / name, mustExist = false)

    /** How much room the files take on the phone. */
    fun bytes(): Long = names().sumOf { files.metadataOrNull(folder / it)?.size ?: 0 }

    fun names(): List<String> = files.listOrNull(folder).orEmpty().map { it.name }

    fun eraseAll() {
        repeat(ERASE_TRIES) {
            try {
                return files.deleteRecursively(folder, mustExist = false)
            } catch (_: IOException) {
                // A file was being written in it at that moment.
            }
        }
        files.deleteRecursively(folder, mustExist = false)
    }

    private fun storeKey(): ByteArray = secrets.read(STORE_KEY) ?: secureRandom(KEY_BYTES).also { secrets.write(STORE_KEY, it) }

    /** Binds a file's key to its name, so one file cannot be put in another's place. */
    private fun context(name: String) = "memo-saved-v1/$name".encodeToByteArray()
}

/** Writes one file from start to end. Closing it without [finish] leaves nothing behind. */
internal class VaultWriter(
    private val sink: BufferedSink,
    private val key: ByteArray,
    private val sealer: Sealer,
    private val onDone: () -> Unit,
    private val onDrop: () -> Unit,
) : AutoCloseable {
    private val held = ByteArray(SEGMENT)
    private var filled = 0
    private var number = 0L
    private var open = true

    fun write(
        bytes: ByteArray,
        count: Int,
    ) {
        var at = 0
        while (at < count) {
            // A full segment waits until more comes: only then is it known not to be the last.
            if (filled == SEGMENT) seal(last = false)
            val take = minOf(SEGMENT - filled, count - at)
            bytes.copyInto(held, filled, at, at + take)
            filled += take
            at += take
        }
    }

    fun finish() {
        seal(last = true)
        open = false
        sink.close()
        onDone()
    }

    private fun seal(last: Boolean) {
        sink.write(sealer.seal(key, segmentNonce(number, last), held.copyOf(filled), NOTHING))
        number++
        filled = 0
    }

    override fun close() {
        if (!open) return
        open = false
        sink.close()
        onDrop()
    }
}

/** A file being read, from any place in it. Used by one thread at a time. */
class VaultFile internal constructor(
    private val handle: FileHandle,
    private val key: ByteArray,
    private val sealer: Sealer,
) : AutoCloseable {
    private val body = handle.size() - HEADER
    private val segments = (body + SEALED_SEGMENT - 1) / SEALED_SEGMENT
    private var cachedNumber = -1L
    private var cached = NOTHING

    /** The plain size in bytes. */
    val size: Long = body - segments * TAG_BYTES

    /** Copies up to [count] bytes from [offset] into [target]; how many, 0 at the end. Throws when the file is damaged. */
    fun read(
        offset: Long,
        target: ByteArray,
        count: Int,
    ): Int {
        var done = 0
        while (done < count && offset + done < size) {
            val at = offset + done
            val segment = segment(at / SEGMENT)
            val from = (at % SEGMENT).toInt()
            val take = minOf(segment.size - from, count - done)
            segment.copyInto(target, done, from, from + take)
            done += take
        }
        return done
    }

    fun readAll(): ByteArray {
        check(size <= Int.MAX_VALUE) { "Too large to read whole" }
        // The last segment is opened even when it is empty, so a cut file is noticed.
        segment(segments - 1)
        return ByteArray(size.toInt()).also { read(0, it, it.size) }
    }

    /** Whether every part of it is as it was written. */
    internal fun isWhole(): Boolean =
        try {
            for (number in 0 until segments) segment(number)
            segments > 0
        } catch (_: DamagedFile) {
            false
        }

    private fun segment(number: Long): ByteArray {
        if (number == cachedNumber) return cached
        val start = number * SEALED_SEGMENT
        val sealed = ByteArray(minOf(SEALED_SEGMENT.toLong(), body - start).coerceAtLeast(0).toInt())
        val plain =
            if (handle.readFully(HEADER + start, sealed)) {
                sealer.open(key, segmentNonce(number, last = number == segments - 1), sealed, NOTHING)
            } else {
                null
            }
        cached = plain ?: throw DamagedFile()
        cachedNumber = number
        return cached
    }

    override fun close() = handle.close()
}

/** The file is not as it was written. */
class DamagedFile internal constructor() : IOException("The saved file is damaged")

private fun FileHandle.readFully(
    offset: Long,
    target: ByteArray,
): Boolean {
    var done = 0
    while (done < target.size) {
        val read = read(offset + done, target, done, target.size - done)
        if (read <= 0) return false
        done += read
    }
    return true
}

private fun segmentNonce(
    number: Long,
    last: Boolean,
): ByteArray {
    val nonce = ByteArray(NONCE_BYTES)
    for (i in 0 until LONG_BYTES) {
        nonce[NONCE_BYTES - 2 - i] = (number shr (BYTE_BITS * i)).toByte()
    }
    nonce[NONCE_BYTES - 1] = if (last) 1 else 0
    return nonce
}
