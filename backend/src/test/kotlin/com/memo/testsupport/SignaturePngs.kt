package com.memo.testsupport

import java.awt.BasicStroke
import java.awt.Color
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.util.zip.CRC32
import javax.imageio.ImageIO

/** Signature pictures as the browser makes them: ink on a transparent PNG. */
object SignaturePngs {
    private const val AFTER_HEADER = 33

    fun drawn(
        width: Int = 420,
        height: Int = 120,
        ink: Color = Color(0x1E, 0x3A, 0x8A),
    ): ByteArray {
        val image = BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB)
        image.createGraphics().apply {
            color = ink
            stroke = BasicStroke(5f)
            drawLine(10, height - 10, width / 2, 10)
            drawLine(width / 2, 10, width - 10, height / 2)
            dispose()
        }
        return ByteArrayOutputStream().also { ImageIO.write(image, "png", it) }.toByteArray()
    }

    /** [png] with a chunk [name] put after its header, as a camera or an editor adds text or a profile. */
    fun withChunk(
        name: String,
        png: ByteArray = drawn(),
    ): ByteArray {
        val data = "Author: someone".toByteArray()
        val body = name.toByteArray() + data
        val crc = CRC32().also { it.update(body) }.value.toInt()
        val chunk =
            ByteBuffer
                .allocate(body.size + 2 * Int.SIZE_BYTES)
                .putInt(data.size)
                .put(body)
                .putInt(crc)
                .array()
        return png.copyOfRange(0, AFTER_HEADER) + chunk + png.copyOfRange(AFTER_HEADER, png.size)
    }
}
