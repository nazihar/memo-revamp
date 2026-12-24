package com.memo.memo.internal

import com.memo.audit.AuditLog
import com.memo.common.authz.ForbiddenException
import com.memo.common.authz.SignedIn
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.etagOf
import com.memo.common.web.refuseIf
import com.memo.docedit.DocumentEditing
import com.memo.files.FileUploads
import com.memo.org.OrgDirectory
import com.memo.templating.HeadedDocuments
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Starts a memo's document in the browser (owner's update 1) when its type has no template: a .docx that opens with the
 * memo's type, subject, classification, author and date, stored as the author's own upload (scanned, bounded, a record),
 * for the in-app editor to open. The document is made and stored outside transactions.
 */
@Service
class MemoBlankDocument(
    private val transactions: TenantTransactions,
    private val memos: Memos,
    private val views: MemoViews,
    private val editing: DocumentEditing,
    private val documents: HeadedDocuments,
    private val uploads: FileUploads,
    private val directory: OrgDirectory,
    private val audit: AuditLog,
) {
    fun start(id: UUID) {
        val (view, today) =
            inTenant {
                val memo = memos.get(id)
                val view = views.of(memo)
                refuseIf(!editing.enabled, "EDITOR_OFF") { "Documents cannot be edited in the browser here. Upload one instead." }
                refuseIf(!memo.status.editable, "WRONG_STATE") { "Only a draft or a memo returned to you can get a document." }
                refuseIf(memo.documentFileId != null, "DOCUMENT_EXISTS") { "This memo has a document already." }
                if (MemoAction.UPLOAD_DOCUMENT !in view.allowedActions) throw ForbiddenException(null)
                refuseIf(MemoAction.WRITE_DOCUMENT !in view.allowedActions, "HAS_TEMPLATE") {
                    "This memo's type has a template. Start from the template."
                }
                view to directory.today()
            }
        val lines =
            listOf(
                "Subject" to view.subject,
                "Classification" to view.classification.name,
                "Author" to view.initiator?.name.orEmpty(),
                "Date" to MemoTemplateValues.date(today),
            )
        // One key per memo as it is now: a double click makes one document.
        uploads.upload(
            MemoDocumentPurpose.KEY,
            id.toString(),
            "${view.subject.take(MAX_NAME)}.docx",
            documents.create(view.type.name, lines),
            "blank-document:$id:${view.version}",
        )
        inTenant { audit.record("memo.document.started", Memos.OBJECT_TYPE, id.toString()) }
    }

    private fun <T> inTenant(block: () -> T): T = transactions.inTenant(TenantContext.current(), block)

    private companion object {
        const val MAX_NAME = 120
    }
}

@RestController
@RequestMapping("/api/v1/memos/{id}")
@Tag(name = "memo")
class MemoBlankDocumentController(
    private val service: MemoBlankDocument,
    private val memos: Memos,
    private val views: MemoViews,
    private val transactions: TenantTransactions,
) {
    @PostMapping("/document/blank")
    @SignedIn
    @Operation(operationId = "startMemoDocument", summary = "Start a draft's document in the browser, with a short heading")
    fun start(
        @PathVariable id: UUID,
    ): ResponseEntity<MemoView> {
        service.start(id)
        val view = transactions.inTenant(TenantContext.current()) { views.of(memos.get(id)) }
        return ResponseEntity.ok().eTag(etagOf(view.version)).body(view)
    }
}
