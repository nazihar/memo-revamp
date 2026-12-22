package com.memo.book.annotate

import com.memo.book.api.BookNotFoundException
import com.memo.book.api.BookRejectedException
import com.memo.book.compile.BookPlan
import com.memo.book.store.BookStore
import com.memo.common.web.FieldProblem
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * The author's reads of their annotations (E04 design §3, §4), inside a tenant transaction: the list for one of their own
 * served copies (their annotations placed in it, those it does not carry "on an earlier version", and the notes shared with
 * them in their current copy, [AnnotationShares]), their feed of operations for 6b, and whom they may share with. Only what
 * is within their view now (invariant 2): a hidden annotation is left out entirely, until access returns. Never anyone
 * else's but as a recipient: there is no endpoint that names another person (invariant 5).
 */
@Component
class AnnotationReads(
    private val access: AnnotationAccess,
    private val store: AnnotationStore,
    private val logs: AnnotationLogStore,
    private val shares: AnnotationShares,
    private val books: BookStore,
) {
    /** The caller's annotations for their copy [copyId] of [meetingId]; 404 for a copy that is not theirs or not served. */
    fun list(
        meetingId: UUID,
        copyId: UUID,
    ): AnnotationListResponse {
        val author = access.author(meetingId)
        val copy = author.copy(copyId) ?: throw BookNotFoundException("copy")
        val bookId = copy.copy.bookId
        val entries = store.entries(bookId)
        val visible = store.ofAuthor(meetingId, author.userId).filter { author.sees(it.anchor) }
        val pages = visible.associate { it.id to AnnotationPlacement.page(it.anchor, bookId, entries) }
        val (placed, others) = visible.partition { pages[it.id] != null }
        val plans = author.plans(others.filter { it.anchor.kind == AnchorKind.PAPER }.map { it.anchor.madeOnBookId }.toSet())
        return AnnotationListResponse(
            mine =
                placed
                    .sortedWith(
                        compareBy({ pages[it.id] }, { it.id.toString() }),
                    ).map { AnnotationViews.annotation(it, pages[it.id]) },
            shared = shares.shared(author, copy, entries),
            elsewhere = others.sortedBy { it.id.toString() }.map { elsewhere(it, author, plans) },
        )
    }

    /**
     * What the export writes into [userId]'s copy [copyId] of [meetingId] (E04 T4): their own marks within their view now and
     * placed in that copy, never a note shared with them; 404 for a copy that is not theirs or no longer served.
     */
    fun marks(
        meetingId: UUID,
        userId: UUID,
        copyId: UUID,
    ): List<ExportMark> {
        val author = access.authorOf(meetingId, userId)
        val copy = author.copy(copyId) ?: throw BookNotFoundException("copy")
        val entries = store.entries(copy.copy.bookId)
        return store.ofAuthor(meetingId, userId).filter { author.sees(it.anchor) }.mapNotNull { row ->
            AnnotationPlacement.page(row.anchor, copy.copy.bookId, entries)?.let { page ->
                ExportMark(row.id, page, row.type, row.colour, row.folded().fields, row.updatedAt)
            }
        }
    }

    /** Whom the caller may share a note of [meetingId] with (design §3); 404 when they do not read it. */
    fun recipients(meetingId: UUID): AnnotationRecipientsResponse = shares.recipients(access.author(meetingId))

    /**
     * The caller's operations on [meetingId] after position [after], at most [limit] (1 to 500) scanned, with the meeting's
     * view epoch; `resync` when [epoch] was sent and is not it (PR #409 review B-S7, ADR-0081 as built).
     */
    fun feed(
        meetingId: UUID,
        after: Long,
        limit: Int,
        epoch: Long? = null,
    ): AnnotationFeedResponse {
        if (after < 0 || limit !in 1..MAX_FEED) {
            val field = if (after < 0) "after" else "limit"
            throw BookRejectedException(listOf(FieldProblem(field, "RANGE", "Ask from position 0 on, for 1 to $MAX_FEED operations.")))
        }
        val author = access.author(meetingId)
        val rows = logs.feed(meetingId, author.userId, after, limit)
        val now = books.viewEpoch(meetingId)
        return AnnotationFeedResponse(
            ops = rows.filter { author.sees(it.anchor) }.map(AnnotationViews::feedOp),
            next = rows.lastOrNull()?.seq?.takeIf { rows.size == limit },
            epoch = now,
            resync = epoch != null && epoch != now,
        )
    }

    private fun elsewhere(
        row: AnnotationRow,
        author: AnnotationAuthor,
        plans: Map<UUID, BookPlan>,
    ): AnnotationElsewhereResponse {
        val fields = row.folded().fields
        val number =
            row.anchor.itemId?.let { item ->
                plans[row.anchor.madeOnBookId]
                    ?.sections
                    ?.flatMap { it.lines }
                    ?.firstOrNull { it.itemId == item }
                    ?.number
            }
        return AnnotationElsewhereResponse(
            id = row.id,
            type = row.type,
            colour = row.colour,
            text = fields.text?.ifEmpty { null },
            quote = fields.quote?.ifEmpty { null },
            madeOnRevision = author.books[row.anchor.madeOnBookId]?.builtForRevision ?: 0,
            itemNumber = number,
        )
    }

    companion object {
        /** The most operations one read of the feed scans. */
        const val MAX_FEED = 500
    }
}

/** The annotation answers, built from rows and the feed's operations: the body without its colour, empty texts left out. */
object AnnotationViews {
    /** [row] as its author reads it, at [page] of the copy asked about (null: not placed there). */
    fun annotation(
        row: AnnotationRow,
        page: Int?,
    ): AnnotationResponse {
        val folded = row.folded()
        return AnnotationResponse(
            id = row.id,
            type = row.type,
            colour = row.colour,
            page = page,
            body = if (folded.deleted) null else body(folded.fields),
            audience = folded.fields.audience ?: AnnotationAudience.PRIVATE,
            deleted = folded.deleted,
            updatedAt = row.updatedAt,
        )
    }

    /** A feed row as its author reads it. */
    fun feedOp(row: FeedRow): AnnotationFeedOpResponse =
        AnnotationFeedOpResponse(
            seq = row.seq,
            opId = row.opId,
            annotationId = row.annotationId,
            kind = row.kind,
            clock = row.clock,
            device = row.device,
            payload = row.payload?.let(::payload),
        )

    /** [row], shared with the caller by [name], as they read it at [page] of their current copy: never its audience. */
    fun shared(
        row: AnnotationRow,
        page: Int,
        name: String,
    ): AnnotationSharedResponse =
        AnnotationSharedResponse(
            id = row.id,
            type = row.type,
            colour = row.colour,
            page = page,
            body = body(row.folded().fields),
            author = AnnotationAuthorResponse(row.userId, name),
            updatedAt = row.updatedAt,
        )

    private fun body(fields: AnnotationFields): AnnotationBodyResponse =
        AnnotationBodyResponse(fields.rects, fields.point, fields.strokes, fields.text?.ifEmpty { null }, fields.quote?.ifEmpty { null })

    private fun payload(json: String): AnnotationOpPayloadResponse {
        val created = AnnotationJson.created(json)
        val fields = AnnotationJson.fields(json)
        return AnnotationOpPayloadResponse(
            type = created?.first,
            anchor =
                created?.second?.let {
                    AnnotationAnchorResponse(it.kind, it.madeOnBookId, it.madeOnPage, it.itemId, it.paperId, it.fileVersionId, it.paperPage)
                },
            colour = fields.colour,
            rects = fields.rects,
            point = fields.point,
            strokes = fields.strokes,
            text = fields.text,
            quote = fields.quote,
            audience = fields.audience,
        )
    }
}
