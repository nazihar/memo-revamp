package com.memo.book.compile

import org.assertj.core.api.Assertions.assertThat
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import kotlin.math.abs

/**
 * Golden images of the book's pages (`src/test/resources/golden/book`): a rendering matches its image within a tolerance
 * (anti-aliasing differs a little between platforms). Set `GOLDEN_UPDATE=true` to rewrite them (then review them); a
 * missing image is written and the test fails until it is reviewed.
 */
object GoldenImages {
    private const val CHANNEL_TOLERANCE = 64
    private const val PIXEL_SHARE = 0.005

    fun check(
        name: String,
        image: BufferedImage,
    ) {
        val path = Path.of("src/test/resources/golden/book", name)
        if (System.getenv("GOLDEN_UPDATE") == "true" || !Files.exists(path)) {
            Files.createDirectories(path.parent)
            ImageIO.write(image, "png", path.toFile())
            if (System.getenv("GOLDEN_UPDATE") != "true") error("golden image $name was missing and has been written: review it")
            return
        }
        val expected = ImageIO.read(path.toFile())
        assertThat(image.width to image.height).isEqualTo(expected.width to expected.height)
        var different = 0
        for (x in 0 until image.width) {
            for (y in 0 until image.height) {
                if (distance(image.getRGB(x, y), expected.getRGB(x, y)) > CHANNEL_TOLERANCE) different++
            }
        }
        assertThat(different.toDouble() / (image.width * image.height)).describedAs(name).isLessThan(PIXEL_SHARE)
    }

    private fun distance(
        a: Int,
        b: Int,
    ): Int = (0..2).maxOf { shift -> abs((a shr (shift * 8) and 0xFF) - (b shr (shift * 8) and 0xFF)) }
}
