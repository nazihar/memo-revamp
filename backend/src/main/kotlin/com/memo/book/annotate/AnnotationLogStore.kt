package com.memo.book.annotate

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK_ANNOTATION
import com.memo.jooq.tables.references.BOOK_ANNOTATION_LOG
import com.memo.jooq.tables.references.BOOK_ANNOTATION_OP
import com.memo.jooq.tables.references.BOOK_MEETING
import org.jooq.Condition
import org.jooq.JSONB
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** An author's log on a meeting: their feed position, their live annotations' count and their stored payloads' bytes. */
data class LogRow(
    val opSeq: Long,
    val annotations: Int,
    val payloadBytes: Long = 0,
)

/** An operation to insert (design §1.4). [payload] is null for a DELETE and for any operation on a deleted annotation. */
data class NewOp(
    val id: UUID,
    val annotationId: UUID,
    val seq: Long,
    val kind: AnnotationOpKind,
    val clock: Long,
    val device: UUID,
    val payload: String?,
    val hash: String,
)

/** An operation of an author's feed, with its annotation's anchor (the feed leaves out hidden annotations', invariant 2). */
data class FeedRow(
    val seq: Long,
    val opId: UUID,
    val annotationId: UUID,
    val kind: AnnotationOpKind,
    val clock: Long,
    val device: UUID,
    val payload: String?,
    val anchor: Anchor,
)

/**
 * The authors' logs and operations (design §1.4), inside a tenant transaction: the log row locked `FOR UPDATE` for each
 * batch (one author's batches one after another, so the feed is gapless), operations inserted once, their payloads
 * cleared once their annotation is deleted (lead's Q2; `annotation_op_guard`), and the feed by keyset.
 */
@Repository
class AnnotationLogStore(
    private val tenantDsl: TenantDsl,
) {
    /**
     * [userId]'s log on [meetingId], locked until the transaction ends; made on first use. Null when the meeting has no
     * board book planned (nothing to annotate).
     */
    fun lock(
        meetingId: UUID,
        userId: UUID,
    ): LogRow? {
        locked(meetingId, userId)?.let { return it }
        val dsl = tenantDsl.current()
        dsl
            .insertInto(BOOK_ANNOTATION_LOG, BOOK_ANNOTATION_LOG.TENANT_ID, BOOK_ANNOTATION_LOG.MEETING_ID, BOOK_ANNOTATION_LOG.USER_ID)
            .select(
                dsl
                    .select(BOOK_MEETING.TENANT_ID, BOOK_MEETING.MEETING_ID, DSL.value(userId))
                    .from(BOOK_MEETING)
                    .where(BOOK_MEETING.MEETING_ID.eq(meetingId)),
            ).onConflictDoNothing()
            .execute()
        return locked(meetingId, userId)
    }

    private fun locked(
        meetingId: UUID,
        userId: UUID,
    ): LogRow? =
        tenantDsl
            .current()
            .select(BOOK_ANNOTATION_LOG.OP_SEQ, BOOK_ANNOTATION_LOG.ANNOTATIONS, BOOK_ANNOTATION_LOG.PAYLOAD_BYTES)
            .from(BOOK_ANNOTATION_LOG)
            .where(BOOK_ANNOTATION_LOG.MEETING_ID.eq(meetingId), BOOK_ANNOTATION_LOG.USER_ID.eq(userId))
            .forUpdate()
            .fetchOne { LogRow(it.value1()!!, it.value2()!!, it.value3()!!) }

    /** Writes [userId]'s log on [meetingId] after a batch. */
    fun save(
        meetingId: UUID,
        userId: UUID,
        log: LogRow,
    ) {
        tenantDsl
            .current()
            .update(BOOK_ANNOTATION_LOG)
            .set(BOOK_ANNOTATION_LOG.OP_SEQ, log.opSeq)
            .set(BOOK_ANNOTATION_LOG.ANNOTATIONS, log.annotations)
            .set(BOOK_ANNOTATION_LOG.PAYLOAD_BYTES, log.payloadBytes)
            .where(BOOK_ANNOTATION_LOG.MEETING_ID.eq(meetingId), BOOK_ANNOTATION_LOG.USER_ID.eq(userId))
            .execute()
    }

    /** The hashes of the operations of [opIds] already received, by id, whoever sent them. */
    fun hashes(opIds: Collection<UUID>): Map<UUID, String> =
        tenantDsl
            .current()
            .select(BOOK_ANNOTATION_OP.ID, BOOK_ANNOTATION_OP.BODY_SHA256)
            .from(BOOK_ANNOTATION_OP)
            .where(BOOK_ANNOTATION_OP.ID.`in`(opIds))
            .fetch()
            .associate { it.value1()!! to it.value2()!! }

    /** How many operations each of [annotationIds] has, in one statement. */
    fun counts(annotationIds: Collection<UUID>): Map<UUID, Int> =
        if (annotationIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(BOOK_ANNOTATION_OP.ANNOTATION_ID, DSL.count())
                .from(BOOK_ANNOTATION_OP)
                .where(BOOK_ANNOTATION_OP.ANNOTATION_ID.`in`(annotationIds))
                .groupBy(BOOK_ANNOTATION_OP.ANNOTATION_ID)
                .fetch()
                .associate { it.value1()!! to it.value2() }
        }

    /** Annotation [annotationId]'s operations as the fold reads them (to fold it again when one arrives out of order). */
    fun history(annotationId: UUID): List<FoldOp> =
        tenantDsl
            .current()
            .select(
                BOOK_ANNOTATION_OP.ID,
                BOOK_ANNOTATION_OP.KIND,
                BOOK_ANNOTATION_OP.CLOCK,
                BOOK_ANNOTATION_OP.DEVICE,
                BOOK_ANNOTATION_OP.PAYLOAD,
            ).from(BOOK_ANNOTATION_OP)
            .where(BOOK_ANNOTATION_OP.ANNOTATION_ID.eq(annotationId))
            .fetch {
                FoldOp(
                    id = it.value1()!!,
                    kind = AnnotationOpKind.valueOf(it.value2()!!),
                    clock = it.value3()!!,
                    device = it.value4()!!,
                    fields = it.value5()?.data()?.let(AnnotationJson::fields) ?: AnnotationFields(),
                )
            }

    /** Inserts [ops] of [userId] on [meetingId], received at [now], in one batch. */
    fun insert(
        meetingId: UUID,
        userId: UUID,
        ops: List<NewOp>,
        now: Instant,
    ) {
        if (ops.isEmpty()) return
        val dsl = tenantDsl.current()
        val tenant = tenantDsl.tenant().value
        dsl
            .batchInsert(
                ops.map { op ->
                    dsl.newRecord(BOOK_ANNOTATION_OP).apply {
                        tenantId = tenant
                        id = op.id
                        annotationId = op.annotationId
                        this.meetingId = meetingId
                        this.userId = userId
                        seq = op.seq
                        kind = op.kind.name
                        clock = op.clock
                        device = op.device
                        payload = op.payload?.let(JSONB::valueOf)
                        bodySha256 = op.hash
                        receivedAt = now.atOffset(ZoneOffset.UTC)
                    }
                },
            ).execute()
    }

    /** The bytes of the payloads of the operations [opIds] as stored (as PostgreSQL prints the jsonb): the quota's measure. */
    fun payloadBytes(opIds: Collection<UUID>): Long = bytes(BOOK_ANNOTATION_OP.ID.`in`(opIds), opIds.isEmpty())

    /**
     * Clears the payloads of the operations of [annotationIds], deleted now (lead's Q2): ids, clocks and order stay. The bytes
     * cleared, given back to the author's quota.
     */
    fun clear(annotationIds: Collection<UUID>): Long {
        if (annotationIds.isEmpty()) return 0
        val cleared = bytes(BOOK_ANNOTATION_OP.ANNOTATION_ID.`in`(annotationIds), false)
        tenantDsl
            .current()
            .update(BOOK_ANNOTATION_OP)
            .setNull(BOOK_ANNOTATION_OP.PAYLOAD)
            .where(BOOK_ANNOTATION_OP.ANNOTATION_ID.`in`(annotationIds), BOOK_ANNOTATION_OP.PAYLOAD.isNotNull)
            .execute()
        return cleared
    }

    private fun bytes(
        condition: Condition,
        none: Boolean,
    ): Long =
        if (none) {
            0L
        } else {
            tenantDsl
                .current()
                .select(DSL.sum(DSL.field("octet_length({0}::text)", Long::class.java, BOOK_ANNOTATION_OP.PAYLOAD)))
                .from(BOOK_ANNOTATION_OP)
                .where(condition, BOOK_ANNOTATION_OP.PAYLOAD.isNotNull)
                .fetchOne { it.value1()?.toLong() } ?: 0L
        }

    /** [userId]'s operations on [meetingId] after position [after], at most [limit], in order (the keyset of the feed). */
    fun feed(
        meetingId: UUID,
        userId: UUID,
        after: Long,
        limit: Int,
    ): List<FeedRow> =
        tenantDsl
            .current()
            .select(
                BOOK_ANNOTATION_OP.SEQ,
                BOOK_ANNOTATION_OP.ID,
                BOOK_ANNOTATION_OP.ANNOTATION_ID,
                BOOK_ANNOTATION_OP.KIND,
                BOOK_ANNOTATION_OP.CLOCK,
                BOOK_ANNOTATION_OP.DEVICE,
                BOOK_ANNOTATION_OP.PAYLOAD,
                BOOK_ANNOTATION.ANCHOR_KIND,
                BOOK_ANNOTATION.MADE_ON_BOOK_ID,
                BOOK_ANNOTATION.MADE_ON_PAGE,
                BOOK_ANNOTATION.ITEM_ID,
                BOOK_ANNOTATION.PAPER_ID,
                BOOK_ANNOTATION.FILE_VERSION_ID,
                BOOK_ANNOTATION.PAPER_PAGE,
            ).from(BOOK_ANNOTATION_OP)
            .join(BOOK_ANNOTATION)
            .on(BOOK_ANNOTATION.TENANT_ID.eq(BOOK_ANNOTATION_OP.TENANT_ID), BOOK_ANNOTATION.ID.eq(BOOK_ANNOTATION_OP.ANNOTATION_ID))
            .where(BOOK_ANNOTATION_OP.MEETING_ID.eq(meetingId), BOOK_ANNOTATION_OP.USER_ID.eq(userId), BOOK_ANNOTATION_OP.SEQ.gt(after))
            .orderBy(BOOK_ANNOTATION_OP.SEQ)
            .limit(limit)
            .fetch {
                FeedRow(
                    seq = it.value1()!!,
                    opId = it.value2()!!,
                    annotationId = it.value3()!!,
                    kind = AnnotationOpKind.valueOf(it.value4()!!),
                    clock = it.value5()!!,
                    device = it.value6()!!,
                    payload = it.value7()?.data(),
                    anchor =
                        Anchor(
                            kind = AnchorKind.valueOf(it.value8()!!),
                            madeOnBookId = it.value9()!!,
                            madeOnPage = it.value10()!!,
                            itemId = it.value11(),
                            paperId = it.value12(),
                            fileVersionId = it.value13(),
                            paperPage = it.value14(),
                        ),
                )
            }
}
