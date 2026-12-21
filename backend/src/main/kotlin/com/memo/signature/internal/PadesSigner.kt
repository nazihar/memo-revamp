package com.memo.signature.internal

import com.memo.signature.SignerCredential
import com.memo.signature.SigningAlgorithm
import eu.europa.esig.dss.enumerations.DigestAlgorithm
import eu.europa.esig.dss.enumerations.SignatureAlgorithm
import eu.europa.esig.dss.enumerations.SignatureLevel
import eu.europa.esig.dss.model.FileDocument
import eu.europa.esig.dss.model.SignatureValue
import eu.europa.esig.dss.model.x509.CertificateToken
import eu.europa.esig.dss.pades.PAdESSignatureParameters
import eu.europa.esig.dss.pades.signature.PAdESService
import eu.europa.esig.dss.signature.resources.TempFileResourcesHandlerBuilder
import org.apache.pdfbox.Loader
import org.apache.pdfbox.io.IOUtils
import org.springframework.stereotype.Component
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.time.Instant
import java.util.Date

/**
 * What goes into one signature's dictionary (design §1.3): the signer's name, the reason ("Signed as Chair") and the
 * claimed signing time (the moment the signer authorised it). Never an item's title or text.
 */
data class SignatureDetails(
    val signerName: String,
    val reason: String,
    val claimedAt: Instant,
)

/**
 * Signs a PDF at PAdES-BASELINE-B (ADR-0077): an invisible approval signature (no appearance, no DocMDP certification,
 * so PDF/A-2u holds), SHA-256 and the credential's algorithm (RSASSA-PSS). DSS's two steps run around the credential:
 * DSS computes the bytes to be signed, the credential signs them with a key DSS never sees, and DSS writes the signature
 * as an incremental update, so [head]'s bytes are a prefix of [out]'s.
 *
 * DSS signs into a named field only when the field already exists; a new invisible field gets PDFBox's next free name
 * (`Signature1`, `Signature2`…). [sign] returns that name, which identifies the signature in later validations.
 *
 * The head is read from a file and PDFBox runs file-backed; DSS's output goes to temp files in a directory of this call,
 * removed before it returns.
 */
@Component
class PadesSigner {
    /** Writes [head] signed by [credential] to [out] and returns the new signature's field name. */
    fun sign(
        head: Path,
        out: Path,
        credential: SignerCredential,
        details: SignatureDetails,
    ): String {
        val work = Files.createTempDirectory("pades-sign-")
        val resources = TempFileResourcesHandlerBuilder().setTempFileDirectory(work.toFile()).setFileNamePrefix("dss-")
        try {
            val service = PAdESService(Dss.offlineVerifier())
            service.setPdfObjFactory(Dss.fileBackedPdf(resources))
            val document = FileDocument(head.toFile())
            val parameters = parameters(credential, details)
            check(parameters.signatureAlgorithm == dssAlgorithm(credential.algorithm)) { "DSS would not sign in ${credential.algorithm}" }
            val toBeSigned = service.getDataToSign(document, parameters)
            val value = SignatureValue(parameters.signatureAlgorithm, credential.sign(toBeSigned.bytes))
            val signed = service.signDocument(document, parameters, value)
            signed.openStream().use { Files.copy(it, out, StandardCopyOption.REPLACE_EXISTING) }
        } finally {
            resources.clear()
            work.toFile().deleteRecursively()
        }
        return newestSignatureField(out)
    }

    private fun parameters(
        credential: SignerCredential,
        details: SignatureDetails,
    ) = PAdESSignatureParameters().apply {
        signatureLevel = SignatureLevel.PAdES_BASELINE_B
        digestAlgorithm = DigestAlgorithm.SHA256
        signingCertificate = CertificateToken(credential.chain.first())
        certificateChain = credential.chain.map(::CertificateToken)
        // After the certificate: setting it resets the algorithm to the key's default (PKCS#1 v1.5 for RSA).
        encryptionAlgorithm = dssAlgorithm(credential.algorithm).encryptionAlgorithm
        bLevel().signingDate = Date.from(details.claimedAt)
        reason = details.reason
        signerName = details.signerName
    }

    private fun dssAlgorithm(algorithm: SigningAlgorithm): SignatureAlgorithm =
        when (algorithm) {
            SigningAlgorithm.RSASSA_PSS_SHA256 -> SignatureAlgorithm.RSA_SSA_PSS_SHA256_MGF1
        }

    /** The field of the signature whose byte range runs to the end of [file]: the one just written. */
    private fun newestSignatureField(file: Path): String {
        val size = Files.size(file)
        return Loader.loadPDF(file.toFile(), IOUtils.createTempFileOnlyStreamCache()).use { document ->
            document.signatureFields
                .single { field ->
                    // [start of the first range, its length, start of the second, its length]
                    val range = field.signature?.byteRange ?: return@single false
                    range.size == BYTE_RANGE_PARTS && range.takeLast(2).sumOf { it.toLong() } == size
                }.fullyQualifiedName
        }
    }

    private companion object {
        const val BYTE_RANGE_PARTS = 4
    }
}
