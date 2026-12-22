package com.memo.book.store

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK
import com.memo.jooq.tables.references.BOOK_MEETING
import org.jooq.JSONB
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Where a book stands (design E01 §1.3). */
enum class BookState { PENDING, WAITING, COMPILING, READY, FAILED, SKIPPED }

/** Why a meeting's last plan was refused (design E01 §3.1); shown to the secretary (T4). */
enum class PlanError {
    /** More distinct views than one meeting's books may have. */
    TOO_MANY_VIEWS,

    /** A view's plan is larger than a book row holds. */
    PLAN_TOO_LARGE,
}

/**
 * A meeting's planning row: its plan sequence, the compile run's lease (T3), the last refusal, and the copy run's
 * sequence (E02).
 */
data class BookMeetingRow(
    val meetingId: UUID,
    val planSeq: Int,
    val leaseUntil: Instant?,
    val leaseHolder: String?,
    val plannedAt: Instant?,
    val planError: PlanError?,
    val copySeq: Int = 0,
)

/** A book as the planner reads it (the plan itself stays in the database until a compile reads it). */
data class BookRow(
    val id: UUID,
    val meetingId: UUID,
    val contentKey: String,
    val builtForRevision: Int,
    val state: BookState,
    val pagesTotal: Int,
    val classificationId: UUID,
    val error: String?,
    val version: Long,
)

/** A book to insert as PENDING: its plan in canonical form, its key, revision, level and estimated pages. */
data class NewBook(
    val id: UUID,
    val meetingId: UUID,
    val contentKey: String,
    val plan: String,
    val planVersion: Int,
    val builtForRevision: Int,
    val classificationId: UUID,
    val pagesTotal: Int,
    val plannedAt: Instant,
)

/**
 * The board books of meetings (ADR-0075, design E01 §1.4), inside a tenant transaction. State changes are guarded updates
 * by state and version (AGENTS.md §4) and the `book_guard` trigger; nothing is deleted.
 */
@Repository
class BookStore(
    private val tenantDsl: TenantDsl,
) {
    /** [meetingId]'s planning row, or null when it was never planned. */
    fun meeting(meetingId: UUID): BookMeetingRow? =
        tenantDsl
            .current()
            .selectFrom(BOOK_MEETING)
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId))
            .fetchOne {
                BookMeetingRow(
                    meetingId = it.meetingId,
                    planSeq = it.planSeq!!,
                    leaseUntil = it.leaseUntil?.toInstant(),
                    leaseHolder = it.leaseHolder,
                    plannedAt = it.plannedAt?.toInstant(),
                    planError = it.planError?.let(PlanError::valueOf),
                    copySeq = it.copySeq!!,
                )
            }

    /**
     * [meetingId]'s planning row, created when missing, locked until the transaction ends: one plan of a meeting at a time
     * (two would race on the same keys and states).
     */
    fun lockMeeting(meetingId: UUID): BookMeetingRow {
        val dsl = tenantDsl.current()
        dsl
            .insertInto(BOOK_MEETING)
            .set(BOOK_MEETING.TENANT_ID, tenantDsl.tenant().value)
            .set(BOOK_MEETING.MEETING_ID, meetingId)
            .onConflictDoNothing()
            .execute()
        dsl
            .selectFrom(BOOK_MEETING)
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId))
            .forUpdate()
            .execute()
        return checkNotNull(meeting(meetingId))
    }

    /** [meetingId]'s books, in planning order. */
    fun books(meetingId: UUID): List<BookRow> =
        tenantDsl
            .current()
            .select(
                BOOK.ID,
                BOOK.MEETING_ID,
                BOOK.CONTENT_KEY,
                BOOK.BUILT_FOR_REVISION,
                BOOK.STATE,
                BOOK.PAGES_TOTAL,
                BOOK.CLASSIFICATION_ID,
                BOOK.ERROR,
                BOOK.VERSION,
            ).from(BOOK)
            .where(BOOK.MEETING_ID.eq(meetingId))
            .orderBy(BOOK.ID)
            .fetch {
                BookRow(
                    id = it.value1()!!,
                    meetingId = it.value2()!!,
                    contentKey = it.value3()!!,
                    builtForRevision = it.value4()!!,
                    state = BookState.valueOf(it.value5()!!),
                    pagesTotal = it.value6()!!,
                    classificationId = it.value7()!!,
                    error = it.value8(),
                    version = it.value9()!!,
                )
            }

    /**
     * The meetings with a book still on its way (PENDING, WAITING or COMPILING) whose plan pins [fileVersionId]: the ones
     * to plan again once that version's PDF rendition is done (PR #409 review B-S1). The plan's JSON contains it.
     */
    fun meetingsPinning(fileVersionId: UUID): List<UUID> {
        val pinned = """{"sections":[{"lines":[{"papers":[{"version":"$fileVersionId"}]}]}]}"""
        return tenantDsl
            .current()
            .selectDistinct(BOOK.MEETING_ID)
            .from(BOOK)
            .where(
                BOOK.STATE.`in`(BookState.PENDING.name, BookState.WAITING.name, BookState.COMPILING.name),
                DSL.condition("{0} @> {1}", BOOK.PLAN, DSL.`val`(JSONB.valueOf(pinned))),
            ).fetch { it.value1()!! }
    }

    /** Inserts [book] as PENDING; false when the meeting already has a book of its key. */
    fun insert(book: NewBook): Boolean =
        tenantDsl
            .current()
            .insertInto(BOOK)
            .set(BOOK.ID, book.id)
            .set(BOOK.TENANT_ID, tenantDsl.tenant().value)
            .set(BOOK.MEETING_ID, book.meetingId)
            .set(BOOK.CONTENT_KEY, book.contentKey)
            .set(BOOK.PLAN, JSONB.valueOf(book.plan))
            .set(BOOK.PLAN_VERSION, book.planVersion)
            .set(BOOK.BUILT_FOR_REVISION, book.builtForRevision)
            .set(BOOK.STATE, BookState.PENDING.name)
            .set(BOOK.PAGES_TOTAL, book.pagesTotal)
            .set(BOOK.CLASSIFICATION_ID, book.classificationId)
            .set(BOOK.PLANNED_AT, book.plannedAt.atOffset(ZoneOffset.UTC))
            .onConflictDoNothing()
            .execute() == 1

    /**
     * A SKIPPED book wanted again: PENDING, first built for [revision] (its cover names it), planned at [now]; its build
     * starts over. False on a stale [version] or another state.
     */
    fun revive(
        id: UUID,
        version: Long,
        revision: Int,
        now: Instant,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK)
            .set(BOOK.STATE, BookState.PENDING.name)
            .set(BOOK.BUILT_FOR_REVISION, revision)
            .set(BOOK.PLANNED_AT, now.atOffset(ZoneOffset.UTC))
            .set(BOOK.PAGES_DONE, 0)
            .set(BOOK.ATTEMPTS, 0)
            .set(BOOK.VERSION, version + 1)
            .where(BOOK.ID.eq(id), BOOK.STATE.eq(BookState.SKIPPED.name), BOOK.VERSION.eq(version))
            .execute() == 1

    /** A book nobody wants now: PENDING, WAITING or FAILED becomes SKIPPED. False on a stale [version] or another state. */
    fun skip(
        id: UUID,
        version: Long,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK)
            .set(BOOK.STATE, BookState.SKIPPED.name)
            .setNull(BOOK.ERROR)
            .set(BOOK.VERSION, version + 1)
            .where(BOOK.ID.eq(id), BOOK.STATE.`in`(SKIPPABLE.map { it.name }), BOOK.VERSION.eq(version))
            .execute() == 1

    /**
     * Records a plan of [meetingId] at [now]: the sequence bumped when it changed a book ([changed]), and the refusal
     * ([error], null when planned). The sequence after it.
     */
    fun planned(
        meetingId: UUID,
        changed: Boolean,
        error: PlanError?,
        now: Instant,
    ): Int =
        checkNotNull(
            tenantDsl
                .current()
                .update(BOOK_MEETING)
                .set(BOOK_MEETING.PLAN_SEQ, if (changed) BOOK_MEETING.PLAN_SEQ.plus(1) else BOOK_MEETING.PLAN_SEQ)
                .set(BOOK_MEETING.PLANNED_AT, now.atOffset(ZoneOffset.UTC))
                .set(BOOK_MEETING.PLAN_ERROR, error?.name)
                .where(BOOK_MEETING.MEETING_ID.eq(meetingId))
                .returning(BOOK_MEETING.PLAN_SEQ)
                .fetchOne(),
        ).planSeq!!

    /**
     * Records [sha256], the hash of every reader's book key of [meetingId] now, and bumps its view epoch when it differs
     * from the last plan's (a reader's view changed, PR #409 review B-S7). True when it was bumped.
     */
    fun viewed(
        meetingId: UUID,
        sha256: String,
    ): Boolean =
        tenantDsl
            .current()
            .update(BOOK_MEETING)
            .set(BOOK_MEETING.VIEW_EPOCH, BOOK_MEETING.VIEW_EPOCH.plus(1))
            .set(BOOK_MEETING.VIEWS_SHA256, sha256)
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId), BOOK_MEETING.VIEWS_SHA256.isDistinctFrom(sha256))
            .execute() == 1

    /** [meetingId]'s view epoch: 0 until its first plan. */
    fun viewEpoch(meetingId: UUID): Long =
        tenantDsl
            .current()
            .select(BOOK_MEETING.VIEW_EPOCH)
            .from(BOOK_MEETING)
            .where(BOOK_MEETING.MEETING_ID.eq(meetingId))
            .fetchOne { it.value1() } ?: 0L

    companion object {
        /** The states a book leaves for SKIPPED when nobody wants it (design E01 §1.3). */
        val SKIPPABLE = setOf(BookState.PENDING, BookState.WAITING, BookState.FAILED)
    }
}
