package com.memo.app.platform

/** A file with a size, readable from any place in it. */
internal interface AnyPlaceFile : AutoCloseable {
    val size: Long

    /** Copies up to [count] bytes from [offset] into [target]; how many, 0 at the end. An `IOException` when it is damaged. */
    fun read(
        offset: Long,
        target: ByteArray,
        count: Int,
    ): Int
}
