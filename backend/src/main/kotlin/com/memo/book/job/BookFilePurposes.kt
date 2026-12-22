package com.memo.book.job

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.files.FileInfo
import com.memo.files.FilePurpose
import com.memo.files.FileType
import com.memo.files.StorageClass
import org.springframework.stereotype.Component

/**
 * A compiled board book (design E01 §2): a PDF of up to 2 GiB and 5,000 pages, made by the compile job from scanned papers
 * and stored without the scan (ADR-0029 amendment of ADR-0075). Only the system stores one; nobody reads it through the
 * files endpoints (the book module serves it after its own rule, T4). Opening one is audited.
 */
@Component
class BookFilePurpose : FilePurpose {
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
        const val KEY = "book.file"
        const val MAX_BYTES = 2L shl 30
        const val MAX_PAGES = 5_000
    }
}

/**
 * A compiled board book's text, one JSON line per page (`BookText`), for search in E03. Made and read as [BookFilePurpose]
 * is; detected as plain text.
 */
@Component
class BookTextPurpose : FilePurpose {
    override val key = KEY
    override val allowedTypes = setOf(FileType.TEXT)
    override val maxBytes = MAX_BYTES
    override val storage = StorageClass.ORDINARY
    override val auditReads = true
    override val generated = true

    /** Purged by the book purge sweep when no row points to it (E10 C13); the row and hash stay. */
    override val purgeable = true

    override fun mayUpload(ownerId: String?): Boolean = ActorContext.current().actor is Actor.System

    override fun mayRead(file: FileInfo): Boolean = false

    companion object {
        const val KEY = "book.text"

        /** 5,000 pages of at most 200,000 characters a page, as UTF-8 JSON: well within 2 GiB. */
        const val MAX_BYTES = 2L shl 30
    }
}
