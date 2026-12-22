package com.memo.book.api

import io.swagger.v3.oas.annotations.media.Schema
import java.time.Instant
import java.util.UUID

/** The caller's book as they see it (E03 design §1.1). */
enum class MyBookState {
    /** No published revision, or the caller is not among the meeting's readers: no card. */
    NONE,

    /** The caller reads the meeting, but their copy of their book now is not READY yet (a failed copy reads so too). */
    PREPARING,

    READY,
}

/** What an agenda line is in a book (E03 design §1.1): the item with its papers, or a one-page placeholder. */
enum class BookLineKind { ITEM, PLACEHOLDER }

@Schema(description = "An agenda line of the caller's book and where it is (the items map, E03 design §1.1)")
data class BookLineResponse(
    @field:Schema(description = "The line's number, as printed")
    val number: String,
    @field:Schema(description = "The item, only for a line the reader sees as an item or a title (absent for a hidden line)")
    val itemId: UUID?,
    @field:Schema(description = "Its first page in the book; absent for an item without papers in the book")
    val firstPage: Int?,
    @field:Schema(description = "Its pages: papers, the placeholder page, or 0 for an item without papers")
    val pages: Int,
    val kind: BookLineKind,
)

@Schema(description = "A changed line of the caller's book (E03 design §3), with its title from that book")
data class CopyChangedItemResponse(
    val number: String,
    @field:Schema(description = "The item, only for a line the reader sees as an item or a title")
    val itemId: UUID?,
    @field:Schema(description = "Its title in this book; absent for a hidden line")
    val title: String?,
    @field:Schema(description = "ADDED, NOW_IN_BOOK, NOW_PLACEHOLDER, RETITLED, MOVED, PAPER_ADDED, PAPER_REPLACED, PAPER_REMOVED")
    val flags: List<String>,
    @field:Schema(description = "Its first page in this book; absent for an item without papers")
    val firstPage: Int?,
    @field:Schema(description = "The number it had before (MOVED)")
    val oldNumber: String?,
    @field:Schema(description = "Papers that left the line (PAPER_REMOVED)")
    val papersRemoved: Int,
)

@Schema(description = "What changed since the caller's previous version of their book (E02's change, as of this book)")
data class CopyChangesResponse(
    @field:Schema(description = "The revision of the previous version")
    val fromRevision: Int?,
    val items: List<CopyChangedItemResponse>,
    @field:Schema(description = "Lines no longer in the book (counted, never named)")
    val removed: Int,
    @field:Schema(description = "The meeting's date, time, place or mode changed")
    val details: Boolean,
)

@Schema(description = "A watermarked copy of a board book and its items map (E03 design §3)")
data class CopyDetailResponse(
    val copyId: UUID,
    @field:Schema(description = "The revision its book was first built for, as printed on it")
    val revision: Int,
    val issuedAt: Instant,
    val pages: Int,
    @field:Schema(description = "The 8-character code printed on every page")
    val code: String?,
    @field:Schema(description = "Its owner's copy of their book now (false for an earlier version)")
    val current: Boolean,
    val items: List<BookLineResponse>,
    @field:Schema(description = "What changed since the previous version; absent for a first copy")
    val changes: CopyChangesResponse?,
)

@Schema(description = "The caller's board book of a meeting (E03 design §3): its state, their current copy, earlier versions, the policy")
data class MyBookResponse(
    val state: MyBookState,
    @field:Schema(description = "Their current copy, when READY")
    val copy: CopyDetailResponse?,
    @field:Schema(description = "Their earlier copies still within their view, newest first")
    val versions: List<CopyVersionResponse>,
    val policy: MyBookPolicyResponse,
)
