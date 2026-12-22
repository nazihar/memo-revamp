package com.memo.book.copy

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.files.FileInfo
import com.memo.files.FilePurpose
import com.memo.files.FileType
import com.memo.files.StorageClass
import org.springframework.stereotype.Component

/**
 * A reader's watermarked copy of a board book (E02 design §2): a PDF of up to 2 GiB and 5,000 pages, made by the copy job
 * from a stored book and stored without the scan (ADR-0029 amendment of ADR-0075). Only the system stores one; nobody
 * reads it through the files endpoints (the book module serves it after its own rule, T3). Opening one is audited.
 */
@Component
class CopyFilePurpose : FilePurpose {
    override val key = KEY
    override val allowedTypes = setOf(FileType.PDF)
    override val maxBytes = MAX_BYTES
    override val maxPdfPages = MAX_PAGES
    override val storage = StorageClass.ORDINARY
    override val auditReads = true
    override val generated = true

    /** Purged by the book purge sweep when no row points to it (E10 C13); the row and hash stay. */
    override val purgeable = true

    override fun mayUpload(ownerId: String?): Boolean = ActorContext.current().actor is Actor.System

    override fun mayRead(file: FileInfo): Boolean = false

    companion object {
        const val KEY = "book.copy"
        const val MAX_BYTES = 2L shl 30
        const val MAX_PAGES = 5_000
    }
}
