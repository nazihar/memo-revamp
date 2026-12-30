package com.memo.core.saved

import com.memo.core.platform.toNSData
import platform.Foundation.NSData

/** Up to [count] bytes from [offset], for a `CGDataProvider` with direct access; null when the file is damaged. */
fun VaultFile.data(
    offset: Long,
    count: Int,
): NSData? {
    val target = ByteArray(count)
    return try {
        target.copyOf(read(offset, target, count)).toNSData()
    } catch (_: DamagedFile) {
        null
    }
}

/** The whole file, for `PDFDocument(data:)` or a picture; null when it is damaged. */
fun VaultFile.allData(): NSData? =
    try {
        readAll().toNSData()
    } catch (_: DamagedFile) {
        null
    }
