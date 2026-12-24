package com.memo.memo.internal

import com.memo.common.web.Cursors
import com.memo.common.web.FieldProblem
import com.memo.workflow.ActionKind
import io.swagger.v3.oas.annotations.media.ArraySchema
import io.swagger.v3.oas.annotations.media.Schema
import java.time.Instant
import java.util.UUID

/**
 * The Inbox's memo lists (2026-12-14), by what the memo is to the reader, never by whether they follow it: drafts they
 * write, their memos sent back to them, every memo still moving that they have a part in, and every memo that ended.
 */
enum class MyMemoView(
    val statuses: Set<MemoStatus>,
    /** Only the memo's authors (initiator and co-authors) see it in this list. */
    val authorsOnly: Boolean,
) {
    DRAFTS(setOf(MemoStatus.DRAFT), true),

    /** Drafts their authors discarded (owner's update 29): their own and those they co-wrote. */
    DISCARDED(setOf(MemoStatus.DISCARDED), true),
    RETURNED(setOf(MemoStatus.RETURNED), true),
    ONGOING(setOf(MemoStatus.IN_REVIEW, MemoStatus.RETURNED), false),
    ENDED(
        setOf(
            MemoStatus.APPROVED,
            MemoStatus.REJECTED,
            MemoStatus.WITHDRAWN,
            MemoStatus.CANCELLED,
            MemoStatus.CLOSED,
        ),
        false,
    ),
}

/** "Your part" as a filter: what the reader is to the memo. */
enum class MemoPartFilter {
    /** Started it or co-writes it. */
    WROTE,

    /** Started it (Drafts: Started by you). */
    STARTED,

    /** Co-writes someone else's memo (Drafts: Started by someone else). */
    COAUTHORED,

    /** Was asked to decide: approve, recommend or reject. */
    DECIDED,

    /** Was asked only for an opinion or an answer. */
    OPINION,

    /** Was sent a copy, shared it, or was told by a notify step. */
    COPY,

    /** Was mentioned in a note. */
    MENTIONED,

    /** Read it as a committee's officer. */
    COMMITTEE,
}

/** What the reader is to a memo, as the row says it. */
enum class MemoPart {
    INITIATOR,
    COAUTHOR,
    APPROVER,
    OPINION,
    COPY,
    SHARED,
    NOTIFIED,
    COMMITTEE,
}

/**
 * The body of `POST /inbox/memos/query`. A body, not a query string: the words are memo subjects, which must not reach
 * URLs or access logs (AGENTS.md §3.4), as My tasks does it.
 */
data class MemoListQuery(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val view: MyMemoView = MyMemoView.ONGOING,
    @field:Schema(
        description = "Words in the subject, or the start of the reference, case-insensitive; 1 to 200 characters, blank is none",
        maxLength = InboxQueries.MAX_WORDS,
    )
    val q: String? = null,
    @field:ArraySchema(arraySchema = Schema(description = "Your part, any of them"))
    val parts: List<MemoPartFilter>? = null,
    @field:ArraySchema(arraySchema = Schema(description = "Statuses, any of them; each must belong to the view"))
    val statuses: List<MemoStatus>? = null,
    @field:ArraySchema(arraySchema = Schema(description = "Memo types (ids), any of them"), maxItems = InboxQueries.MAX_TYPES)
    val types: List<UUID>? = null,
    @field:Schema(description = "Only memos whose updates the reader gets (true) or does not get (false)")
    val watching: Boolean? = null,
    @field:Schema(description = "ENDED only: memos that ended in the last so many days, 1 to 3660", minimum = "1", maximum = "3660")
    val endedWithinDays: Int? = null,
    val cursor: String? = null,
    @field:Schema(description = "1 to 100, 50 by default", minimum = "1", maximum = "100")
    val limit: Int? = null,
)

/** A checked [MemoListQuery]: the words trimmed (null when blank), the lists distinct, the defaults filled in. */
data class CheckedMemoListQuery(
    val view: MyMemoView,
    val q: String?,
    val parts: Set<MemoPartFilter>,
    val statuses: Set<MemoStatus>,
    val types: Set<UUID>,
    val watching: Boolean?,
    val endedWithinDays: Int?,
    val after: Pair<Instant, UUID>?,
    val limit: Int,
) {
    val hasWords: Boolean get() = q != null

    companion object {
        const val MAX_DAYS = 3660

        /** 422 for each invalid field; the values are never echoed. */
        fun of(body: MemoListQuery): CheckedMemoListQuery {
            val q = body.q?.trim()?.takeIf { it.isNotEmpty() }
            val types = body.types.orEmpty().toSet()
            val statuses = body.statuses.orEmpty().toSet()
            val after = body.cursor?.let { runCatching { Cursors.decode(it) }.getOrNull() }
            val problems =
                listOfNotNull(
                    FieldProblem("q", "TOO_LONG", "Use at most ${InboxQueries.MAX_WORDS} characters.")
                        .takeIf { (q?.length ?: 0) > InboxQueries.MAX_WORDS },
                    FieldProblem("types", "TOO_MANY", "Choose at most ${InboxQueries.MAX_TYPES} memo types.")
                        .takeIf { types.size > InboxQueries.MAX_TYPES },
                    FieldProblem("statuses", "NOT_ALLOWED", "Choose statuses of this list.")
                        .takeIf { !body.view.statuses.containsAll(statuses) },
                    FieldProblem("endedWithinDays", "NOT_ALLOWED", "Only ended memos filter by when they ended.")
                        .takeIf { body.endedWithinDays != null && body.view != MyMemoView.ENDED },
                    FieldProblem("endedWithinDays", "RANGE", "Ask for 1 to $MAX_DAYS days.")
                        .takeIf { body.endedWithinDays?.let { it !in 1..MAX_DAYS } == true },
                    FieldProblem("limit", "RANGE", "Ask for 1 to ${InboxQueries.MAX_LIMIT} memos.")
                        .takeIf { body.limit?.let { it !in 1..InboxQueries.MAX_LIMIT } == true },
                    FieldProblem("cursor", "INVALID", "Start again from the first page.").takeIf { body.cursor != null && after == null },
                )
            if (problems.isNotEmpty()) throw MemoRejectedException(problems)
            return CheckedMemoListQuery(
                body.view,
                q,
                body.parts.orEmpty().toSet(),
                statuses,
                types,
                body.watching,
                body.endedWithinDays,
                after,
                body.limit ?: InboxQueries.DEFAULT_LIMIT,
            )
        }
    }
}

/** A memo in one of the Inbox's memo lists: what it is, the reader's part in it, where it is now, and the bell. */
data class MyMemoItem(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val id: UUID,
    /** Null until the memo is numbered (ADR-0044). */
    val reference: String?,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val subject: String,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val type: Named,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val status: MemoStatus,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val round: Int,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val part: MemoPart,
    /** Something waits for the reader: a task they hold, or (an author) the memo sent back to them. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val waiting: Boolean,
    /** What the reader last did on it, in their own name, and when ("You approved it · 6 Nov"). */
    val lastAction: ActionKind? = null,
    val lastActionAt: Instant? = null,
    /** The reader was mentioned in one of its notes. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val mentioned: Boolean = false,
    /** Who started it, for the co-authors and everyone else. */
    val initiator: Named? = null,
    /** Who holds it now (in review), and at which step. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val holders: List<Named> = emptyList(),
    val stepName: String? = null,
    /** The committee it waits on, by name. */
    val withForum: String? = null,
    /** Who sent it back, when, and why (returned). */
    val returned: BoxReturn? = null,
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val updatedAt: Instant,
    /** When it ended (ended memos). */
    val endedAt: Instant? = null,
    /** The reader gets its updates (the bell). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val watching: Boolean,
    /** The reader is one of its authors, who always get its updates: no bell. */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val authored: Boolean,
    /** News on it since the reader last looked (ADR-0073). */
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val unread: Boolean,
)

data class MyMemoPage(
    @field:Schema(requiredMode = Schema.RequiredMode.REQUIRED) val items: List<MyMemoItem>,
    val nextCursor: String?,
    /** Every memo the query matches, on its first page only. */
    val total: Int? = null,
)
