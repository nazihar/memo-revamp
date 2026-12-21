package com.memo.signature.internal

import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.signature.AnchorKind
import com.memo.signature.SignatureLevel
import com.memo.signature.SignerCredentials
import com.memo.signature.SigningProvider
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Component
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.util.UUID

/** Whether signing is on on this installation, and the tenant's anchors (design §3): every screen reads it first. */
data class SigningStatusView(
    val enabled: Boolean,
    val provider: SigningProvider,
    val level: SignatureLevel,
    /** The active anchors, oldest first; a reader trusts the root to see the signatures as valid. */
    val anchors: List<AnchorView>,
)

data class AnchorView(
    val id: UUID,
    val subject: String,
    val sha256: String,
    val notAfter: Instant,
    val kind: AnchorKind,
    /** A root (self-signed), which "Download the test root" offers; otherwise an issuing CA. */
    val root: Boolean,
)

/** An anchor that is not the tenant's or does not exist, or a signer with no active certificate: 404. */
class CertificateNotFoundException : RuntimeException("Certificate not found")

/** The status and anchor reads, inside a tenant transaction. */
@Component
class SigningStatus(
    private val credentials: SignerCredentials,
    private val anchors: TrustAnchors,
) {
    fun view(): SigningStatusView =
        SigningStatusView(
            enabled = credentials.enabled,
            provider = credentials.provider,
            level = SignatureLevel.PADES_B_B,
            anchors = anchors.active().map { AnchorView(it.id, it.subject, it.sha256, it.notAfter, it.kind, it.root) },
        )

    /** [id]'s certificate, retired anchors included (a reader may need an older root for older signatures). */
    fun anchor(id: UUID): Anchor = anchors.find(id) ?: throw CertificateNotFoundException()
}

/** `GET /signatures/status` and the anchor's certificate (design §3), for every signed-in user of the tenant. */
@RestController
@RequestMapping("/api/v1/signatures")
@Tag(name = "signature")
class SigningStatusController(
    private val status: SigningStatus,
    private val transactions: TenantTransactions,
) {
    @GetMapping("/status")
    @SignedIn
    @Operation(operationId = "signingStatus", summary = "Whether signing is on, the signature level and the organisation's trust anchors")
    fun status(): ResponseEntity<SigningStatusView> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(transactions.readInTenant(TenantContext.current()) { status.view() })

    @GetMapping("/anchors/{id}/certificate")
    @SignedIn
    @Operation(
        operationId = "downloadAnchorCertificate",
        summary = "A trust anchor's certificate as PEM, to trust the test root in a PDF reader",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "The certificate",
                content = [Content(mediaType = PEM, schema = Schema(type = "string"))],
            ),
            ApiResponse(responseCode = "404", description = "No such anchor in this organisation"),
        ],
    )
    fun certificate(
        @PathVariable id: UUID,
    ): ResponseEntity<String> {
        val anchor = transactions.readInTenant(TenantContext.current()) { status.anchor(id) }
        val name = if (anchor.root) "memo-root" else "memo-issuing-ca"
        return ResponseEntity
            .ok()
            .contentType(MediaType.parseMediaType(PEM))
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .attachment()
                    .filename("$name-${anchor.sha256.take(FINGERPRINT_CHARS)}.cer")
                    .build()
                    .toString(),
            ).header("X-Content-Type-Options", "nosniff")
            .cacheControl(CacheControl.noStore())
            .body(Certificates.pem(anchor.certificate))
    }

    private companion object {
        const val PEM = "application/x-pem-file"
        const val FINGERPRINT_CHARS = 8
    }
}
