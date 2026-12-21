package com.memo.book.annotate

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantDsl
import com.memo.files.FileInfo
import com.memo.files.FilePurpose
import com.memo.files.FileType
import com.memo.files.StorageClass
import com.memo.jooq.tables.records.BookAnnotatedCopyRecord
import com.memo.jooq.tables.references.BOOK_ANNOTATED_COPY
import org.jooq.UpdateSetMoreStep
import org.springframework.stereotype.Component
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Where a copy with notes is (E04 T4): being made, ready to download, could not be made, or deleted. */
enum class AnnotatedCopyState { PREPARING, READY, FAILED, DELETED }

/** Why a prepared copy with notes was deleted: downloaded, or an hour went by. */
enum class AnnotatedCopyDeleted { DOWNLOADED, EXPIRED }

/** One preparation of a member's copy with their notes (`book_annotated_copy`): ids, counts and times only. */
data class AnnotatedCopyRow(
    val id: UUID,
    val meetingId: UUID,
    val copyId: UUID,
    val userId: UUID,
    val state: AnnotatedCopyState,
    val error: String?,
    val deletedBecause: AnnotatedCopyDeleted?,
    val fileVersionId: UUID?,
    val annotations: Int?,
    val bytes: Long?,
    val createdAt: Instant,
    val readyAt: Instant?,
    val expiresAt: Instant?,
    val purgedAt: Instant?,
    val version: Long,
)

/**
 * A member's copy with their notes (E04 T4, lead's Q1): a PDF of up to [MAX_BYTES] made by the `book-annotated-copy` job from
 * their stored copy, kept until they download it or for an hour, then purged (the object deleted, its row and hash kept,
 * ADR-0055). Only the system stores one; nobody reads it through the files endpoints (the book module serves it to its owner
 * after its own rule). Opening it is audited (`book.annotations.exported`).
 */
@Component
class AnnotatedCopyPurpose : FilePurpose {
    override val key = KEY
    override val allowedTypes = setOf(FileType.PDF)
    override val maxBytes = MAX_BYTES
    override val maxPdfPages = MAX_PAGES
    override val storage = StorageClass.ORDINARY
    override val auditReads = true
    override val generated = true
    override val purgeable = true

    override fun mayUpload(ownerId: String?): Boolean = ActorContext.current().actor is Actor.System

    override fun mayRead(file: FileInfo): Boolean = false

    companion object {
        const val KEY = "book.annotated"

        /** A copy's 2 GiB and its notes: at most 5,000 marks of at most 64 KiB each, written twice (the mark and its look). */
        const val MAX_BYTES = 5L shl 29
        const val MAX_PAGES = 5_000
    }
}

/**
 * The preparations of copies with notes (`book_annotated_copy`), inside a tenant transaction: the latest of an owner's copy,
 * one by id, and their moves, each guarded on the state it leaves (0 rows: someone else moved it first). Never deleted.
 */
@Repository
class AnnotatedCopyStore(
    private val tenantDsl: TenantDsl,
) {
    /** [userId]'s latest preparation of their copy [copyId], or null. */
    fun latest(
        copyId: UUID,
        userId: UUID,
    ): AnnotatedCopyRow? =
        tenantDsl
            .current()
            .selectFrom(BOOK_ANNOTATED_COPY)
            .where(BOOK_ANNOTATED_COPY.COPY_ID.eq(copyId), BOOK_ANNOTATED_COPY.USER_ID.eq(userId))
            .orderBy(BOOK_ANNOTATED_COPY.CREATED_AT.desc(), BOOK_ANNOTATED_COPY.ID.desc())
            .limit(1)
            .fetchOne(::row)

    fun one(id: UUID): AnnotatedCopyRow? =
        tenantDsl
            .current()
            .selectFrom(BOOK_ANNOTATED_COPY)
            .where(BOOK_ANNOTATED_COPY.ID.eq(id))
            .fetchOne(::row)

    /** A new PREPARING row; a second live one for the same copy and owner is refused by the unique index. */
    fun insert(
        id: UUID,
        meetingId: UUID,
        copyId: UUID,
        userId: UUID,
        at: Instant,
    ) {
        val dsl = tenantDsl.current()
        dsl
            .insertInto(BOOK_ANNOTATED_COPY)
            .set(BOOK_ANNOTATED_COPY.TENANT_ID, tenantDsl.tenant().value)
            .set(BOOK_ANNOTATED_COPY.ID, id)
            .set(BOOK_ANNOTATED_COPY.MEETING_ID, meetingId)
            .set(BOOK_ANNOTATED_COPY.COPY_ID, copyId)
            .set(BOOK_ANNOTATED_COPY.USER_ID, userId)
            .set(BOOK_ANNOTATED_COPY.CREATED_AT, at.atOffset(ZoneOffset.UTC))
            .execute()
    }

    /** PREPARING → READY with its stored file, until [expiresAt]. */
    fun ready(
        id: UUID,
        fileVersionId: UUID,
        annotations: Int,
        bytes: Long,
        at: Instant,
        expiresAt: Instant,
    ): Boolean =
        move(id, AnnotatedCopyState.PREPARING) {
            set(BOOK_ANNOTATED_COPY.STATE, AnnotatedCopyState.READY.name)
                .set(BOOK_ANNOTATED_COPY.FILE_VERSION_ID, fileVersionId)
                .set(BOOK_ANNOTATED_COPY.ANNOTATIONS, annotations)
                .set(BOOK_ANNOTATED_COPY.BYTES, bytes)
                .set(BOOK_ANNOTATED_COPY.READY_AT, at.atOffset(ZoneOffset.UTC))
                .set(BOOK_ANNOTATED_COPY.EXPIRES_AT, expiresAt.atOffset(ZoneOffset.UTC))
        }

    /** PREPARING → FAILED with [error]. */
    fun fail(
        id: UUID,
        error: String,
    ): Boolean =
        move(id, AnnotatedCopyState.PREPARING) {
            set(BOOK_ANNOTATED_COPY.STATE, AnnotatedCopyState.FAILED.name).set(BOOK_ANNOTATED_COPY.ERROR, error)
        }

    /** READY → DELETED [because], at [at]. */
    fun delete(
        id: UUID,
        because: AnnotatedCopyDeleted,
        at: Instant,
    ): Boolean =
        move(id, AnnotatedCopyState.READY) {
            set(BOOK_ANNOTATED_COPY.STATE, AnnotatedCopyState.DELETED.name)
                .set(BOOK_ANNOTATED_COPY.DELETED_BECAUSE, because.name)
                .set(BOOK_ANNOTATED_COPY.DELETED_AT, at.atOffset(ZoneOffset.UTC))
        }

    /** Records that the stored file's object is gone; once. */
    fun purged(
        id: UUID,
        at: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_ANNOTATED_COPY)
            .set(BOOK_ANNOTATED_COPY.PURGED_AT, at.atOffset(ZoneOffset.UTC))
            .set(BOOK_ANNOTATED_COPY.VERSION, BOOK_ANNOTATED_COPY.VERSION.plus(1))
            .where(BOOK_ANNOTATED_COPY.ID.eq(id), BOOK_ANNOTATED_COPY.PURGED_AT.isNull, BOOK_ANNOTATED_COPY.FILE_VERSION_ID.isNotNull)
            .execute() == 1

    private fun move(
        id: UUID,
        from: AnnotatedCopyState,
        set: UpdateSetMoreStep<BookAnnotatedCopyRecord>.() -> UpdateSetMoreStep<BookAnnotatedCopyRecord>,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_ANNOTATED_COPY)
            .set(BOOK_ANNOTATED_COPY.VERSION, BOOK_ANNOTATED_COPY.VERSION.plus(1))
            .set()
            .where(BOOK_ANNOTATED_COPY.ID.eq(id), BOOK_ANNOTATED_COPY.STATE.eq(from.name))
            .execute() == 1

    private fun row(record: BookAnnotatedCopyRecord): AnnotatedCopyRow =
        AnnotatedCopyRow(
            id = record.id,
            meetingId = record.meetingId,
            copyId = record.copyId,
            userId = record.userId,
            state = AnnotatedCopyState.valueOf(record.state!!),
            error = record.error,
            deletedBecause = record.deletedBecause?.let(AnnotatedCopyDeleted::valueOf),
            fileVersionId = record.fileVersionId,
            annotations = record.annotations,
            bytes = record.bytes,
            createdAt = record.createdAt.toInstant(),
            readyAt = record.readyAt?.toInstant(),
            expiresAt = record.expiresAt?.toInstant(),
            purgedAt = record.purgedAt?.toInstant(),
            version = record.version ?: 0,
        )
}
