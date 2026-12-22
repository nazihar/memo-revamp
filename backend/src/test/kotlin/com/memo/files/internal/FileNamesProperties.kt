package com.memo.files.internal

import com.memo.testsupport.anyString
import io.kotest.property.Arb
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.text.Normalizer

class FileNamesProperties {
    @Test
    fun `a sanitised name has no path, no controls, at most 255 characters, and is never empty`() =
        runBlocking<Unit> {
            checkAll(500, Arb.anyString()) { declared ->
                val name = FileNames.sanitise(declared, "pdf")

                assertThat(name).isNotBlank().doesNotContain("/", "\\")
                assertThat(name.length).isLessThanOrEqualTo(FileNames.MAX_LENGTH)
                assertThat(
                    name.none { Character.getType(it) == Character.CONTROL.toInt() || Character.getType(it) == Character.FORMAT.toInt() },
                ).isTrue()
                // No lone surrogate: every high one is followed by a low one, and every low one follows a high one.
                assertThat(name.indices.none { i -> name[i].isHighSurrogate() && !(i + 1 < name.length && name[i + 1].isLowSurrogate()) })
                    .isTrue()
                assertThat(name.indices.none { i -> name[i].isLowSurrogate() && !(i > 0 && name[i - 1].isHighSurrogate()) }).isTrue()
                assertThat(name.last()).isNotIn(' ', '.')
                assertThat(Normalizer.isNormalized(name, Normalizer.Form.NFC)).isTrue()
            }
        }

    @Test
    fun `paths, controls and bidi overrides are removed, and long names keep their extension`() {
        assertThat(FileNames.sanitise("../../etc/passwd", "txt")).isEqualTo("passwd")
        assertThat(FileNames.sanitise("C:\\Users\\x\\Q3 report.pdf", "pdf")).isEqualTo("Q3 report.pdf")
        assertThat(FileNames.sanitise("invoice\u202Efdp.exe", "pdf")).isEqualTo("invoicefdp.exe")
        assertThat(FileNames.sanitise("  ", "png")).isEqualTo("file.png")
        assertThat(FileNames.sanitise("a".repeat(400) + ".docx", "docx")).hasSize(255).endsWith(".docx")
        assertThat(FileNames.extension("Archive.TAR.GZ")).isEqualTo("gz")
        assertThat(FileNames.extension("README")).isNull()
    }

    @Test
    fun `two combining marks that a control kept apart come out in canonical order (E10 C31)`() {
        // Kotest's shrunk input from master CI (run 50991401207, seed -3073739480953866550): U+08F7, NUL, U+031C.
        val name = FileNames.sanitise("\u08F7\u0000\u031C", "pdf")
        assertThat(name).isEqualTo("\u031C\u08F7")
        assertThat(Normalizer.isNormalized(name, Normalizer.Form.NFC)).isTrue()
    }

    @Test
    fun `a lone surrogate is removed, and a shortened name never ends in a space or a dot (the close review's N7, N8)`() {
        assertThat(FileNames.sanitise("\uD800.pdf", "pdf")).isEqualTo("pdf")
        assertThat(FileNames.sanitise("report\uDC00 final.pdf", "pdf")).isEqualTo("report final.pdf")
        assertThat(FileNames.sanitise("\uD83D\uDE00 smile.pdf", "pdf")).isEqualTo("\uD83D\uDE00 smile.pdf")
        // No extension: the cut at 255 lands after "a" × 254 and a space; the space goes.
        assertThat(FileNames.sanitise("a".repeat(254) + " b".repeat(20), "bin")).isEqualTo("a".repeat(254))
        // An extension too long to keep: the cut lands on a dot, which goes.
        val long = "b".repeat(254) + "." + "c".repeat(200)
        assertThat(FileNames.sanitise(long, "bin")).isEqualTo("b".repeat(254))
    }
}
