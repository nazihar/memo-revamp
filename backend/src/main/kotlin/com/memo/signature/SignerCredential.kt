package com.memo.signature

import java.security.PublicKey
import java.security.Signature
import java.security.cert.X509Certificate
import java.security.spec.MGF1ParameterSpec
import java.security.spec.PSSParameterSpec
import java.util.UUID

/**
 * One signer's certificate and the means to sign with its key (ADR-0077, design §1.5). The key never leaves the provider
 * that holds it: the signing core hands over the bytes to be signed and gets the signature value back. No DSS types here,
 * so a provider for the client's CA (a KMS, PKCS#11, a remote signing service) needs nothing of DSS.
 */
interface SignerCredential {
    val id: UUID

    /** The signer's certificate first, then its issuers up to (and including) the root. */
    val chain: List<X509Certificate>

    /** Issued by the test PKI (`TestPki`): such signatures are shown as made with a test certificate. */
    val test: Boolean

    val algorithm: SigningAlgorithm

    /** The signature value over [toBeSigned], in [algorithm]. */
    fun sign(toBeSigned: ByteArray): ByteArray
}

/**
 * How a credential signs. RSASSA-PSS with SHA-256 (MGF1 SHA-256, a 32-byte salt): DSS's default cryptographic policy
 * keeps RSASSA-PSS of 3000 bits and more open-ended, while it retires PKCS#1 v1.5 (research §3). ECDSA joins with the
 * CA work, if a client's CA issues EC keys.
 */
enum class SigningAlgorithm(
    val label: String,
) {
    RSASSA_PSS_SHA256("RSASSA-PSS/SHA-256") {
        override fun newSignature(): Signature =
            Signature.getInstance("RSASSA-PSS").apply {
                setParameter(PSSParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA256, PSS_SALT_BYTES, 1))
            }
    },
    ;

    /** A JCA signature engine set up for this algorithm, ready for `initSign` or `initVerify`. */
    abstract fun newSignature(): Signature

    companion object {
        private const val PSS_SALT_BYTES = 32

        /** The algorithm a key of this kind signs with; refuses a kind the signing core does not support. */
        fun forKey(key: PublicKey): SigningAlgorithm =
            when (key.algorithm) {
                "RSA" -> RSASSA_PSS_SHA256
                else -> throw IllegalArgumentException("Unsupported signing key algorithm ${key.algorithm}")
            }
    }
}
