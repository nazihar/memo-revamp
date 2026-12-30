package com.memo.core.memos

import kotlinx.serialization.Serializable
import kotlin.time.Instant

enum class WaitingAction { APPROVE, RECOMMEND, GIVE_OPINION, ANSWER, CHANGE_AND_RESUBMIT, OTHER }

/** One row of "Waiting for you": a task, or a memo sent back to its author. */
@Serializable
data class WaitingRow(
    /** The task's id, or `returned:<memo id>`. */
    val id: String,
    val action: WaitingAction,
    val memoId: String,
    val reference: String? = null,
    /** Null when the person may not read the memo (their clearance does not cover it). */
    val subject: String? = null,
    /** Who wrote it, or who sent it back. */
    val from: String? = null,
    val dueAt: Instant? = null,
    /** When it came. */
    val at: Instant,
    /** The return's reason. */
    val remark: String? = null,
    val unread: Boolean = false,
    /** It waits for an administrator to give it to someone else. */
    val blocked: Boolean = false,
) {
    val canOpen: Boolean get() = subject != null
}

/** What of a memo can be read without a connection, for "document and 3 files". */
@Serializable
data class SavedParts(
    val document: Boolean = false,
    val files: Int = 0,
)

@Serializable
data class WaitingList(
    val rows: List<WaitingRow> = emptyList(),
    /** What the Memos tab counts. */
    val total: Int = 0,
    /** The memos this phone holds a copy of, by their id, and what of each. */
    val saved: Map<String, SavedParts> = emptyMap(),
    /** Set when there was no connection: when this list was read from the server. */
    val savedAt: Instant? = null,
) {
    /** The next one to act on once [memoId] is decided (board 4). */
    fun nextAfter(memoId: String): WaitingRow? = rows.firstOrNull { it.memoId != memoId && it.canOpen && !it.blocked }
}

/** One row of Ongoing or Ended. */
data class MemoRow(
    val memoId: String,
    val reference: String?,
    val subject: String,
    val status: MemoStatus,
    val author: String?,
    /** The person wrote it, or writes it with others. */
    val mine: Boolean,
    /** Who has it now. */
    val with: List<String>,
    /** The committee that has it now. */
    val withForum: String?,
    /** Since when, for "With Shirin Akter for 2 days"; when it ended, for Ended. */
    val since: Instant,
    val unread: Boolean,
)

data class MemoRows(
    val rows: List<MemoRow>,
    /** Pass it back for the next rows; null at the end. */
    val next: String?,
)

data class SearchResults(
    val waiting: List<WaitingRow>,
    val ongoing: List<MemoRow>,
    val ended: List<MemoRow>,
) {
    val nothing: Boolean get() = waiting.isEmpty() && ongoing.isEmpty() && ended.isEmpty()
}

@Serializable
internal data class InboxAnswer(
    val items: List<InboxItem> = emptyList(),
    val nextCursor: String? = null,
    val total: Int? = null,
)

@Serializable
internal data class InboxItem(
    val taskId: String,
    val action: WaitingAction = WaitingAction.OTHER,
    val memo: InboxMemo,
    val from: Named? = null,
    val dueAt: Instant? = null,
    val assignedAt: Instant,
    val unread: Boolean = false,
    val blocked: String? = null,
)

@Serializable
internal data class InboxMemo(
    val id: String,
    val reference: String? = null,
    val subject: String? = null,
    val restricted: Boolean = false,
)

@Serializable
internal data class MyMemos(
    val items: List<MyMemo> = emptyList(),
    val nextCursor: String? = null,
    val total: Int? = null,
)

@Serializable
internal data class MyMemo(
    val id: String,
    val reference: String? = null,
    val subject: String = "",
    val status: MemoStatus = MemoStatus.OTHER,
    val initiator: Named? = null,
    val part: String = "",
    val authored: Boolean = false,
    val holders: List<Named> = emptyList(),
    val withForum: String? = null,
    val returned: SentBack? = null,
    val lastActionAt: Instant? = null,
    val updatedAt: Instant,
    val endedAt: Instant? = null,
    val unread: Boolean = false,
)

@Serializable
internal data class SentBack(
    val at: Instant,
    val by: Named,
    val remark: String? = null,
)

internal fun InboxItem.toRow() =
    WaitingRow(
        id = taskId,
        action = action,
        memoId = memo.id,
        reference = memo.reference,
        subject = memo.subject.takeUnless { memo.restricted },
        from = from?.name,
        dueAt = dueAt,
        at = assignedAt,
        unread = unread,
        blocked = blocked != null,
    )

internal fun MyMemo.toReturnedRow() =
    WaitingRow(
        id = "returned:$id",
        action = WaitingAction.CHANGE_AND_RESUBMIT,
        memoId = id,
        reference = reference,
        subject = subject,
        from = returned?.by?.name,
        at = returned?.at ?: updatedAt,
        remark = returned?.remark,
        unread = unread,
    )

internal fun MyMemo.toRow() =
    MemoRow(
        memoId = id,
        reference = reference,
        subject = subject,
        status = status,
        author = initiator?.name,
        mine = authored || part == "INITIATOR" || part == "COAUTHOR",
        with = holders.map { it.name },
        withForum = withForum,
        since = endedAt ?: returned?.at ?: lastActionAt ?: updatedAt,
        unread = unread,
    )

/** The server's order for tasks, with the memos sent back among them: by due time, none last, then by when it came. */
internal val MOST_URGENT_FIRST: Comparator<WaitingRow> =
    compareBy({ it.dueAt == null }, { it.dueAt }, { it.at })
