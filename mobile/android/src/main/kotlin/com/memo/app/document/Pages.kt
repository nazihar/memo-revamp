package com.memo.app.document

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Build
import androidx.core.graphics.createBitmap
import androidx.core.graphics.scale
import com.memo.app.platform.asDescriptor
import com.memo.core.memos.FileKind
import com.memo.core.memos.ReadableFile
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import kotlin.math.min
import kotlin.math.sqrt

/** The most pixels one page is drawn with: about 48 MB of memory. A closer look only enlarges those. */
private const val MOST_PIXELS = 12_000_000

/** What a document viewer needs of a file: its pages, and each drawn as wide as it is shown. */
interface Pages : AutoCloseable {
    val count: Int

    /** Height divided by width. */
    fun ratio(page: Int): Float

    /** Null when the document was closed meanwhile. */
    suspend fun draw(
        page: Int,
        width: Int,
    ): Bitmap?

    /** The words on the page, for people who listen to it; null when the phone cannot tell. */
    suspend fun text(page: Int): String?
}

internal fun pagesOf(
    context: Context,
    readable: ReadableFile,
): Pages =
    when (readable.kind) {
        FileKind.PDF -> PdfPages(PdfRenderer(readable.file.asDescriptor(context)))
        FileKind.IMAGE -> PicturePage(readable.file.use { decode(it.readAll()) })
    }

/** [PdfRenderer] has one page open at a time and is not made for several threads: the lock keeps both. */
internal class PdfPages(
    private val pdf: PdfRenderer,
    private val work: CoroutineDispatcher = Dispatchers.IO,
) : Pages {
    private val one = Mutex()
    private var open = true
    override val count = pdf.pageCount
    private val ratios = List(count) { index -> pdf.openPage(index).use { it.height.toFloat() / it.width } }

    override fun ratio(page: Int) = ratios[page]

    override suspend fun draw(
        page: Int,
        width: Int,
    ): Bitmap? =
        whileOpen {
            val shown = min(width.toFloat(), sqrt(MOST_PIXELS / ratios[page])).toInt().coerceAtLeast(1)
            val bitmap = createBitmap(shown, (shown * ratios[page]).toInt().coerceAtLeast(1))
            bitmap.eraseColor(Color.WHITE)
            pdf.openPage(page).use { it.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) }
            bitmap
        }

    override suspend fun text(page: Int): String? =
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            null
        } else {
            whileOpen { pdf.openPage(page).use { one -> one.textContents.joinToString(" ") { it.text } } }
        }

    private suspend fun <T> whileOpen(use: () -> T): T? = withContext(work) { one.withLock { if (open) use() else null } }

    /** Waits for the page being drawn, away from the screen's thread. */
    override fun close() {
        CoroutineScope(work).launch {
            one.withLock {
                if (open) pdf.close()
                open = false
            }
        }
    }
}

internal class PicturePage(
    private val picture: Bitmap,
) : Pages {
    override val count = 1

    override fun ratio(page: Int) = picture.height.toFloat() / picture.width

    override suspend fun draw(
        page: Int,
        width: Int,
    ): Bitmap =
        withContext(Dispatchers.Default) {
            // Far larger than shown: scaled once here instead of at every frame.
            if (picture.width <= width * 2) picture else picture.scale(width, (width * ratio(page)).toInt().coerceAtLeast(1))
        }

    override suspend fun text(page: Int): String? = null

    override fun close() = Unit
}

/** A photo from a phone has tens of millions of pixels: it is read at a half, a quarter and so on until it fits. */
internal fun decode(bytes: ByteArray): Bitmap {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
    var part = 1
    while (size.outWidth.toLong() * size.outHeight / (part.toLong() * part) > MOST_PIXELS) part *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = part }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw IOException("Not a picture this phone can show")
}
