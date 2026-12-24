package com.memo.autograph.internal

import com.memo.audit.AuditLog
import com.memo.autograph.Autograph
import com.memo.autograph.Autographs
import com.memo.autograph.SignaturePictures
import com.memo.autograph.SignedAs
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** My saved signature: absent fields when I have none, and what is printed with it when I approve. */
@Schema(name = "MySignature")
data class MySignatureResponse(
    @field:Schema(description = "Absent: none saved. Changes with the picture (use it in the picture's URL)")
    val id: UUID?,
    val addedAt: Instant?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val name: String,
    val position: String?,
)

/**
 * The signed-in person's own saved signature (ADR-0084). It is added or changed by uploading a file with purpose
 * `autograph.picture` for oneself. There is no endpoint that takes a person: an administrator has none for others.
 */
@RestController
@SignedIn
@RequestMapping("/api/v1/me/signature")
@Tag(name = "me")
class MySignatureController(
    private val autographs: Autographs,
    private val store: AutographStore,
    private val transactions: TenantTransactions,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    @GetMapping
    @Operation(operationId = "getMySignature", summary = "My saved signature")
    fun get(): ResponseEntity<MySignatureResponse> {
        val (saved, printed) = read { autographs.current() to autographs.preview() }
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(MySignatureResponse(saved?.id, saved?.createdAt, printed.name, printed.position))
    }

    @GetMapping("/picture")
    @Operation(
        operationId = "getMySignaturePicture",
        summary = "The picture of my saved signature",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "PNG",
                content = [Content(mediaType = "image/png", schema = Schema(type = "string", format = "binary"))],
            ),
            ApiResponse(responseCode = "404", description = "None saved", content = [Content()]),
        ],
    )
    fun picture(): ResponseEntity<ByteArray> =
        SignaturePictures.response(read { autographs.current() }?.let { autographs.png(SignedAs(it.id, it.sha256, "", null), it.userId) })

    @DeleteMapping
    @Operation(
        operationId = "removeMySignature",
        summary = "Remove my saved signature",
        description = "Documents already signed keep the signature they were signed with.",
        responses = [ApiResponse(responseCode = "204", description = "None saved now", content = [Content()])],
    )
    fun remove(): ResponseEntity<Void> {
        transactions.inTenant(TenantContext.current()) {
            autographs.current()?.let { saved: Autograph ->
                store.retire(saved.userId, clock.instant())
                audit.record(
                    "autograph.removed",
                    AutographListener.OBJECT_TYPE,
                    saved.id.toString(),
                    before = mapOf("autographId" to saved.id.toString(), "sha256" to saved.sha256),
                )
            }
        }
        return ResponseEntity.noContent().build()
    }

    private fun <T> read(block: () -> T): T = transactions.readInTenant(TenantContext.current(), block)
}
