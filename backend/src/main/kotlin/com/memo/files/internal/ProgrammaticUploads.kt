package com.memo.files.internal

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.storage.ObjectStore
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileUploads
import com.memo.files.GeneratedFiles
import com.memo.files.UploadRefusedException
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

/** [FileUploads] over the same pipeline as `POST /files`. */
@Component
internal class ProgrammaticUploads(
    private val uploads: Uploads,
    private val clamd: ClamdClient,
    private val store: FileStore,
    private val transactions: TenantTransactions,
    private val objects: ObjectStore,
    private val crypto: FileCrypto,
) : FileUploads {
    override fun ready(): Boolean = clamd.enabled && runCatching { clamd.version() }.isSuccess

    override fun upload(
        purposeKey: String,
        ownerId: String?,
        name: String,
        bytes: ByteArray,
        idempotencyKey: String,
    ): UUID = uploads.upload(UploadRequest(purposeKey, ownerId, null, null, name, bytes.size.toLong(), idempotencyKey, bytes.inputStream()))

    override fun uploadFile(
        purposeKey: String,
        ownerId: String?,
        name: String,
        file: Path,
        idempotencyKey: String,
    ): UUID =
        Files.newInputStream(file).use {
            uploads.upload(UploadRequest(purposeKey, ownerId, null, null, name, Files.size(file), idempotencyKey, it))
        }

    override fun uploadVersionFile(
        fileId: UUID,
        expectedFileVersion: Long,
        name: String,
        file: Path,
        idempotencyKey: String,
    ): UUID =
        Files.newInputStream(file).use {
            uploads.upload(UploadRequest(null, null, fileId, expectedFileVersion, name, Files.size(file), idempotencyKey, it))
        }

    override fun uploadVersion(
        fileId: UUID,
        expectedFileVersion: Long,
        name: String,
        bytes: ByteArray,
        idempotencyKey: String,
    ): UUID =
        uploads.upload(
            UploadRequest(null, null, fileId, expectedFileVersion, name, bytes.size.toLong(), idempotencyKey, bytes.inputStream()),
        )

    override fun copyFrom(
        versionId: UUID,
        purposeKey: String,
        ownerId: String?,
        idempotencyKey: String,
        expectedSha256: String,
    ): UUID {
        val tenant = TenantContext.current()
        val (version, stored) =
            transactions.readInTenant(tenant) {
                val version = requireNotNull(store.version(versionId)) { "unknown file version" }
                require(version.purgedAt == null) { "file version purged" }
                version to requireNotNull(store.storedObject(versionId))
            }
        return try {
            CopySource(tenant, stored, objects, crypto).use { source ->
                uploads.upload(
                    UploadRequest(
                        purposeKey = purposeKey,
                        ownerId = ownerId,
                        fileId = null,
                        expectedFileVersion = null,
                        declaredName = version.name,
                        declaredLength = version.sizeBytes,
                        idempotencyKey = idempotencyKey,
                        body = source,
                        expectedSha256 = expectedSha256.lowercase(),
                        rateLimited = false,
                    ),
                )
            }
        } catch (e: UploadRejected) {
            throw UploadRefusedException(e.reason.name, e)
        }
    }
}

/**
 * [GeneratedFiles] over the upload pipeline without its scan (ADR-0029 amendment of ADR-0075): for generated purposes and
 * the system actor only.
 */
@Component
internal class GeneratedStore(
    private val uploads: Uploads,
    private val purposes: Purposes,
    private val store: FileStore,
    private val transactions: TenantTransactions,
) : GeneratedFiles {
    override fun store(
        purposeKey: String,
        ownerId: String?,
        name: String,
        file: Path,
        pdfPages: Int?,
        idempotencyKey: String,
    ): UUID {
        require(purposes[purposeKey]?.generated == true) { "not a generated file purpose: $purposeKey" }
        return upload(purposeKey, ownerId, null, null, name, file, pdfPages, idempotencyKey)
    }

    override fun storeVersion(
        fileId: UUID,
        expectedFileVersion: Long,
        name: String,
        file: Path,
        pdfPages: Int?,
        idempotencyKey: String,
    ): UUID {
        val purpose = transactions.readInTenant(TenantContext.current()) { store.info(fileId) }?.purpose
        require(purpose != null && purposes[purpose]?.generated == true) { "not a generated file: $fileId" }
        return upload(null, null, fileId, expectedFileVersion, name, file, pdfPages, idempotencyKey)
    }

    @Suppress("LongParameterList")
    private fun upload(
        purposeKey: String?,
        ownerId: String?,
        fileId: UUID?,
        expectedFileVersion: Long?,
        name: String,
        file: Path,
        pdfPages: Int?,
        idempotencyKey: String,
    ): UUID {
        check(ActorContext.current().actor is Actor.System) { "generated files are stored by the system only" }
        return try {
            Files.newInputStream(file).use {
                uploads.upload(
                    UploadRequest(
                        purposeKey = purposeKey,
                        ownerId = ownerId,
                        fileId = fileId,
                        expectedFileVersion = expectedFileVersion,
                        declaredName = name,
                        declaredLength = Files.size(file),
                        idempotencyKey = idempotencyKey,
                        body = it,
                        rateLimited = false,
                        generated = true,
                        pdfPages = pdfPages,
                    ),
                )
            }
        } catch (e: UploadRejected) {
            throw UploadRefusedException(e.reason.name, e)
        }
    }
}
