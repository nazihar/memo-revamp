package com.memo.signature.internal

import com.memo.signature.AnchorKind
import com.memo.signature.SignatureStatus
import eu.europa.esig.dss.enumerations.Indication
import eu.europa.esig.dss.enumerations.SubIndication

/**
 * DSS's verdict on one signature, mapped to the app's five statuses (design §1.4). Pure, so it is tested table-driven
 * and mutation-tested in the nightly run.
 *
 *  - PASSED (TOTAL_PASSED, or PASSED) → [SignatureStatus.VALID] or [SignatureStatus.VALID_TEST] by the anchor the chain
 *    reaches; a pass with no known anchor cannot happen with our trust sources, so it reads [SignatureStatus.UNTRUSTED].
 *  - FAILED for the bytes or the document: the signature value or a digest does not match, the PDF structure or byte
 *    range is broken, or a signature constraint failed (our policy fails changes after signing and a swapped
 *    certificate's digest there) → [SignatureStatus.CHANGED].
 *  - No signing certificate could be identified (a swapped certificate) → [SignatureStatus.CHANGED].
 *  - No chain to a trusted certificate → [SignatureStatus.UNTRUSTED].
 *  - Anything else (an expired certificate with no proof of earlier time, a revoked or not yet valid one, a crypto
 *    constraint) → [SignatureStatus.CANNOT_CHECK]: the app does not vouch for it, and the details keep DSS's words.
 */
object SignatureStatusMapping {
    private val changed =
        setOf(
            SubIndication.HASH_FAILURE,
            SubIndication.SIG_CRYPTO_FAILURE,
            SubIndication.FORMAT_FAILURE,
            SubIndication.SIG_CONSTRAINTS_FAILURE,
            SubIndication.NO_SIGNING_CERTIFICATE_FOUND,
        )

    private val untrusted =
        setOf(
            SubIndication.NO_CERTIFICATE_CHAIN_FOUND,
            SubIndication.NO_CERTIFICATE_CHAIN_FOUND_NO_POE,
        )

    fun statusOf(
        indication: Indication,
        subIndication: SubIndication?,
        anchor: AnchorKind?,
    ): SignatureStatus =
        when {
            indication == Indication.TOTAL_PASSED || indication == Indication.PASSED -> {
                when (anchor) {
                    AnchorKind.CUSTOMER -> SignatureStatus.VALID
                    AnchorKind.TEST -> SignatureStatus.VALID_TEST
                    null -> SignatureStatus.UNTRUSTED
                }
            }

            subIndication in changed -> {
                SignatureStatus.CHANGED
            }

            subIndication in untrusted -> {
                SignatureStatus.UNTRUSTED
            }

            else -> {
                SignatureStatus.CANNOT_CHECK
            }
        }
}
