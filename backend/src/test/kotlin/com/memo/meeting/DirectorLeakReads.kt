package com.memo.meeting

import java.time.LocalDate
import java.util.UUID

/**
 * The DIRECTOR surface's reads for the leak suites (Phase 5 E08 T6): what director mode's places send (Home, Board books
 * with earlier meetings, Votes and signatures, My actions), so [PaperLeakIT] and [RecusalLeakIT] probe the same list. The
 * places are composed in the browser from these reads, so a canary on a director page would first be in one of them.
 */
internal object DirectorLeakReads {
    /** Board books' "Show earlier meetings" once: 30 days, then 90 more (director mode, Phase 5 E08 T4). */
    private const val BOOKS_DAYS = 120L

    /** The choice itself. */
    const val MODE = "/api/v1/me/director-mode"

    /** The places' reads, with [meeting]'s own book (which may be 404 for someone without one). */
    fun of(meeting: UUID): List<String> =
        listOf(
            "/api/v1/me/meetings",
            "/api/v1/me/meetings?from=${LocalDate.now().minusDays(BOOKS_DAYS)}",
            "/api/v1/me/votes",
            "/api/v1/me/signatures?state=WAITING",
            "/api/v1/me/actions?tab=MINE&limit=100",
            "/api/v1/meetings/$meeting/book/mine",
        )
}
