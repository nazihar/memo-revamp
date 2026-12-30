package com.memo.core.memos

import com.memo.core.api.Api
import com.memo.core.api.AppException
import com.memo.core.api.AppProblem
import com.memo.core.api.Call
import com.memo.core.saved.Saved
import com.memo.core.saved.SavedRecord
import com.memo.core.saved.SavedRecords
import com.memo.core.saved.VaultFile
import com.memo.core.saved.onPhone
import com.memo.core.saved.orNothing
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.HttpMethod
import io.ktor.utils.io.readAvailable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable

private const val CHUNK = 64 * 1024

enum class FileKind { PDF, IMAGE }

/** A document or attachment, ready to show. Close [file] with the page. */
class ReadableFile(
    val kind: FileKind,
    val file: VaultFile,
)

private enum class Preview { PDF, IMAGE, PENDING, NONE }

@Serializable
private data class Renditions(
    val preview: Preview = Preview.NONE,
)

@Serializable
private data class RecordAnswer(
    val current: RecordVersion? = null,
)

@Serializable
private data class RecordVersion(
    val fileId: String? = null,
    val versionId: String? = null,
    val readable: Boolean = false,
)

/**
 * Files to read in the app: PDF as it is, Word and Excel as the PDF the server makes of them, and pictures. They arrive
 * encrypted onto the phone and are read from there, so a page never lies on it in plain form.
 */
class Documents internal constructor(
    private val api: Api,
    private val saved: Saved,
    private val records: SavedRecords,
) {
    private val one = Mutex()

    /**
     * [AppProblem.NOT_READY] while the server still prepares it (try again in a few seconds), [AppProblem.INVALID] for a
     * kind that has no preview, [AppProblem.OFFLINE] when it was not saved and there is no connection.
     */
    @Throws(AppException::class, CancellationException::class)
    suspend fun open(
        memoId: String,
        fileId: String,
        versionId: String,
    ): ReadableFile =
        one.withLock {
            orNothing { saved.file(memoId, versionId) }?.let { ReadableFile(kindOf(it), it) } ?: fetch(memoId, fileId, versionId)
        }

    /** The signed final record of a memo that has ended. */
    @Throws(AppException::class, CancellationException::class)
    suspend fun openRecord(memoId: String): ReadableFile {
        val record =
            orSaved({ records.of(memoId) }) {
                val now = api.get<RecordAnswer>("/api/v1/memos/$memoId/rendition").current?.takeIf { it.readable }
                val (fileId, versionId) = now?.fileId to now?.versionId
                if (fileId == null || versionId == null) throw AppException(AppProblem.NOT_READY)
                SavedRecord(fileId, versionId).also { orNothing { records.keep(memoId, it) } }
            }
        return open(memoId, record.fileId, record.versionId)
    }

    private suspend fun fetch(
        memoId: String,
        fileId: String,
        versionId: String,
    ): ReadableFile {
        val version = "/api/v1/files/$fileId/versions/$versionId"
        val path = version + api.get<Renditions>("$version/renditions").preview.path()
        val file =
            api.stream(HttpMethod.Get, path, Call(accept = "*/*")) { response ->
                saved.receive(memoId, versionId) { writer ->
                    val channel = response.bodyAsChannel()
                    val buffer = ByteArray(CHUNK)
                    while (true) {
                        val count = channel.readAvailable(buffer)
                        if (count < 0) break
                        onPhone { writer.write(buffer, count) }
                    }
                    // A connection that broke off must not leave half a document that looks whole.
                    channel.closedCause?.let { throw it }
                }
            } ?: throw AppException(AppProblem.SERVER)
        return ReadableFile(kindOf(file), file)
    }

    private fun Preview.path() =
        when (this) {
            Preview.PDF -> "/renditions/pdf"
            Preview.IMAGE -> "/content"
            Preview.PENDING -> throw AppException(AppProblem.NOT_READY)
            Preview.NONE -> throw AppException(AppProblem.INVALID, reason = "NO_PREVIEW")
        }

    /** By its first bytes, so a saved file needs nothing remembered beside it. */
    private fun kindOf(file: VaultFile): FileKind {
        val start = ByteArray(PDF_START.size)
        file.read(0, start, start.size)
        return if (start.contentEquals(PDF_START)) FileKind.PDF else FileKind.IMAGE
    }

    private companion object {
        val PDF_START = "%PDF-".encodeToByteArray()
    }
}
