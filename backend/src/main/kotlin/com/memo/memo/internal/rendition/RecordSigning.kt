package com.memo.memo.internal.rendition

import com.memo.autograph.Autographs
import com.memo.autograph.SignedAs
import com.memo.memo.RecordSignature
import com.memo.memo.internal.signing.MemoSignature
import com.memo.memo.internal.signing.MemoSignatureState
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/** A signature the final record shows, as planned: what the approval printed, and how to find its place in the document. */
class PlannedSignature(
    val signed: SignedAs,
    /** Who gave the approval, so whose picture it may be. */
    val signer: UUID,
    val at: Instant,
    /** Approved, but an earlier version of the document: the name and time, without the picture. */
    val earlier: Boolean,
    val find: (DocumentText) -> Spot?,
) {
    companion object {
        /** What each approval among [signatures] signed with, on [versionId], the document version the record carries. */
        fun of(
            signatures: List<MemoSignature>,
            versionId: UUID,
        ): List<PlannedSignature> =
            signatures.mapNotNull { s ->
                val approval = s.approval ?: return@mapNotNull null
                val signed = s.signed ?: return@mapNotNull null
                PlannedSignature(
                    signed,
                    approval.actorId,
                    approval.decidedAt,
                    s.state == MemoSignatureState.EARLIER,
                ) { s.spotIn(versionId, it) }
            }
    }
}

/**
 * Puts the signatures on a memo's final record (ADR-0084): drawn over the approved document's pages at their places, and,
 * for those without one, on a page of their own right after it. The stored document is not touched: its hash stays the one
 * every approval recorded, and only the record's PDF shows the signatures. Outside a transaction.
 */
@Component
class RecordSigning(
    private val autographs: Autographs,
) {
    /** [plan] and its [prepared] parts with the signatures on them. */
    fun apply(
        plan: RecordPlan,
        prepared: List<PreparedPart>,
    ): Pair<RecordPlan, List<PreparedPart>> {
        val at = plan.parts.indexOfFirst { it.kind == PartKind.DOCUMENT }
        if (plan.signatures.isEmpty() || at < 0) return plan to prepared
        val wanted =
            plan.signatures.map { s ->
                val note = if (s.earlier) EARLIER else null
                val picture = if (s.earlier) null else autographs.png(s.signed, s.signer)
                WantedSignature(RecordSignature(picture, s.signed.name, s.signed.position, s.signed.actingFor, s.at, note), s.find)
            }
        val document = prepared[at]
        val pdf = document.part as? RecordPart.Pdf
        val (placed, left) =
            pdf?.let { SignatureArt.place(it.file, wanted) } ?: (emptyList<PlacedSignature>() to wanted.map { it.signature })
        val parts = prepared.toMutableList()
        if (pdf != null) parts[at] = document.copy(part = pdf.copy(signatures = placed))
        return if (left.isEmpty()) plan to parts else withPage(plan, parts, at + 1, left)
    }

    /** [plan] and its [parts] with a page for the signatures [left], at [index]. */
    private fun withPage(
        plan: RecordPlan,
        parts: MutableList<PreparedPart>,
        index: Int,
        left: List<RecordSignature>,
    ): Pair<RecordPlan, List<PreparedPart>> {
        val title = "Signatures for ${plan.metadata.identifier}"
        val page = signaturesPage(plan.header, plan.footer, title, left)
        val added = PlannedPart.Pages(PartKind.SIGNATURES, "Signatures", "S-", page)
        parts.add(index, PreparedPart(RecordPart.Generated(added.title, added.label, page), false))
        val signed =
            plan.copy(
                parts = plan.parts.toMutableList().apply { add(index, added) },
                textItems = plan.textItems.flatMap { if (it == RecordPlanner.APPROVALS) listOf(title, it) else listOf(it) },
            )
        return signed to parts
    }

    companion object {
        const val EARLIER = "Approved an earlier version"

        /** The page added for signatures without a place on the document. */
        fun signaturesPage(
            header: String,
            footer: String,
            title: String,
            signatures: List<RecordSignature>,
        ) = PageDocument(header, footer, listOf(Block.Title(title), Block.Signatures(signatures)))
    }
}
