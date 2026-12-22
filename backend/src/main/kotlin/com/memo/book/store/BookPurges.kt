package com.memo.book.store

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_ANNOTATED_COPY
import com.memo.jooq.tables.references.BOOK_COPY
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Where a row that owns stored files stands for the purge sweep: still at work, and the versions it points to. */
data class FileOwner(
    val busy: Boolean,
    val versions: Set<UUID>,
)

/**
 * What the book purge sweep reads (E10 C9 L8, N3, C13), inside a tenant transaction: the copies with notes whose file is
 * due to go, and the rows that own stored book files. Reads only; the sweep's deletions go through the files module.
 */
@Repository
class BookPurges(
    private val tenantDsl: TenantDsl,
) {
    /**
     * Copies with notes whose stored file is not purged yet and should be: READY past their hour, or DELETED or FAILED (a
     * crash between the move and the purge, L8). At most [limit], oldest first.
     */
    fun annotatedDue(
        now: Instant,
        limit: Int,
    ): List<UUID> =
        tenantDsl
            .current()
            .select(BOOK_ANNOTATED_COPY.ID)
            .from(BOOK_ANNOTATED_COPY)
            .where(
                BOOK_ANNOTATED_COPY.FILE_VERSION_ID.isNotNull,
                BOOK_ANNOTATED_COPY.PURGED_AT.isNull,
                DSL.or(
                    BOOK_ANNOTATED_COPY.STATE.`in`("DELETED", "FAILED"),
                    BOOK_ANNOTATED_COPY.STATE.eq("READY").and(BOOK_ANNOTATED_COPY.EXPIRES_AT.le(now.atOffset(ZoneOffset.UTC))),
                ),
            ).orderBy(BOOK_ANNOTATED_COPY.CREATED_AT, BOOK_ANNOTATED_COPY.ID)
            .limit(limit)
            .fetch(BOOK_ANNOTATED_COPY.ID)
            .filterNotNull()

    /** The books among [ids]: busy while compiling; the PDF and text they point to. */
    fun books(ids: Collection<UUID>): Map<UUID, FileOwner> =
        tenantDsl
            .current()
            .select(BOOK.ID, BOOK.STATE, BOOK.FILE_VERSION_ID, BOOK.TEXT_FILE_VERSION_ID)
            .from(BOOK)
            .where(BOOK.ID.`in`(ids))
            .fetch()
            .associate { row ->
                row[BOOK.ID]!! to
                    FileOwner(
                        row[BOOK.STATE] == BookState.COMPILING.name,
                        setOfNotNull(row[BOOK.FILE_VERSION_ID], row[BOOK.TEXT_FILE_VERSION_ID]),
                    )
            }

    /** The copies among [ids]: busy while pending or being made; the file they point to. */
    fun copies(ids: Collection<UUID>): Map<UUID, FileOwner> =
        tenantDsl
            .current()
            .select(BOOK_COPY.ID, BOOK_COPY.STATE, BOOK_COPY.FILE_VERSION_ID)
            .from(BOOK_COPY)
            .where(BOOK_COPY.ID.`in`(ids))
            .fetch()
            .associate { (id, state, file) -> id!! to FileOwner(state in COPY_BUSY, setOfNotNull(file)) }

    /** The copies with notes among [ids]: busy while being prepared; the file they point to. */
    fun annotated(ids: Collection<UUID>): Map<UUID, FileOwner> =
        tenantDsl
            .current()
            .select(BOOK_ANNOTATED_COPY.ID, BOOK_ANNOTATED_COPY.STATE, BOOK_ANNOTATED_COPY.FILE_VERSION_ID)
            .from(BOOK_ANNOTATED_COPY)
            .where(BOOK_ANNOTATED_COPY.ID.`in`(ids))
            .fetch()
            .associate { (id, state, file) -> id!! to FileOwner(state == "PREPARING", setOfNotNull(file)) }

    private companion object {
        val COPY_BUSY = setOf(CopyState.PENDING.name, CopyState.MAKING.name)
    }
}
