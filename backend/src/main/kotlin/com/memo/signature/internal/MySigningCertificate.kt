package com.memo.signature.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.signature.SignerCredentials
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

/** The signer's own active certificate, as the sign dialog shows it (design §3, the lead with T6): never the key. */
data class MySigningCertificateView(
    /** The certificate's subject (RFC 2253). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: String,
    /** Its issuer (RFC 2253). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val issuer: String,
    /** The serial number, lower-case hex. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val serial: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val notBefore: Instant,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val notAfter: Instant,
    /** Issued by the test PKI: "Signed with test certificates". */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val test: Boolean,
    /** The SHA-256 of the certificate's DER encoding, lower-case hex. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val sha256: String,
)

/**
 * `GET /me/signing-certificate` (design §3): the signed-in user's ACTIVE signing certificate through the certificate slot,
 * so a later provider (the client's CA) answers it too. 404 when they have none or signing is off. Their own data, so the
 * read is not audited; the key never leaves the provider.
 */
@RestController
@Tag(name = "signature")
class MySigningCertificateController(
    private val credentials: SignerCredentials,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/api/v1/me/signing-certificate")
    @SignedIn
    @Operation(
        operationId = "getMySigningCertificate",
        summary =
            "My active signing certificate (subject, issuer, serial, validity, test, fingerprint), never the key: 404 when I " +
                "have none or signing is off",
    )
    fun mine(): ResponseEntity<MySigningCertificateView> {
        val view =
            transactions.readInTenant(TenantContext.current()) {
                val actor = actorOrNull()?.takeIf { credentials.enabled }
                actor?.let(credentials::credentialFor)?.let { credential ->
                    val certificate = credential.chain.first()
                    MySigningCertificateView(
                        subject = Certificates.name(certificate.subjectX500Principal),
                        issuer = Certificates.name(certificate.issuerX500Principal),
                        serial = Certificates.serial(certificate),
                        notBefore = certificate.notBefore.toInstant(),
                        notAfter = certificate.notAfter.toInstant(),
                        test = credential.test,
                        sha256 = Certificates.sha256(certificate),
                    )
                }
            } ?: throw CertificateNotFoundException()
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view)
    }
}
