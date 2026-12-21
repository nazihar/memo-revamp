package com.memo.book.api

import io.swagger.v3.oas.annotations.media.Schema
import org.springframework.stereotype.Component
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** What members may do with their own current copy (E03 design §1.1): read it here only, print it, or print and download it. */
enum class MemberBookUse {
    READ_ONLY,
    PRINT,
    PRINT_AND_DOWNLOAD,
    ;

    val mayPrint: Boolean get() = this != READ_ONLY

    val mayDownload: Boolean get() = this == PRINT_AND_DOWNLOAD
}

@Schema(description = "The meeting's book policy (E03 design §1.1): what members may do with their copy, and the viewer's idle limit")
data class MyBookPolicyResponse(
    val members: MemberBookUse,
    @field:Schema(description = "The viewer closes the book after this many minutes without use (5 to 60)")
    val idleMinutes: Int,
)

/**
 * The book policy a meeting follows (E03 design §1.1, `log/plan.md` Q4: its pinned committee type version), as the members'
 * endpoints read it. A seam for E03 T2, which puts the policy on the committee type version and reads it here; until then
 * every meeting has the plan's default ([DEFAULT]: PRINT, 15 minutes), as a version with no `book` reads.
 */
@Component
class BookPolicies {
    /**
     * Policies set by the tests of print and download (E03 T4) until T2 pins them on the committee type version, by
     * meeting. T2 removes it with the seam; nothing in the application writes it.
     */
    internal val pinned = ConcurrentHashMap<UUID, MyBookPolicyResponse>()

    /** The policy of [meetingId]; the default until T2 reads the pinned committee type version. */
    fun of(meetingId: UUID): MyBookPolicyResponse = pinned[meetingId] ?: DEFAULT

    companion object {
        /** The plan's default, and the Board preset's (overview Q3 (b)): print, and close after 15 idle minutes. */
        val DEFAULT = MyBookPolicyResponse(MemberBookUse.PRINT, 15)
    }
}
