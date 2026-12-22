package com.memo.book

import com.memo.book.annotate.AnnotationAccess
import com.memo.book.annotate.AnnotationAudience
import com.memo.book.annotate.AnnotationColour
import com.memo.book.annotate.AnnotationOpKind
import com.memo.book.annotate.AnnotationOpRequest
import com.memo.book.annotate.AnnotationOpStatus
import com.memo.book.annotate.AnnotationOps
import com.memo.book.annotate.AnnotationOpsRequest
import com.memo.book.annotate.AnnotationStore
import com.memo.book.annotate.AnnotationType
import com.memo.book.annotate.InkStroke
import com.memo.book.api.BookNotFoundException
import com.memo.book.compile.BookEntryKind
import com.memo.common.id.IdGenerator
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import java.util.UUID

/** What a seeder marks (Phase 5 E04 T7): a highlight, a note or a drawing. */
enum class SeedMarkType { HIGHLIGHT, NOTE, INK }

/**
 * A mark a seeder makes on the first page of [itemId]'s paper in its author's copy, with [text] (a highlight's note or the
 * note's words) and [quote]; [withSecretary] shares it with the secretary.
 */
data class SeedMark(
    val itemId: UUID,
    val type: SeedMarkType,
    val text: String? = null,
    val quote: String? = null,
    val withSecretary: Boolean = false,
)

/**
 * Board books and annotations for seeders (the demo tenant, Phase 5 E03 and E04 T7), through the same services as the API,
 * as the user bound to the current unit of work. Never called from requests. Copies are made by the book jobs, so a
 * seeder waits for them ([currentCopy]) rather than making them itself.
 */
@Service
class BookSeeding(
    private val access: AnnotationAccess,
    private val store: AnnotationStore,
    private val ops: AnnotationOps,
    private val transactions: TenantTransactions,
    private val ids: IdGenerator,
    /** Whether the book jobs make copies here (`memo.book.copying`; off in the integration tests, which make them by hand). */
    @param:Value("\${memo.book.copying:true}") val copying: Boolean,
) {
    /** Whether [userId] has any live mark on [meetingId]: a seeder's "already there". */
    fun hasMarks(
        meetingId: UUID,
        userId: UUID,
    ): Boolean = transactions.readInTenant(TenantContext.current()) { store.ofAuthor(meetingId, userId).isNotEmpty() }

    /** [userId]'s current copy of [meetingId] once it is made for [revision]; null before, or when they do not read it. */
    fun currentCopy(
        meetingId: UUID,
        userId: UUID,
        revision: Int,
    ): UUID? =
        transactions.readInTenant(TenantContext.current()) {
            val author =
                try {
                    access.authorOf(meetingId, userId)
                } catch (_: BookNotFoundException) {
                    return@readInTenant null
                }
            author
                .current()
                ?.takeIf { it.copy.issuedForRevision == revision }
                ?.copy
                ?.id
        }

    /**
     * Makes [marks] as the bound user on their copy [copyId] of [meetingId], in one batch as the web sends it (each a
     * CREATE, then a SHARE for those shared with the secretary); how many operations were applied.
     */
    fun mark(
        meetingId: UUID,
        copyId: UUID,
        marks: List<SeedMark>,
    ): Int {
        val pages =
            transactions.readInTenant(TenantContext.current()) {
                val copy = access.author(meetingId).copy(copyId) ?: throw BookNotFoundException("copy")
                store
                    .entries(copy.copy.bookId)
                    .filter { it.kind == BookEntryKind.PAPER && it.itemId != null }
                    .groupBy { checkNotNull(it.itemId) }
                    .mapValues { (_, entries) -> entries.minOf { it.firstPage } }
            }
        val device = ids.next()
        var clock = 0L
        val requests =
            marks.flatMap { mark ->
                val page = pages[mark.itemId] ?: throw BookNotFoundException("paper")
                val id = ids.next()
                val create = create(mark, id, page, copyId, device, ++clock)
                if (mark.withSecretary) {
                    listOf(
                        create,
                        AnnotationOpRequest(
                            ids.next(),
                            id,
                            AnnotationOpKind.SHARE,
                            ++clock,
                            device,
                            audience = AnnotationAudience(secretary = true),
                        ),
                    )
                } else {
                    listOf(create)
                }
            }
        return ops.apply(meetingId, AnnotationOpsRequest(requests, copyId)).results.count { it.status == AnnotationOpStatus.APPLIED }
    }

    private fun create(
        mark: SeedMark,
        id: UUID,
        page: Int,
        copyId: UUID,
        device: UUID,
        clock: Long,
    ): AnnotationOpRequest {
        val base =
            AnnotationOpRequest(
                ids.next(),
                id,
                AnnotationOpKind.CREATE,
                clock,
                device,
                copyId = copyId,
                page = page,
                text = mark.text,
                quote = mark.quote,
            )
        return when (mark.type) {
            SeedMarkType.HIGHLIGHT -> base.copy(type = AnnotationType.HIGHLIGHT, colour = AnnotationColour.YELLOW, rects = listOf(LINE))
            SeedMarkType.NOTE -> base.copy(type = AnnotationType.NOTE, colour = AnnotationColour.BLUE, point = POINT)
            SeedMarkType.INK -> base.copy(type = AnnotationType.INK, colour = AnnotationColour.RED, strokes = listOf(STROKE))
        }
    }

    private companion object {
        /** In the page frame (0 to 10,000, origin top left): a line of the paper's text, a point beside it, a tick under it. */
        val LINE = listOf(900, 1_450, 5_200, 320)
        val POINT = listOf(8_600, 1_600)
        val STROKE = InkStroke(30, listOf(1_000, 2_400, 1_600, 2_800, 3_400, 2_200))
    }
}
