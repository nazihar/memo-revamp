package com.memo.memo.internal.signing

import com.memo.audit.AuditLog
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.FieldProblem
import com.memo.common.web.refuseIf
import com.memo.files.FileRenditions
import com.memo.files.RenditionKind
import com.memo.memo.internal.Memo
import com.memo.memo.internal.MemoRejectedException
import com.memo.memo.internal.MemoStore
import com.memo.memo.internal.Memos
import com.memo.memo.internal.rendition.DocumentText
import com.memo.memo.internal.rendition.PageSize
import com.memo.memo.internal.rendition.SignatureArt
import com.memo.memo.internal.rendition.Spot
import org.apache.pdfbox.Loader
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.io.ByteArrayOutputStream
import java.util.Collections
import java.util.UUID

/**
 * The text of documents already converted to PDF, with where it is drawn. A version never changes, so the last few are kept
 * in memory; the caller has decided who may read the document. Outside a transaction.
 */
@Component
class SignatureTexts(
    private val renditions: FileRenditions,
) {
    private val kept: MutableMap<UUID, DocumentText> =
        Collections.synchronizedMap(
            object : LinkedHashMap<UUID, DocumentText>(KEPT, LOAD, true) {
                override fun removeEldestEntry(eldest: MutableMap.MutableEntry<UUID, DocumentText>): Boolean = size > KEPT
            },
        )

    /** Null while the PDF is being made, or when it could not be. */
    fun of(versionId: UUID): DocumentText? {
        val before = kept[versionId]
        val pdf = ByteArrayOutputStream()
        return when {
            before != null -> before
            renditions.write(versionId, RenditionKind.PDF, pdf) -> read(pdf.toByteArray()).also { kept[versionId] = it }
            else -> null
        }
    }

    private fun read(pdf: ByteArray): DocumentText = Loader.loadPDF(pdf).use(DocumentText::of)

    private companion object {
        const val KEPT = 32
        const val LOAD = 0.75f
    }
}

/** A place as the initiator chose it: the block's top left corner as shares of the page's width and height. */
data class ChosenPlace(
    val slot: String,
    val page: Int,
    val x: Double,
    val y: Double,
)

/**
 * Choosing where each approver signs (ADR-0084): by the initiator alone, only while they hold the memo, on the document as
 * it is now. Each place is stored with the line of text next to it, so it follows the text until the memo is submitted; from
 * then on it is locked with the document. Approvers and administrators have no way to move one.
 */
@Service
class SignaturePlacing(
    private val memos: Memos,
    private val store: MemoStore,
    private val signatures: MemoSignatures,
    private val places: SignaturePlaceStore,
    private val texts: SignatureTexts,
    private val transactions: TenantTransactions,
    private val audit: AuditLog,
) {
    /**
     * Replaces the places of [memoId] with [chosen], put on document version [versionId]: 409 `WRONG_STATE` once submitted,
     * 409 `DOCUMENT_CHANGED` when the document is a newer one, 409 `NO_PDF` while its pages are being made, 422 for a place
     * off its page or for a signature the route does not ask for. Outside a transaction.
     */
    fun replace(
        memoId: UUID,
        versionId: UUID,
        chosen: List<ChosenPlace>,
    ) {
        val tenant = TenantContext.current()
        transactions.readInTenant(tenant) { held(memoId, versionId) }
        val text = texts.of(versionId)
        refuseIf(text == null, "NO_PDF") { "The document's pages are being made: try again in a moment." }
        checkNotNull(text)
        transactions.inTenant(tenant) {
            checkNotNull(store.lock(memoId))
            val memo = held(memoId, versionId)
            val slots = signatures.of(memo).map { it.slot.key }.toSet()
            val problems = chosen.mapIndexedNotNull { i, c -> problem(c, i, chosen, slots, text) }
            if (problems.isNotEmpty()) throw MemoRejectedException(problems)
            val before = places.of(memoId)
            val after = chosen.map { place(it, versionId, text) }.sortedBy { it.slot }
            if (before == after) return@inTenant
            places.replace(memoId, after)
            audit.record(
                "memo.signature_places.updated",
                Memos.OBJECT_TYPE,
                memoId.toString(),
                before = mapOf("places" to before.map(::token)),
                after = mapOf("places" to after.map(::token), "documentVersionId" to versionId.toString()),
            )
        }
    }

    private fun held(
        memoId: UUID,
        versionId: UUID,
    ): Memo {
        val memo = memos.own(memoId)
        refuseIf(!memo.status.editable, "WRONG_STATE") {
            "The places for signatures can change only while the memo is a draft or returned to you."
        }
        refuseIf(signatures.documentOf(memo)?.id != versionId, "DOCUMENT_CHANGED") {
            "The document changed since you opened it: check the places again."
        }
        return memo
    }

    private fun problem(
        place: ChosenPlace,
        index: Int,
        all: List<ChosenPlace>,
        slots: Set<String>,
        text: DocumentText,
    ): FieldProblem? =
        when {
            place.slot !in slots -> FieldProblem("places[$index].slot", "unknown", "The approval route has no such signature.")
            all.take(index).any { it.slot == place.slot } -> FieldProblem("places[$index].slot", "duplicate", "One place each.")
            place.page !in text.pages.indices -> FieldProblem("places[$index].page", "range", "The document has no such page.")
            place.x !in 0.0..1.0 || place.y !in 0.0..1.0 -> FieldProblem("places[$index]", "range", "The place is off its page.")
            else -> null
        }

    private fun place(
        chosen: ChosenPlace,
        versionId: UUID,
        text: DocumentText,
    ): SignaturePlace {
        val size: PageSize = text.pages[chosen.page]
        val put = Spot(chosen.page, (chosen.x * size.width).toFloat(), (chosen.y * size.height).toFloat())
        val spot = SignatureArt.inside(put, size)
        return SignaturePlace(chosen.slot, spot, text.anchor(spot), versionId)
    }

    /** A place for the audit log: which signature and where, never the document's words. */
    private fun token(place: SignaturePlace): String =
        "${place.slot}@${place.spot.page + 1}:${place.spot.x.toInt()},${place.spot.y.toInt()}"
}
