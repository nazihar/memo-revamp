package com.memo.memo.internal

import com.memo.common.id.IdGenerator
import com.memo.common.marks.AnnotationColour
import com.memo.common.marks.AnnotationType
import com.memo.common.marks.MarkContent
import com.memo.common.marks.MarkJson
import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.records.MemoMarkRecord
import com.memo.jooq.tables.references.MEMO_MARK
import com.memo.jooq.tables.references.MEMO_SENT_COMMENT
import org.jooq.JSONB
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.OffsetDateTime
import java.util.UUID

/**
 * The place of a mark's latest change among its changes: by clock, then device, then the operation's id, the ids as their
 * canonical text (the board book's order, ADR-0081).
 */
data class MarkHead(
    val clock: Long,
    val device: UUID,
    val op: UUID,
) : Comparable<MarkHead> {
    override fun compareTo(other: MarkHead): Int =
        compareValuesBy(this, other, { it.clock }, { it.device.toString() }, { it.op.toString() })
}

/** Where a mark is made: a page of a version of the memo's document. */
data class MarkPlace(
    val versionId: UUID,
    val version: Int,
    val page: Int,
)

/** One person's mark on a memo as stored; without content once deleted. */
data class MemoMark(
    val id: UUID,
    val memoId: UUID,
    val userId: UUID,
    val place: MarkPlace,
    val type: AnnotationType,
    val colour: AnnotationColour,
    val content: MarkContent?,
    val createdOp: UUID,
    val head: MarkHead,
    val updatedAt: Instant,
) {
    val deleted: Boolean get() = content == null
}

/** How much one person keeps on one memo. */
data class MarkUse(
    val rows: Int,
    val live: Int,
    val bytes: Long,
)

/** A comment to write on the record: a copy of the mark. */
data class NewSentComment(
    val memoId: UUID,
    val authorId: UUID,
    /** The note it was sent with, or null for a decision's. */
    val noteId: UUID?,
    val actionSeq: Long?,
    val mark: MemoMark,
)

/** A comment as sent. */
data class SentComment(
    val id: UUID,
    val authorId: UUID,
    val noteId: UUID?,
    val actionSeq: Long?,
    val place: MarkPlace,
    val type: AnnotationType,
    val colour: AnnotationColour,
    val geometry: MarkContent,
    val quote: String?,
    val words: String,
) {
    /** Whether it was sent with the note [note] or the action [action]. */
    fun sentWith(
        note: UUID,
        action: Long?,
    ): Boolean = noteId == note || (action != null && actionSeq == action)
}

/**
 * `memo_mark` (V28): every method names the person whose marks they are, so no query can return another's. Inside a tenant
 * transaction.
 */
@Repository
class MemoMarkStore(
    private val tenantDsl: TenantDsl,
) {
    /** One batch of [user] at a time, until the transaction ends. */
    fun lock(user: UUID) {
        tenantDsl.current().fetch("select pg_advisory_xact_lock(hashtextextended(?, 0))", "memo.marks:${tenantDsl.tenant()}:$user")
    }

    /** The marks [ids] of [user], on any memo, the deleted ones too. */
    fun byIds(
        user: UUID,
        ids: Collection<UUID>,
    ): List<MemoMark> =
        tenantDsl
            .current()
            .selectFrom(MEMO_MARK)
            .where(MEMO_MARK.USER_ID.eq(user), MEMO_MARK.ID.`in`(ids))
            .fetch(::mark)

    /** The live marks of [user] on [memo], in the order of the document. */
    fun live(
        memo: UUID,
        user: UUID,
    ): List<MemoMark> =
        tenantDsl
            .current()
            .selectFrom(MEMO_MARK)
            .where(MEMO_MARK.MEMO_ID.eq(memo), MEMO_MARK.USER_ID.eq(user), MEMO_MARK.DELETED_AT.isNull)
            .orderBy(MEMO_MARK.VERSION_NUMBER, MEMO_MARK.PAGE, MEMO_MARK.ID)
            .fetch(::mark)

    fun use(
        memo: UUID,
        user: UUID,
    ): MarkUse =
        tenantDsl
            .current()
            .select(
                DSL.count(),
                DSL.count(MEMO_MARK.BODY),
                DSL.coalesce(DSL.sum(DSL.field("octet_length({0}::text)", Int::class.java, MEMO_MARK.BODY)), DSL.zero()),
            ).from(MEMO_MARK)
            .where(MEMO_MARK.MEMO_ID.eq(memo), MEMO_MARK.USER_ID.eq(user))
            .fetchSingle { MarkUse(it.value1(), it.value2(), it.value3().toLong()) }

    fun insert(
        mark: MemoMark,
        at: OffsetDateTime,
    ) {
        tenantDsl
            .current()
            .insertInto(MEMO_MARK)
            .set(MEMO_MARK.TENANT_ID, tenantDsl.tenant().value)
            .set(MEMO_MARK.USER_ID, mark.userId)
            .set(MEMO_MARK.ID, mark.id)
            .set(MEMO_MARK.MEMO_ID, mark.memoId)
            .set(MEMO_MARK.FILE_VERSION_ID, mark.place.versionId)
            .set(MEMO_MARK.VERSION_NUMBER, mark.place.version)
            .set(MEMO_MARK.PAGE, mark.place.page)
            .set(MEMO_MARK.TYPE, mark.type.name)
            .set(MEMO_MARK.COLOUR, mark.colour.name)
            .set(MEMO_MARK.BODY, mark.content?.let { JSONB.valueOf(MarkJson.body(it)) })
            .set(MEMO_MARK.CREATED_OP, mark.createdOp)
            .set(MEMO_MARK.HEAD_CLOCK, mark.head.clock)
            .set(MEMO_MARK.HEAD_DEVICE, mark.head.device)
            .set(MEMO_MARK.HEAD_OP, mark.head.op)
            .set(MEMO_MARK.CREATED_AT, at)
            .set(MEMO_MARK.UPDATED_AT, at)
            .set(MEMO_MARK.DELETED_AT, at.takeIf { mark.deleted })
            .execute()
    }

    /** Stores a changed [mark]: its colour, content and head; a deleted one loses its content. */
    fun update(
        mark: MemoMark,
        at: OffsetDateTime,
    ) {
        tenantDsl
            .current()
            .update(MEMO_MARK)
            .set(MEMO_MARK.COLOUR, mark.colour.name)
            .set(MEMO_MARK.BODY, mark.content?.let { JSONB.valueOf(MarkJson.body(it)) })
            .set(MEMO_MARK.HEAD_CLOCK, mark.head.clock)
            .set(MEMO_MARK.HEAD_DEVICE, mark.head.device)
            .set(MEMO_MARK.HEAD_OP, mark.head.op)
            .set(MEMO_MARK.UPDATED_AT, at)
            .set(MEMO_MARK.DELETED_AT, at.takeIf { mark.deleted })
            .where(MEMO_MARK.USER_ID.eq(mark.userId), MEMO_MARK.ID.eq(mark.id))
            .execute()
    }

    private fun mark(row: MemoMarkRecord): MemoMark {
        val colour = AnnotationColour.valueOf(row.colour)
        return MemoMark(
            row.id,
            row.memoId,
            row.userId,
            MarkPlace(row.fileVersionId, row.versionNumber, row.page),
            AnnotationType.valueOf(row.type),
            colour,
            row.body?.let { MarkJson.read(MarkJson.JSON.readTree(it.data()), colour) },
            row.createdOp,
            MarkHead(row.headClock, row.headDevice, row.headOp),
            row.updatedAt.toInstant(),
        )
    }
}

/** `memo_sent_comment` (V28), append-only: the comments sent with a memo's decisions and notes. Inside a tenant transaction. */
@Repository
class MemoSentCommentStore(
    private val tenantDsl: TenantDsl,
    private val ids: IdGenerator,
) {
    fun insert(
        comments: List<NewSentComment>,
        at: OffsetDateTime,
    ) {
        val rows =
            comments.mapIndexed { i, c ->
                val content = checkNotNull(c.mark.content) { "a deleted mark is never sent" }
                tenantDsl.current().newRecord(MEMO_SENT_COMMENT).apply {
                    id = ids.next()
                    tenantId = tenantDsl.tenant().value
                    memoId = c.memoId
                    authorId = c.authorId
                    noteId = c.noteId
                    actionSeq = c.actionSeq
                    position = i + 1
                    markId = c.mark.id
                    markOp = c.mark.head.op
                    fileVersionId = c.mark.place.versionId
                    versionNumber = c.mark.place.version
                    page = c.mark.place.page
                    type = c.mark.type.name
                    colour = c.mark.colour.name
                    geometry = JSONB.valueOf(MarkJson.body(content.copy(text = null, quote = null)))
                    quote = content.quote?.ifBlank { null }
                    words = checkNotNull(content.text).trim()
                    createdAt = at
                }
            }
        tenantDsl.current().batchInsert(rows).execute()
    }

    /** Every comment sent on [memo], in the order they were sent. */
    fun of(memo: UUID): List<SentComment> =
        tenantDsl
            .current()
            .selectFrom(MEMO_SENT_COMMENT)
            .where(MEMO_SENT_COMMENT.MEMO_ID.eq(memo))
            .orderBy(MEMO_SENT_COMMENT.CREATED_AT, MEMO_SENT_COMMENT.ACTION_SEQ, MEMO_SENT_COMMENT.NOTE_ID, MEMO_SENT_COMMENT.POSITION)
            .fetch {
                SentComment(
                    it.id,
                    it.authorId,
                    it.noteId,
                    it.actionSeq,
                    MarkPlace(it.fileVersionId, it.versionNumber, it.page),
                    AnnotationType.valueOf(it.type),
                    AnnotationColour.valueOf(it.colour),
                    MarkJson.read(MarkJson.JSON.readTree(it.geometry.data())),
                    it.quote,
                    it.words,
                )
            }

    /** The changes [user] has sent from [memo]: a mark whose latest change is among them was sent as it stands. */
    fun sentOps(
        memo: UUID,
        user: UUID,
    ): Set<UUID> =
        tenantDsl
            .current()
            .select(MEMO_SENT_COMMENT.MARK_OP)
            .from(MEMO_SENT_COMMENT)
            .where(MEMO_SENT_COMMENT.MEMO_ID.eq(memo), MEMO_SENT_COMMENT.AUTHOR_ID.eq(user))
            .fetchSet { it.value1() }
}
