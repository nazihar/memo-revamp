package com.memo.book.annotate

import com.memo.common.tenant.TenantDsl
import com.memo.jooq.tables.references.BOOK_ANNOTATION
import com.memo.jooq.tables.references.BOOK_ANNOTATION_RECIPIENT
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** A shared annotation that may be shown to a recipient, with whether it names them ([named]) or only the secretary. */
data class SharedRow(
    val row: AnnotationRow,
    val named: Boolean,
)

/**
 * The named members annotations are shared with (`book_annotation_recipient`, design §1.4), inside a tenant transaction:
 * the derived index the last SHARE in fold order leaves, rewritten by each batch that changes an audience; and the shared
 * annotations a recipient may be shown in a book (invariant 3's first step; the rest is [AnnotationShares]). Only
 * `book.annotate` reads these tables.
 */
@Repository
class AnnotationShareStore(
    private val tenantDsl: TenantDsl,
) {
    /** The named members of each of [annotationIds] that has any, each list in id order (one statement). */
    fun members(annotationIds: Collection<UUID>): Map<UUID, List<UUID>> =
        if (annotationIds.isEmpty()) {
            emptyMap()
        } else {
            tenantDsl
                .current()
                .select(BOOK_ANNOTATION_RECIPIENT.ANNOTATION_ID, BOOK_ANNOTATION_RECIPIENT.USER_ID)
                .from(BOOK_ANNOTATION_RECIPIENT)
                .where(BOOK_ANNOTATION_RECIPIENT.ANNOTATION_ID.`in`(annotationIds))
                .orderBy(BOOK_ANNOTATION_RECIPIENT.ANNOTATION_ID, BOOK_ANNOTATION_RECIPIENT.USER_ID)
                .fetchGroups({ it.value1()!! }, { it.value2()!! })
        }

    /** [rows] with their named members read (only the shared ones have any). */
    fun withMembers(rows: List<AnnotationRow>): List<AnnotationRow> {
        val members = members(rows.filter { it.shared }.map { it.id })
        return if (members.isEmpty()) rows else rows.map { row -> members[row.id]?.let { row.copy(members = it) } ?: row }
    }

    /** Rewrites the named members of each annotation in [changes] (id to the members before and after), [now] the new ones' time. */
    fun rewrite(
        changes: Map<UUID, Pair<List<UUID>, List<UUID>>>,
        now: Instant,
    ) {
        val dsl = tenantDsl.current()
        val tenant = tenantDsl.tenant().value
        val removed = changes.flatMap { (id, members) -> (members.first - members.second.toSet()).map { id to it } }
        val added = changes.flatMap { (id, members) -> (members.second - members.first.toSet()).map { id to it } }
        val queries =
            removed.map { (id, user) ->
                dsl
                    .deleteFrom(BOOK_ANNOTATION_RECIPIENT)
                    .where(BOOK_ANNOTATION_RECIPIENT.ANNOTATION_ID.eq(id), BOOK_ANNOTATION_RECIPIENT.USER_ID.eq(user))
            } +
                added.map { (id, user) ->
                    dsl
                        .insertInto(BOOK_ANNOTATION_RECIPIENT)
                        .set(BOOK_ANNOTATION_RECIPIENT.TENANT_ID, tenant)
                        .set(BOOK_ANNOTATION_RECIPIENT.ANNOTATION_ID, id)
                        .set(BOOK_ANNOTATION_RECIPIENT.USER_ID, user)
                        .set(BOOK_ANNOTATION_RECIPIENT.SINCE, now.atOffset(ZoneOffset.UTC))
                }
        if (queries.isNotEmpty()) dsl.batch(queries).execute()
    }

    /**
     * The live annotations of [meetingId] shared with [userId] by someone else, by name or with the secretary, that sit on one
     * of [fileVersions] (a book's papers): one statement on the shared index. Whether each is still theirs to see is decided
     * when read ([AnnotationShares]).
     */
    fun sharedWith(
        meetingId: UUID,
        userId: UUID,
        fileVersions: Collection<UUID>,
    ): List<SharedRow> {
        if (fileVersions.isEmpty()) return emptyList()
        val named =
            DSL.exists(
                DSL
                    .selectOne()
                    .from(BOOK_ANNOTATION_RECIPIENT)
                    .where(
                        BOOK_ANNOTATION_RECIPIENT.TENANT_ID.eq(BOOK_ANNOTATION.TENANT_ID),
                        BOOK_ANNOTATION_RECIPIENT.ANNOTATION_ID.eq(BOOK_ANNOTATION.ID),
                        BOOK_ANNOTATION_RECIPIENT.USER_ID.eq(userId),
                    ),
            )
        val namedField = DSL.field(named).`as`("named")
        return tenantDsl
            .current()
            .select(BOOK_ANNOTATION.asterisk(), namedField)
            .from(BOOK_ANNOTATION)
            .where(
                BOOK_ANNOTATION.MEETING_ID.eq(meetingId),
                BOOK_ANNOTATION.SHARED.isTrue,
                BOOK_ANNOTATION.DELETED_AT.isNull,
                BOOK_ANNOTATION.USER_ID.ne(userId),
                BOOK_ANNOTATION.FILE_VERSION_ID.`in`(fileVersions),
                BOOK_ANNOTATION.SHARE_SECRETARY.isTrue.or(named),
            ).orderBy(BOOK_ANNOTATION.ID)
            .fetch { SharedRow(AnnotationStore.row(it.into(BOOK_ANNOTATION)), it.get(namedField) == true) }
    }
}
