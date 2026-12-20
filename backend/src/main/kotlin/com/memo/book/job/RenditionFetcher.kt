package com.memo.book.job

import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileContents
import com.memo.files.FileRenditions
import com.memo.files.FileType
import com.memo.files.Files
import com.memo.files.RenditionKind
import com.memo.files.RenditionState
import org.springframework.stereotype.Component
import java.nio.file.Path
import java.util.UUID
import java.nio.file.Files as NioFiles

/** Where a compile run gets each paper's PDF (design E01 §3.2, steps 1 and 2). */
interface PaperFetcher {
    /** Which of [versionIds] are still waiting for their PDF rendition (PENDING). Inside a tenant transaction. */
    fun waiting(versionIds: Collection<UUID>): Set<UUID>

    /**
     * Writes the PDF of file version [versionId] to [target]: the version itself when it is a PDF, else its DONE PDF
     * rendition. False when there is none (a rendition FAILED, NOT_POSSIBLE or not made, a type without one, a version
     * missing or purged): the paper is then "could not be included". Outside a transaction, with the tenant bound; a
     * storage failure throws.
     */
    fun fetch(
        versionId: UUID,
        target: Path,
    ): Boolean
}

/** [PaperFetcher] over the files module: the pinned version or its PDF rendition, decrypted from object storage. */
@Component
class RenditionFetcher(
    private val files: Files,
    private val contents: FileContents,
    private val renditions: FileRenditions,
    private val transactions: TenantTransactions,
) : PaperFetcher {
    override fun waiting(versionIds: Collection<UUID>): Set<UUID> =
        renditions
            .states(versionIds)
            .filterValues { it[RenditionKind.PDF] == RenditionState.PENDING }
            .keys

    override fun fetch(
        versionId: UUID,
        target: Path,
    ): Boolean {
        val version =
            transactions.readInTenant(TenantContext.current()) { files.version(versionId) }?.takeIf { it.purgedAt == null }
                ?: return false
        return NioFiles.newOutputStream(target).use { out ->
            if (FileType.ofMediaType(version.mediaType) == FileType.PDF) {
                contents.write(version, out)
                true
            } else {
                renditions.write(versionId, RenditionKind.PDF, out)
            }
        }
    }
}
