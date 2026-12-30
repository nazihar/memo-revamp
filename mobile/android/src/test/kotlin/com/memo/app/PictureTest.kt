package com.memo.app

import android.graphics.Bitmap
import androidx.core.graphics.createBitmap
import com.memo.app.document.decode
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.ByteArrayOutputStream

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36])
class PictureTest {
    private fun photo(
        width: Int,
        height: Int,
    ) = ByteArrayOutputStream().also { createBitmap(width, height).compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray()

    /** As a camera writes it: the pixels as the sensor has them, and a note (EXIF orientation 6) to turn them. */
    private fun heldUpright(photo: ByteArray): ByteArray {
        val note =
            byteArrayOf(0xFF.toByte(), 0xE1.toByte(), 0, 34) + "Exif".encodeToByteArray() + byteArrayOf(0, 0) +
                "MM".encodeToByteArray() + byteArrayOf(0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0)
        return photo.copyOf(2) + note + photo.copyOfRange(2, photo.size)
    }

    @Test
    fun `a photo is turned the way the camera noted it`() {
        val picture = decode(heldUpright(photo(40, 20)))
        assert(picture.width == 20 && picture.height == 40) { "${picture.width} by ${picture.height}" }
    }

    @Test
    fun `a very large photo is read smaller`() {
        val picture = decode(photo(5000, 4000))
        assert(picture.width == 2500 && picture.height == 2000) { "${picture.width} by ${picture.height}" }
    }
}
