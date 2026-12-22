package com.memo.book.api

import com.memo.forum.BookPolicy
import com.memo.forum.ForumPolicies
import com.memo.forum.MemberBookUse
import com.memo.meeting.Meetings
import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import java.util.UUID

@Schema(description = "The meeting's book policy (E03 design §1.1): what members may do with their copy, and the viewer's idle limit")
data class MyBookPolicyResponse(
    val members: MemberBookUse,
    @field:Schema(description = "The viewer closes the book after this many minutes without use (5 to 60)")
    val idleMinutes: Int,
)

/**
 * The book policy a meeting follows (E03 design §1.1, `log/plan.md` Q4): the `book` of the committee type version the
 * meeting pinned when it was created (E03 T2), so a later version applies from the next meeting created. A version with
 * no `book` has the defaults: PRINT, and 15 minutes. A meeting whose committee or version cannot be read fails closed:
 * READ_ONLY, and 15 minutes (PR #409 security review L5). Inside a tenant transaction.
 */
@Component
class BookPolicies(
    private val meetings: Meetings,
    private val policies: ForumPolicies,
) {
    /** The policy of [meetingId]: its pinned committee type version's, the idle minutes within 5 to 60. */
    fun of(meetingId: UUID): MyBookPolicyResponse {
        val book = meetings.find(meetingId)?.let { policies.book(it.forumId, it.typeVersion) } ?: CLOSED
        return MyBookPolicyResponse(book.members, book.idleMinutesInRange())
    }

    private companion object {
        /** When the policy cannot be read: nothing but reading. */
        val CLOSED = BookPolicy(members = MemberBookUse.READ_ONLY)
    }
}
