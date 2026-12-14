package com.memo.memo.internal

import com.memo.common.authz.Policy
import com.memo.common.web.Cursors
import com.memo.common.web.FieldProblem
import com.memo.workflow.DueFilter
import com.memo.workflow.SubjectFilter
import com.memo.workflow.TaskAction
import com.memo.workflow.TaskQuery
import com.memo.workflow.TaskSort
import io.swagger.v3.oas.annotations.media.ArraySchema
import io.swagger.v3.oas.annotations.media.Schema
import org.jooq.impl.DSL
import org.springframework.stereotype.Component
import java.util.UUID
import com.memo.jooq.tables.references.MEMO_ as MEMO

/**
 * The body of `POST /inbox/tasks/query` (redesign E04 design §9.2). A body, not a query string: the words are memo subjects,
 * which must not reach URLs or access logs (AGENTS.md §3.4, threat model E04 I1), as Search does it.
 */
data class InboxQuery(
    @field:Schema(
        description = "Words in the subject, or the start of the reference, case-insensitive; 1 to 200 characters, blank is none",
        maxLength = InboxQueries.MAX_WORDS,
    )
    val q: String? = null,
    @field:ArraySchema(arraySchema = Schema(description = "Memo types (ids), any of them"), maxItems = InboxQueries.MAX_TYPES)
    val types: List<UUID>? = null,
    val due: DueFilter? = null,
    @field:ArraySchema(arraySchema = Schema(description = "What the holder is asked to do, any of it (Asks you to)"))
    val actions: List<TaskAction>? = null,
    @field:Schema(description = "Only tasks this person handed on (From)")
    val from: UUID? = null,
    @field:Schema(description = "DUE by default")
    val sort: TaskSort? = null,
    val cursor: String? = null,
    @field:Schema(description = "1 to 100, 50 by default", minimum = "1", maximum = "100")
    val limit: Int? = null,
)

/** A checked [InboxQuery]: the words trimmed (null when blank), the types distinct, the defaults filled in. */
data class CheckedInboxQuery(
    val q: String?,
    val types: List<UUID>,
    val due: DueFilter?,
    val sort: TaskSort,
    val cursor: String?,
    val limit: Int,
    val actions: Set<TaskAction> = emptySet(),
    val from: UUID? = null,
) {
    /** Whether the request filters by words: only those take a token from `INBOX_FILTER_PER_USER`. */
    val hasWords: Boolean get() = q != null
}

/**
 * My tasks' filters on memos (redesign E04 research Q2): the body checked (422 for each invalid field), and the words and
 * types as a [SubjectFilter] over the memo table that includes the read rule, so a memo the reader may no longer read
 * never matches a word or a type (threat model I2). The workflow puts it in the task query as a semi-join.
 */
@Component
class InboxQueries(
    private val readable: MemoReadable,
    private val policy: Policy,
) {
    fun check(body: InboxQuery): CheckedInboxQuery {
        val q = body.q?.trim()?.takeIf { it.isNotEmpty() }
        val types = body.types.orEmpty().distinct()
        val cursor = body.cursor
        val problems =
            listOfNotNull(
                FieldProblem("q", "TOO_LONG", "Use at most $MAX_WORDS characters.").takeIf { (q?.length ?: 0) > MAX_WORDS },
                FieldProblem("types", "TOO_MANY", "Choose at most $MAX_TYPES memo types.").takeIf { types.size > MAX_TYPES },
                FieldProblem("limit", "RANGE", "Ask for 1 to $MAX_LIMIT tasks.").takeIf { body.limit?.let { it !in 1..MAX_LIMIT } == true },
                FieldProblem("cursor", "INVALID", "Start again from the first page.").takeIf {
                    cursor?.let { runCatching { Cursors.decode(it) }.isFailure } == true
                },
            )
        if (problems.isNotEmpty()) throw MemoRejectedException(problems)
        return CheckedInboxQuery(
            q,
            types,
            body.due,
            body.sort ?: TaskSort.DUE,
            cursor,
            body.limit ?: DEFAULT_LIMIT,
            body.actions.orEmpty().toSet(),
            body.from,
        )
    }

    /** The workflow's query for [query], asked by [user]: the memo filter only when there are words or types. */
    fun taskQuery(
        query: CheckedInboxQuery,
        user: UUID,
    ): TaskQuery = TaskQuery(memoFilter(query, user), query.due, query.sort, query.actions, query.from)

    private fun memoFilter(
        query: CheckedInboxQuery,
        user: UUID,
    ): SubjectFilter? = subjectFilter(query.q, query.types, user)

    /**
     * Memos under [q] (words in the subject, or the start of the reference) and of [types], that [user] may read: null
     * when there are neither words nor types. The Team view's words use it too (2026-12-14).
     */
    fun subjectFilter(
        q: String?,
        types: Collection<UUID>,
        user: UUID,
    ): SubjectFilter? {
        if (q == null && types.isEmpty()) return null
        val conditions =
            listOfNotNull(
                readable.condition(user, policy.clearanceRank()),
                // jOOQ escapes `%`, `_` and its escape character in the value, so the words match as typed.
                q?.let { MEMO.SUBJECT.containsIgnoreCase(it).or(MEMO.REFERENCE.startsWithIgnoreCase(it)) },
                types.takeIf { it.isNotEmpty() }?.let { MEMO.MEMO_TYPE_ID.`in`(it) },
            )
        return SubjectFilter(MemoWorkflowSubject.TYPE) { subjectId ->
            subjectId.`in`(DSL.select(MEMO.ID).from(MEMO).where(conditions))
        }
    }

    companion object {
        const val MAX_WORDS = 200
        const val MAX_TYPES = 10
        const val MAX_LIMIT = 100
        const val DEFAULT_LIMIT = 50
    }
}
