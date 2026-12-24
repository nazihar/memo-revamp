package com.memo.templating.internal

import org.apache.poi.xwpf.usermodel.XWPFDocument
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class PoiHeadedDocumentsTest {
    @Test
    fun `the title and each line with a value come first, then an empty paragraph to write in`() {
        val bytes =
            PoiHeadedDocuments().create(
                "Office note",
                listOf(
                    "Subject" to "Chairs & <desks>",
                    "Author" to " ",
                    "Date" to "24 December 2026",
                ),
            )
        val text = XWPFDocument(bytes.inputStream()).use { d -> d.paragraphs.map { it.text } }
        assertThat(text).containsExactly("Office note", "Subject\tChairs & <desks>", "Date\t24 December 2026", "")
    }
}
