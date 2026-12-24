package com.memo.memo.internal.signing

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MemoSignaturePlaceRecord
import com.memo.jooq.tables.references.MEMO_SIGNATURE_PLACE
import com.memo.memo.internal.rendition.DocumentText
import com.memo.memo.internal.rendition.Spot
import com.memo.memo.internal.rendition.TextAnchor
import com.memo.workflow.RouteEntry
import org.springframework.stereotype.Repository
import tools.jackson.databind.JsonNode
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

    /** For the audit log: which signature and where, never the document's words. */
    fun token(): String = "$slot@${spot.page + 1}:${spot.x.toInt()},${spot.y.toInt()}"
}

/**
 * Where an approval signed, as its record keeps it under the record's hash: the [place] the initiator had chosen, or none;
 * and the number of the template's [mark] that stands for it then. So a place moved after an approval that is carried over
 * never moves the signature to where its owner did not see it.
 */
data class PlaceSigned(
    val place: SignaturePlace?,
    val mark: Int,
) {
    /** Sizes as text, so that they read back the same from the database and the record's hash holds. */
    fun toMap(): Map<String, Any?> =
        linkedMapOf(
            "mark" to mark,
            "chosen" to
                place?.let {
                    linkedMapOf(
                        "slot" to it.slot,
                        "versionId" to it.versionId.toString(),
                        "page" to it.spot.page,
                        "x" to it.spot.x.toString(),
                        "y" to it.spot.y.toString(),
                        "anchor" to
                            it.anchor?.let { a ->
                                linkedMapOf("text" to a.text, "number" to a.number, "dx" to "${a.dx}", "dy" to "${a.dy}")
                            },
                    )
                },
        )

    companion object {
        /** What [node] (a stored [toMap]) says; null when there is none. */
        fun of(node: JsonNode?): PlaceSigned? = node?.get("mark")?.let { PlaceSigned(chosen(node["chosen"]), it.asInt()) }

        private fun chosen(node: JsonNode?): SignaturePlace? {
            if (node == null || node.isNull) return null
            val anchor = node["anchor"]?.takeUnless { it.isNull }
            return SignaturePlace(
                slot = node["slot"].asString(),
                spot = Spot(node["page"].asInt(), node["x"].asString().toFloat(), node["y"].asString().toFloat()),
                anchor =
                    anchor?.let {
                        TextAnchor(
                            it["text"].asString(),
                            it["number"].asInt(),
                            it["dx"].asString().toFloat(),
                            it["dy"].asString().toFloat(),
                        )
                    },
                versionId = UUID.fromString(node["versionId"].asString()),
            )
        }
    }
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
     * along; a step whose approver was replaced keeps it for the new one; a step taken out loses it. The places before and
     * after, for the audit log; null when none changed.
     */
    fun routeChanged(
        memoId: UUID,
        before: List<RouteEntry>,
        after: List<RouteEntry>,
    ): Pair<List<SignaturePlace>, List<SignaturePlace>>? {
        val places = of(memoId)
        val moved = SigningSlots.moved(before, after)
        val kept =
            places.mapNotNull { p ->
                val index = SigningSlots.routeIndex(p.slot)
                if (index == null) p else moved[index]?.let { p.copy(slot = SigningSlots.withRouteIndex(p.slot, it)) }
            }
        if (kept == places) return null
        replace(memoId, kept)
        return places to kept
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
