package com.memo.signature.internal

import eu.europa.esig.dss.enumerations.Level
import eu.europa.esig.dss.model.policy.ValidationPolicy
import eu.europa.esig.dss.policy.EtsiValidationPolicy
import eu.europa.esig.dss.policy.ValidationPolicyFacade
import eu.europa.esig.dss.policy.jaxb.BasicSignatureConstraints
import eu.europa.esig.dss.policy.jaxb.CertificateConstraints
import eu.europa.esig.dss.policy.jaxb.LevelConstraint

/**
 * memo's validation policy (ADR-0077, design §1.4): DSS's own default policy, as DSS ships it, with a few levels changed
 * in code rather than in a copied policy file, so a DSS upgrade brings its new defaults and DSS stays unmodified.
 *
 *  - **Revocation, lowered to WARN.** No CA exists yet, so no CRL or OCSP response can be found for the signing, issuing
 *    or timestamping certificates (and validation never fetches one). DSS's default fails such a signature as
 *    INDETERMINATE; ours reports the missing revocation data as a warning. The CA work restores FAIL.
 *  - **Changes after signing, raised to FAIL.** Any change in a later revision that is not a signature, a timestamp or
 *    validation data, an annotation added after signing, and a visual difference on a signed page (a shadow attack)
 *    make the signature FAILED, so it reads CHANGED. DSS's default only warns.
 */
object OfflineValidationPolicy {
    const val NAME = "memo PAdES offline (no CA), on DSS's default policy"
    private const val DEFAULT_POLICY = "/policy/constraint.xml"

    fun create(): ValidationPolicy {
        val parameters =
            checkNotNull(javaClass.getResourceAsStream(DEFAULT_POLICY)) { "DSS's default validation policy is missing" }
                .use { ValidationPolicyFacade.newFacade().unmarshall(it) }
        parameters.name = NAME
        val signature = parameters.signatureConstraints.basicSignatureConstraints
        withoutRevocation(signature)
        withoutRevocation(parameters.timestamp.basicSignatureConstraints)
        signature.undefinedChanges = level(Level.FAIL)
        signature.annotationChanges = level(Level.FAIL)
        signature.pdfVisualDifference = level(Level.FAIL)
        return EtsiValidationPolicy(parameters)
    }

    private fun withoutRevocation(constraints: BasicSignatureConstraints) {
        listOfNotNull(constraints.signingCertificate, constraints.caCertificate).forEach(::revocationAsWarning)
    }

    private fun revocationAsWarning(certificate: CertificateConstraints) {
        certificate.revocationDataAvailable = level(Level.WARN)
        certificate.acceptableRevocationDataFound = level(Level.WARN)
    }

    private fun level(level: Level) = LevelConstraint().apply { this.level = level }
}
