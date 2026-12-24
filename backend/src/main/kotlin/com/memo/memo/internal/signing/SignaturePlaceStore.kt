package com.memo.memo.internal.signing

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MemoSignaturePlaceRecord
import com.memo.jooq.tables.references.MEMO_SIGNATURE_PLACE
import com.memo.memo.internal.rendition.DocumentText
import com.memo.memo.internal.rendition.Spot
import com.memo.memo.internal.rendition.TextAnchor
import com.memo.workflow.RouteEntry
import org.springframework.stereotype.Repository
import java.util.UUID

/**
 * Where the initiator put a step's signature: the spot on the document version it was put on, and the line of text it
 * belongs to there (null on a page without text), which it follows in later versions.
 */
data class SignaturePlace(
    val slot: String,
    val spot: Spot,
    val anchor: TextAnchor?,
    val versionId: UUID,
) {
    /** Where it is in [versionId]'s [text]: exactly where it was put, or with its line of text in another version. */
    fun spotIn(
        versionId: UUID,
        text: DocumentText,
    ): Spot? = if (versionId == this.versionId) spot else anchor?.let { text.locate(it, spot.page) }
}

/** `memo_signature_place` (V27), replaced as a whole for a memo under its row lock. Inside a tenant transaction. */
@Repository
class SignaturePlaceStore(
    private val tenantDsl: TenantDsl,
) {
    fun of(memoId: UUID): List<SignaturePlace> =
        tenantDsl
            .current()
            .selectFrom(MEMO_SIGNATURE_PLACE)
            .where(MEMO_SIGNATURE_PLACE.MEMO_ID.eq(memoId))
            .orderBy(MEMO_SIGNATURE_PLACE.SLOT)
            .fetch { it.place() }

    fun replace(
        memoId: UUID,
        places: List<SignaturePlace>,
    ) {
        val dsl = tenantDsl.current()
        dsl.deleteFrom(MEMO_SIGNATURE_PLACE).where(MEMO_SIGNATURE_PLACE.MEMO_ID.eq(memoId)).execute()
        val rows =
            places.map { p ->
                dsl.newRecord(MEMO_SIGNATURE_PLACE).also {
                    it.tenantId = tenantDsl.tenant().value
                    it.memoId = memoId
                    it.slot = p.slot
                    it.page = p.spot.page
                    it.x = p.spot.x
                    it.y = p.spot.y
                    it.anchor = p.anchor?.text
                    it.anchorNo = p.anchor?.number
                    it.dx = p.anchor?.dx
                    it.dy = p.anchor?.dy
                    it.versionId = p.versionId
                }
            }
        if (rows.isNotEmpty()) dsl.batchInsert(rows).execute()
    }

    /**
     * The route of [memoId] changed from [before] to [after]: a place stays with its step. A step that moved takes its place
     * along; a step whose approver was replaced keeps it for the new one; a step taken out loses it.
     */
    fun routeChanged(
        memoId: UUID,
        before: List<RouteEntry>,
        after: List<RouteEntry>,
    ) {
        val places = of(memoId)
        if (places.none { SigningSlots.routeIndex(it.slot) != null }) return
        val moved = SigningSlots.moved(before, after)
        replace(
            memoId,
            places.mapNotNull { p ->
                val index = SigningSlots.routeIndex(p.slot)
                if (index == null) p else moved[index]?.let { p.copy(slot = SigningSlots.withRouteIndex(p.slot, it)) }
            },
        )
    }

    private fun MemoSignaturePlaceRecord.place(): SignaturePlace {
        val text = anchor
        return SignaturePlace(
            slot = slot,
            spot = Spot(page, x, y),
            anchor = if (text == null) null else TextAnchor(text, anchorNo ?: 0, dx ?: 0f, dy ?: 0f),
            versionId = versionId,
        )
    }
}
