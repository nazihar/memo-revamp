package com.memo.book.notice

import com.memo.book.BookCopyReady
import com.memo.book.compile.BookCover
import com.memo.book.copy.BookChange
import com.memo.book.store.BookReads
import com.memo.book.store.CopyReads
import com.memo.book.store.CopyState
import com.memo.book.store.CopyViewRow
import com.memo.meeting.BookSources
import com.memo.meeting.MeetingKind
import com.memo.notification.NotificationKind
import com.memo.notification.Notifications
import com.memo.notification.Recipient
import com.memo.notification.RecipientLookup
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * "Your board book is ready" (E02 design §4.3, `log/plan.md` Q2): on [BookCopyReady], in the transaction that marks the
 * copy READY, its owner is told once (in the app and by email, `MEETING_BOOK_READY`), claimed by the copy's
 * `notified_at` so a retried job tells nobody twice. Not told: the publisher of the latest revision, and someone no longer
 * among the meeting's readers. The notice names the committee, the meeting's date, the organisation and the book's
 * revision (in the app), and links to the meeting page with the book open (`?copy=mine`, E03 `log/plan.md` Q5); never a
 * title (ADR-0030). On by default since E03 gave members their book to open; `memo.book.copy-notices` false turns it off.
 *
 * A review room's copies (Phase 5 E09 design §2, §4) are told in the room's words (`MEETING_ROOM_PAPERS_CHANGED`: the
 * committee, the room's number and closing time), and only when the papers the reader holds changed: a room's first copy
 * of a person tells nobody (the room's opening notice, or the notice of one invited while it is open, covers it), nor does
 * a copy that only moved the closing time on its cover (the extension notice covers it). Such a copy is still claimed, so
 * it is never told later either.
 */
@Component
class CopyNotices(
    private val copies: CopyReads,
    private val reads: BookReads,
    private val sources: BookSources,
    private val recipients: RecipientLookup,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
    private val clock: Clock,
    @Value("\${memo.book.copy-notices:true}") notices: Boolean,
) {
    /** `memo.book.copy-notices`, on by default (E03); the tests switch it. */
    @Volatile var enabled: Boolean = notices

    @EventListener
    fun onReady(event: BookCopyReady) {
        val copy = copies.one(event.copyId)?.takeIf { enabled && it.state == CopyState.READY && it.notifiedAt == null } ?: return
        val recipient = recipients.recipient(copy.userId)?.takeIf { told(copy) } ?: return
        val cover = reads.plan(copy.bookId).cover
        val quiet = cover.kind == MeetingKind.REVIEW.name && !papersChanged(copy)
        if (copies.claimNotice(copy.id, clock.instant().truncatedTo(ChronoUnit.MICROS)) && !quiet) notify(recipient, copy, cover)
    }

    /** Whether [copy]'s owner is told: not the latest revision's publisher, and still among the meeting's readers. */
    private fun told(copy: CopyViewRow): Boolean {
        val publisher = sources.publications(copy.meetingId).maxByOrNull { it.key }?.value
        return copy.userId != publisher && copy.userId in sources.readers(copy.meetingId)
    }

    /** Whether [copy] follows an earlier copy of its owner with other lines or papers (not only the cover's details). */
    private fun papersChanged(copy: CopyViewRow): Boolean {
        val change = copy.changeId?.let { copies.changes(listOf(it))[it] } ?: return false
        val summary = BookChange.parse(change.summary)
        return summary.items.isNotEmpty() || summary.removed > 0
    }

    private fun notify(
        recipient: Recipient,
        copy: CopyViewRow,
        cover: BookCover,
    ) {
        val tenant = registry.current()
        val link = "/meetings/${copy.meetingId}?copy=mine"
        val zone = ZoneId.of(cover.zone)
        val common =
            mapOf(
                "committee" to cover.committee,
                "organisation" to tenant?.name.orEmpty(),
                "revision" to copy.builtForRevision.toString(),
                "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + link),
            )
        if (cover.kind == MeetingKind.REVIEW.name) {
            val closesAt = cover.endsAt ?: cover.startsAt
            val room = mapOf("room" to cover.label, "closes" to closes(closesAt, zone), "closesAt" to closesAt.toString())
            notifications.notify(recipient, NotificationKind.MEETING_ROOM_PAPERS_CHANGED, common + room, link)
        } else {
            val day = cover.startsAt.atZone(zone).toLocalDate()
            val date = mapOf("date" to day.toString())
            notifications.notify(recipient, NotificationKind.MEETING_BOOK_READY, common + date, link)
        }
    }

    /** "2026-12-24 17:00 Asia/Dhaka", as the room's own notices print its closing time. */
    private fun closes(
        at: Instant,
        zone: ZoneId,
    ): String {
        val local = at.atZone(zone)
        return "${local.toLocalDate()} ${local.toLocalTime().truncatedTo(ChronoUnit.MINUTES)} ${zone.id}"
    }
}
