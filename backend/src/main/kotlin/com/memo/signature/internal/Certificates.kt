package com.memo.signature.internal

import java.io.ByteArrayInputStream
import java.security.MessageDigest
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.Base64
import java.util.HexFormat
import javax.security.auth.x500.X500Principal

/** Small certificate helpers of the signature module: fingerprints, names, the stored chain and PEM. */
object Certificates {
    private const val PKI_PATH = "PkiPath"
    private const val RFC822_NAME = 1
    private const val NON_REPUDIATION = 1
    private const val PEM_LINE = 64
    private const val HEX = 16

    /** The SHA-256 of the DER encoding, lower-case hex (as the tables and the API keep it). */
    fun sha256(certificate: X509Certificate): String =
        HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(certificate.encoded))

    /** A distinguished name as RFC 2253 writes it, for example the certificate's subject or issuer. */
    fun name(principal: X500Principal): String = principal.getName(X500Principal.RFC2253)

    fun serial(certificate: X509Certificate): String = certificate.serialNumber.toString(HEX)

    fun selfSigned(certificate: X509Certificate): Boolean = certificate.subjectX500Principal == certificate.issuerX500Principal

    /** The rfc822Name entries of the subject alternative name. */
    fun emails(certificate: X509Certificate): List<String> =
        certificate.subjectAlternativeNames
            .orEmpty()
            .filter { it[0] == RFC822_NAME }
            .map { it[1] as String }

    /** Key usage nonRepudiation (contentCommitment), which a signing certificate must carry (ADR-0077). */
    fun nonRepudiation(certificate: X509Certificate): Boolean = certificate.keyUsage?.getOrNull(NON_REPUDIATION) == true

    /** The chain, the signer's certificate first, as one DER PkiPath. */
    fun encodeChain(chain: List<X509Certificate>): ByteArray = factory().generateCertPath(chain).getEncoded(PKI_PATH)

    /** A chain [encodeChain] wrote, the signer's certificate first. */
    fun decodeChain(encoded: ByteArray): List<X509Certificate> =
        factory().generateCertPath(ByteArrayInputStream(encoded), PKI_PATH).certificates.map { it as X509Certificate }

    fun decode(der: ByteArray): X509Certificate = factory().generateCertificate(ByteArrayInputStream(der)) as X509Certificate

    fun pem(certificate: X509Certificate): String =
        buildString {
            append("-----BEGIN CERTIFICATE-----\n")
            Base64
                .getEncoder()
                .encodeToString(certificate.encoded)
                .chunked(PEM_LINE)
                .forEach { append(it).append('\n') }
            append("-----END CERTIFICATE-----\n")
        }

    private fun factory(): CertificateFactory = CertificateFactory.getInstance("X.509")
}
