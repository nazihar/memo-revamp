package com.memo.book.annotate

import com.memo.book.compile.BookEntryKind
import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.BookAnnotationRecord
import com.memo.jooq.tables.references.BOOK_ANNOTATION
import com.memo.jooq.tables.references.BOOK_ENTRY
import org.jooq.JSONB
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** An annotation's row: its author, type, anchor and folded state (design §1.4). */
data class AnnotationRow(
    val id: UUID,
    val meetingId: UUID,
    val userId: UUID,
    val type: AnnotationType,
    val anchor: Anchor,
    val colour: AnnotationColour,
    /** The stored body (geometry, text, quote); null once deleted. */
    val body: String?,
    val shared: Boolean,
    val shareSecretary: Boolean,
    val deletedAt: Instant?,
    val head: OpKey,
    /** The CREATE's clock: every later operation is clocked after it. */
    val createdClock: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
    val version: Long,
    /** The named members it is shared with (`book_annotation_recipient`, in id order); empty when private. */
    val members: List<UUID> = emptyList(),
) {
    /** Its audience: its named members and the secretary flag (private once deleted). */
    fun audience(): AnnotationAudience = AnnotationAudience(members, shareSecretary)

    /** Its folded state, with its audience. */
    fun folded(): Folded {
        val fields = body?.let { AnnotationJson.fields(it, colour) } ?: AnnotationFields(colour = colour)
        return Folded(fields.copy(colour = colour, audience = audience()), deletedAt != null, head)
    }
}

/** A part of a book (`book_entry`): its kind, what it stands for, and its pages. */
data class EntryRow(
    val kind: BookEntryKind,
    val itemId: UUID?,
    val paperId: UUID?,
    val fileVersionId: UUID?,
    val firstPage: Int,
    val pages: Int,
) {
    /** Whether [page] of the book is one of this part's. */
    fun holds(page: Int): Boolean = page >= firstPage && page < firstPage + pages
}

/**
 * The annotations' folded state (design §1.4), inside a tenant transaction: read by author or id, inserted by the first
 * fold and updated by later ones through guarded updates (`annotation_guard`: the author, type and anchor never change,
 * nothing changes once deleted, the version moves by one). Never deleted. With the book's parts the anchors are resolved
 * from. Only `book.annotate` reads these tables.
 */
@Repository
class AnnotationStore(
    private val tenantDsl: TenantDsl,
    private val shares: AnnotationShareStore,
) {
    /** The annotations of [ids], whoever made them (an id already taken, or the author's own to change), with their members. */
    fun byIds(ids: Collection<UUID>): List<AnnotationRow> =
        if (ids.isEmpty()) {
            emptyList()
        } else {
            tenantDsl
                .current()
                .selectFrom(BOOK_ANNOTATION)
                .where(BOOK_ANNOTATION.ID.`in`(ids))
                .fetch(::row)
                .let(shares::withMembers)
        }

    /** [userId]'s live annotations of [meetingId] with their named members (the author index, and one more when any is shared). */
    fun ofAuthor(
        meetingId: UUID,
        userId: UUID,
    ): List<AnnotationRow> =
        tenantDsl
            .current()
            .selectFrom(BOOK_ANNOTATION)
            .where(BOOK_ANNOTATION.MEETING_ID.eq(meetingId), BOOK_ANNOTATION.USER_ID.eq(userId), BOOK_ANNOTATION.DELETED_AT.isNull)
            .orderBy(BOOK_ANNOTATION.ID)
            .fetch(::row)
            .let(shares::withMembers)

    /** Inserts [rows] as their first fold left them, in one batch. */
    fun insert(rows: List<AnnotationRow>) {
        if (rows.isEmpty()) return
        val dsl = tenantDsl.current()
        val tenant = tenantDsl.tenant().value
        dsl
            .batchInsert(
                rows.map { row ->
                    dsl.newRecord(BOOK_ANNOTATION).apply {
                        tenantId = tenant
                        id = row.id
                        meetingId = row.meetingId
                        userId = row.userId
                        type = row.type.name
                        anchorKind = row.anchor.kind.name
                        madeOnBookId = row.anchor.madeOnBookId
                        madeOnPage = row.anchor.madeOnPage
                        itemId = row.anchor.itemId
                        paperId = row.anchor.paperId
                        fileVersionId = row.anchor.fileVersionId
                        paperPage = row.anchor.paperPage
                        createdAt = row.createdAt.atOffset(ZoneOffset.UTC)
                        createdClock = row.createdClock
                        version = row.version
                        state(row)
                    }
                },
            ).execute()
    }

    /** Writes [rows]' new folded state over version `version - 1` of each, in one batch; false when one was stale. */
    fun update(rows: List<AnnotationRow>): Boolean {
        if (rows.isEmpty()) return true
        val dsl = tenantDsl.current()
        val queries =
            rows.map { row ->
                dsl
                    .update(BOOK_ANNOTATION)
                    .set(BOOK_ANNOTATION.COLOUR, row.colour.name)
                    .set(BOOK_ANNOTATION.BODY, row.body?.let(JSONB::valueOf))
                    .set(BOOK_ANNOTATION.SHARED, row.shared)
                    .set(BOOK_ANNOTATION.SHARE_SECRETARY, row.shareSecretary)
                    .set(BOOK_ANNOTATION.DELETED_AT, row.deletedAt?.atOffset(ZoneOffset.UTC))
                    .set(BOOK_ANNOTATION.CLOCK, row.head.clock)
                    .set(BOOK_ANNOTATION.DEVICE, row.head.device)
                    .set(BOOK_ANNOTATION.OP_ID, row.head.id)
                    .set(BOOK_ANNOTATION.UPDATED_AT, row.updatedAt.atOffset(ZoneOffset.UTC))
                    .set(BOOK_ANNOTATION.VERSION, row.version)
                    .where(BOOK_ANNOTATION.ID.eq(row.id), BOOK_ANNOTATION.VERSION.eq(row.version - 1), BOOK_ANNOTATION.DELETED_AT.isNull)
            }
        return dsl.batch(queries).execute().all { it == 1 }
    }

    /** Rewrites the named members of the annotations in [changes] (id to the members before and after), at [now]. */
    fun rewriteMembers(
        changes: Map<UUID, Pair<List<UUID>, List<UUID>>>,
        now: Instant,
    ) = shares.rewrite(changes, now)

    /** Book [bookId]'s parts in order (the anchor of a page, and where a paper's pages are). */
    fun entries(bookId: UUID): List<EntryRow> =
        tenantDsl
            .current()
            .select(
                BOOK_ENTRY.KIND,
                BOOK_ENTRY.ITEM_ID,
                BOOK_ENTRY.PAPER_ID,
                BOOK_ENTRY.FILE_VERSION_ID,
                BOOK_ENTRY.FIRST_PAGE,
                BOOK_ENTRY.PAGES,
            ).from(BOOK_ENTRY)
            .where(BOOK_ENTRY.BOOK_ID.eq(bookId))
            .orderBy(BOOK_ENTRY.POSITION)
            .fetch { EntryRow(BookEntryKind.valueOf(it.value1()!!), it.value2(), it.value3(), it.value4(), it.value5()!!, it.value6()!!) }

    private fun BookAnnotationRecord.state(row: AnnotationRow) {
        colour = row.colour.name
        body = row.body?.let(JSONB::valueOf)
        shared = row.shared
        shareSecretary = row.shareSecretary
        deletedAt = row.deletedAt?.atOffset(ZoneOffset.UTC)
        clock = row.head.clock
        device = row.head.device
        opId = row.head.id
        updatedAt = row.updatedAt.atOffset(ZoneOffset.UTC)
    }

    companion object {
        /** The row of [record], without its named members ([AnnotationShareStore.withMembers] reads them). */
        fun row(record: BookAnnotationRecord): AnnotationRow =
            AnnotationRow(
                id = record.id,
                meetingId = record.meetingId,
                userId = record.userId,
                type = AnnotationType.valueOf(record.type),
                anchor =
                    Anchor(
                        kind = AnchorKind.valueOf(record.anchorKind),
                        madeOnBookId = record.madeOnBookId,
                        madeOnPage = record.madeOnPage,
                        itemId = record.itemId,
                        paperId = record.paperId,
                        fileVersionId = record.fileVersionId,
                        paperPage = record.paperPage,
                    ),
                colour = AnnotationColour.valueOf(record.colour),
                body = record.body?.data(),
                shared = record.shared ?: false,
                shareSecretary = record.shareSecretary ?: false,
                deletedAt = record.deletedAt?.toInstant(),
                head = OpKey(record.clock, record.device, record.opId),
                createdClock = record.createdClock,
                createdAt = record.createdAt.toInstant(),
                updatedAt = record.updatedAt.toInstant(),
                version = record.version ?: 0,
            )
    }
}
