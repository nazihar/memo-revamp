package com.memo.app.platform

import android.content.Context
import android.os.Handler
import android.os.HandlerThread
import android.os.ParcelFileDescriptor
import android.os.ProxyFileDescriptorCallback
import android.os.storage.StorageManager
import android.system.ErrnoException
import android.system.OsConstants
import com.memo.core.saved.DamagedFile
import com.memo.core.saved.VaultFile
import java.io.IOException

/**
 * An encrypted file as `PdfRenderer` wants it: a descriptor whose every read decrypts just what was asked for. The plain
 * document is never written anywhere. Closing the descriptor closes the file.
 */
fun VaultFile.asDescriptor(context: Context): ParcelFileDescriptor {
    val file = this
    val readable =
        object : AnyPlaceFile {
            override val size = file.size

            override fun read(
                offset: Long,
                target: ByteArray,
                count: Int,
            ): Int =
                try {
                    file.read(offset, target, count)
                } catch (e: DamagedFile) {
                    throw IOException(e)
                }

            override fun close() = file.close()
        }
    return descriptorOf(context, readable)
}

internal fun descriptorOf(
    context: Context,
    file: AnyPlaceFile,
): ParcelFileDescriptor {
    val thread = HandlerThread("document").apply { start() }
    val reader =
        object : ProxyFileDescriptorCallback() {
            override fun onGetSize(): Long = file.size

            override fun onRead(
                offset: Long,
                size: Int,
                data: ByteArray,
            ): Int =
                try {
                    file.read(offset, data, size)
                } catch (e: IOException) {
                    throw ErrnoException("read", OsConstants.EIO, e)
                }

            override fun onRelease() {
                file.close()
                thread.quitSafely()
            }
        }
    return context
        .getSystemService(StorageManager::class.java)
        .openProxyFileDescriptor(ParcelFileDescriptor.MODE_READ_ONLY, reader, Handler(thread.looper))
}
