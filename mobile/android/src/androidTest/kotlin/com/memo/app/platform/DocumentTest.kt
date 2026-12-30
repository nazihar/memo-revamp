package com.memo.app.platform

import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.memo.app.document.PdfPages
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val WIDTH = 300
private const val HEIGHT = 400

/** The phone's own PDF drawing over a file that is only ever decrypted in memory, and its AES-GCM. */
@RunWith(AndroidJUnit4::class)
class DocumentTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext

    @Test
    fun aSealedDocumentIsDrawnPageByPage() =
        runBlocking {
            val file = Bytes(document())
            val pages = PdfPages(PdfRenderer(descriptorOf(context, file)))

            assertEquals(2, pages.count)
            assertEquals(HEIGHT.toFloat() / WIDTH, pages.ratio(0))
            assertEquals(Color.RED, assertNotNull(pages.draw(0, WIDTH)).getPixel(WIDTH / 2, HEIGHT / 2))
            assertEquals(Color.BLUE, assertNotNull(pages.draw(1, WIDTH)).getPixel(WIDTH / 2, HEIGHT / 2))
            assertEquals(Color.WHITE, assertNotNull(pages.draw(1, WIDTH)).getPixel(1, 1))

            pages.close()
            assertTrue(file.closed.await(10, TimeUnit.SECONDS), "closing the pages closes the file")
            assertNull(pages.draw(0, WIDTH))
        }

    @Test
    fun aDamagedDocumentIsNotShown() {
        val damaged =
            object : AnyPlaceFile {
                override val size = 10_000L

                override fun read(
                    offset: Long,
                    target: ByteArray,
                    count: Int,
                ): Int = throw IOException("damaged")

                override fun close() = Unit
            }

        assertFailsWith<IOException> { PdfRenderer(descriptorOf(context, damaged)) }
    }

    @Test
    fun whatWasSealedOpensOnlyUnchanged() {
        val key = ByteArray(32) { it.toByte() }
        val nonce = ByteArray(12) { 7 }
        val plain = ByteArray(100_000) { (it % 251).toByte() }
        val name = "memo".encodeToByteArray()
        val sealed = GcmSealer.seal(key, nonce, plain, name)

        assertContentEquals(plain, GcmSealer.open(key, nonce, sealed, name))
        assertNull(GcmSealer.open(key, nonce, sealed, "other".encodeToByteArray()))
        assertNull(GcmSealer.open(key, nonce, sealed.also { it[50]++ }, name))
    }

    private fun document(): ByteArray =
        PdfDocument()
            .run {
                listOf(Color.RED, Color.BLUE).forEachIndexed { index, colour ->
                    val page = startPage(PdfDocument.PageInfo.Builder(WIDTH, HEIGHT, index + 1).create())
                    page.canvas.drawRect(50f, 50f, 250f, 350f, Paint().apply { color = colour })
                    finishPage(page)
                }
                ByteArrayOutputStream().also {
                    writeTo(it)
                    close()
                }
            }.toByteArray()

    private class Bytes(
        private val bytes: ByteArray,
    ) : AnyPlaceFile {
        val closed = CountDownLatch(1)
        override val size = bytes.size.toLong()

        override fun read(
            offset: Long,
            target: ByteArray,
            count: Int,
        ): Int {
            val take = minOf(count.toLong(), size - offset).coerceAtLeast(0).toInt()
            bytes.copyInto(target, 0, offset.toInt(), offset.toInt() + take)
            return take
        }

        override fun close() = closed.countDown()
    }
}
