package com.memo.memo.internal.rendition

import com.memo.memo.PdfaVerdict
import com.memo.memo.RecordPdfaCheck
import org.springframework.stereotype.Component
import java.nio.file.Path

/** [RecordPdfaCheck] through the records' own validator (PDF/A-2u, ADR-0053). */
@Component
class RecordPdfaChecks(
    private val validator: PdfaValidator,
) : RecordPdfaCheck {
    override fun check(file: Path): PdfaVerdict =
        validator.validate(file, PdfaValidator.PDFA_2U).let { PdfaVerdict(it.compliant, it.failedRules, it.validator, it.error) }
}
