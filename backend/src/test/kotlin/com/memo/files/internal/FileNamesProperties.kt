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
}
