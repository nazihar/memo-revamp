package com.memo.templating.internal

import com.memo.templating.HeadedDocuments
import org.apache.poi.xwpf.usermodel.Borders
import org.apache.poi.xwpf.usermodel.XWPFDocument
import org.apache.poi.xwpf.usermodel.XWPFParagraph
import org.openxmlformats.schemas.wordprocessingml.x2006.main.STTabJc
import org.springframework.stereotype.Component
import java.io.ByteArrayOutputStream
import java.math.BigInteger

/**
 * [HeadedDocuments] on Apache POI: plain paragraphs (a tab between label and value, long values wrapped under
 * themselves), so the author can change or delete the heading like any other text.
 */
@Component
internal class PoiHeadedDocuments : HeadedDocuments {
    override fun create(
        title: String,
        lines: List<Pair<String, String>>,
    ): ByteArray =
        XWPFDocument().use { document ->
            document.createParagraph().apply {
                spacingAfter = TITLE_AFTER
                createRun().apply {
                    isBold = true
                    fontFamily = FONT
                    setFontSize(TITLE_SIZE)
                    setText(title)
                }
            }
            val shown = lines.filter { it.second.isNotBlank() }
            shown.forEachIndexed { index, (label, value) ->
                document.createParagraph().apply {
                    spacingAfter = LINE_AFTER
                    hanging()
                    createRun().apply {
                        isBold = true
                        fontFamily = FONT
                        setFontSize(TEXT_SIZE)
                        setText(label)
                        addTab()
                    }
                    createRun().apply {
                        fontFamily = FONT
                        setFontSize(TEXT_SIZE)
                        setText(value)
                    }
                    if (index == shown.lastIndex) borderBottom = Borders.SINGLE
                }
            }
            // Where the author starts to write.
            document.createParagraph().createRun().apply {
                fontFamily = FONT
                setFontSize(TEXT_SIZE)
            }
            ByteArrayOutputStream().also { document.write(it) }.toByteArray()
        }

    /** The value starts at the tab stop, and its further lines too. */
    private fun XWPFParagraph.hanging() {
        indentationLeft = VALUE_AT
        indentationHanging = VALUE_AT
        val properties = ctp.pPr ?: ctp.addNewPPr()
        properties.addNewTabs().addNewTab().apply {
            `val` = STTabJc.LEFT
            pos = BigInteger.valueOf(VALUE_AT.toLong())
        }
    }

    private companion object {
        const val FONT = "Arial"
        const val TITLE_SIZE = 16
        const val TEXT_SIZE = 11

        /** Twentieths of a point: 1.5 inches to the values, 12 pt under the title, 4 pt between lines. */
        const val VALUE_AT = 2160
        const val TITLE_AFTER = 240
        const val LINE_AFTER = 80
    }
}
