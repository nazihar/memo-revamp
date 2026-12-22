package com.memo.book.compile

import org.apache.pdfbox.io.MemoryUsageSetting
import org.apache.pdfbox.io.RandomAccessStreamCache.StreamCacheCreateFunction
import java.nio.file.Path

/**
 * PDFBox's scratch files for a document read or written in a run's spool (PR #409 security review M5, L7): in the
 * directory of the file it reads or writes (the run's own, so the spool's cap counts them and the run's end deletes them;
 * never `java.io.tmpdir`), at most [MAX_BYTES] for one document. Past that PDFBox throws an `IOException`: a paper is
 * then unreadable, and a book or copy is tried again later.
 */
object Scratch {
    /** The most one document's scratch may hold: the run spool's cap. */
    const val MAX_BYTES: Long = 2L shl 30

    /** Scratch beside [file], in its directory. */
    fun beside(
        file: Path,
        max: Long = MAX_BYTES,
    ): StreamCacheCreateFunction = MemoryUsageSetting.setupTempFileOnly(max).setTempDir(file.toAbsolutePath().parent.toFile()).streamCache
}
