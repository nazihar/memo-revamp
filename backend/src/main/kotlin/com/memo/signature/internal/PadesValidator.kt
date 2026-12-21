package com.memo.signature.internal

import com.memo.signature.AnchorKind
import com.memo.signature.SignatureStatus
import eu.europa.esig.dss.diagnostic.CertificateWrapper
import eu.europa.esig.dss.diagnostic.DiagnosticData
import eu.europa.esig.dss.enumerations.DigestAlgorithm
import eu.europa.esig.dss.enumerations.TimestampType
import eu.europa.esig.dss.model.FileDocument
import eu.europa.esig.dss.model.policy.ValidationPolicy
import eu.europa.esig.dss.model.x509.CertificateToken
import eu.europa.esig.dss.pades.validation.PDFDocumentValidator
import eu.europa.esig.dss.simplereport.SimpleReport
import eu.europa.esig.dss.spi.x509.CommonTrustedCertificateSource
import org.springframework.stereotype.Component
import java.nio.file.Path
import java.security.MessageDigest
import java.security.cert.X509Certificate
import java.time.Clock
import java.time.Instant
import java.util.Date
import java.util.HexFormat

/** A certificate validation trusts (a tenant's root or issuing CA, design §1.1), with its kind. */
data class ValidationAnchor(
    val certificate: X509Certificate,
    val kind: AnchorKind,
)

/** One signature's outcome: the field it is in, the app's status and DSS's own words for it. */
data class SignatureOutcome(
    val fieldName: String,
    val status: SignatureStatus,
    /** DSS's indication and sub-indication; null for an expected signature that is not in the file at all. */
    val indication: String?,
    val subIndication: String?,
    /** SHA-256 (hex) of the signing certificate, when DSS identified it. */
    val certificateSha256: String?,
    val claimedAt: Instant?,
    /** The level DSS found, for example `PAdES_BASELINE_B`; null for a missing signature. */
    val level: String?,
)

/** A validation of one file: each signature, how many document timestamps it carries, and the report's SHA-256. */
data class PadesValidation(
    val signatures: List<SignatureOutcome>,
    val documentTimestamps: Int,
    val reportSha256: String,
) {
    fun outcome(fieldName: String): SignatureOutcome? = signatures.firstOrNull { it.fieldName == fieldName }
}

/**
 * Validates a signed PDF with DSS (ADR-0077, design §1.4): offline (no AIA, CRL or OCSP), with the given anchors as the
 * only trusted certificates, under [OfflineValidationPolicy], PDFBox file-backed. Each signature's verdict is mapped to
 * the app's status by [SignatureStatusMapping]. A signature the caller expects (by field name) that the file no longer
 * has reads [SignatureStatus.CHANGED]: a removed signature is tampering too.
 *
 * Without a timestamp, DSS judges a B-B signature at the time of validation: once the signing certificate has expired,
 * the signature reads [SignatureStatus.CANNOT_CHECK], unless the file was extended to B-T before that (ADR-0077).
 */
@Component
class PadesValidator(
    private val clock: Clock,
) {
    private val policy: ValidationPolicy by lazy { OfflineValidationPolicy.create() }

    fun validate(
        document: Path,
        anchors: List<ValidationAnchor>,
        expectedFields: Collection<String> = emptyList(),
    ): PadesValidation {
        val trusted = CommonTrustedCertificateSource()
        anchors.forEach { trusted.addCertificate(CertificateToken(it.certificate)) }
        val kinds = anchors.associate { sha256(it.certificate.encoded) to it.kind }
        val validator = PDFDocumentValidator(FileDocument(document.toFile()))
        validator.setPdfObjFactory(Dss.fileBackedPdf())
        validator.setCertificateVerifier(Dss.offlineVerifier(trusted))
        validator.setValidationTime(Date.from(clock.instant()))
        validator.setDefaultDigestAlgorithm(DigestAlgorithm.SHA256)
        val reports = validator.validateDocument(policy)
        val found = outcomes(reports.simpleReport, reports.diagnosticData, kinds)
        val missing =
            expectedFields
                .filter { field -> found.none { it.fieldName == field } }
                .map { SignatureOutcome(it, SignatureStatus.CHANGED, null, null, null, null, null) }
        val documentTimestamps = reports.diagnosticData.timestampList.count { it.type == TimestampType.DOCUMENT_TIMESTAMP }
        return PadesValidation(found + missing, documentTimestamps, sha256(reports.xmlDetailedReport.toByteArray()))
    }

    private fun outcomes(
        simple: SimpleReport,
        diagnostic: DiagnosticData,
        kinds: Map<String, AnchorKind>,
    ): List<SignatureOutcome> =
        diagnostic.signatures.map { signature ->
            val chain = diagnostic.getSignatureCertificateChain(signature.id)
            val anchor = chain.firstOrNull { it.isTrusted }?.sha256()?.let(kinds::get)
            val indication = simple.getIndication(signature.id)
            val subIndication = simple.getSubIndication(signature.id)
            SignatureOutcome(
                fieldName = signature.signatureFieldNames.firstOrNull() ?: signature.id,
                status = SignatureStatusMapping.statusOf(indication, subIndication, anchor),
                indication = indication.name,
                subIndication = subIndication?.name,
                certificateSha256 = signature.signingCertificate?.sha256(),
                claimedAt = signature.claimedSigningTime?.toInstant(),
                level = simple.getSignatureFormat(signature.id)?.name,
            )
        }

    /** The certificate's SHA-256 as DSS computed it for the report (the report carries no certificate bytes by default). */
    private fun CertificateWrapper.sha256(): String? =
        digestAlgoAndValue?.takeIf { it.digestMethod == DigestAlgorithm.SHA256 }?.let { HexFormat.of().formatHex(it.digestValue) }

    private fun sha256(bytes: ByteArray): String = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
}
