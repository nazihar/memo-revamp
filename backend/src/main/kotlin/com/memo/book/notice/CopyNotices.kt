package com.memo.book.notice

import com.memo.book.BookCopyReady
import com.memo.book.store.BookReads
import com.memo.book.store.CopyReads
import com.memo.book.store.CopyState
import com.memo.book.store.CopyViewRow
import com.memo.meeting.BookSources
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
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * "Your board book is ready" (E02 design §4.3, `log/plan.md` Q2): on [BookCopyReady], in the transaction that marks the
 * copy READY, its owner is told once (in the app and by email, `MEETING_BOOK_READY`), claimed by the copy's
 * `notified_at` so a retried job tells nobody twice. Not told: the publisher of the latest revision, and someone no longer
 * among the meeting's readers. The notice names the committee, the meeting's date, the organisation and the book's
 * revision (in the app), and links to the meeting page with the book open (`?copy=mine`, E03 `log/plan.md` Q5); never a
 * title (ADR-0030). On by default since E03 gave members their book to open; `memo.book.copy-notices` false turns it off.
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
        if (copies.claimNotice(copy.id, clock.instant().truncatedTo(ChronoUnit.MICROS))) notify(recipient, copy)
    }

    /** Whether [copy]'s owner is told: not the latest revision's publisher, and still among the meeting's readers. */
    private fun told(copy: CopyViewRow): Boolean {
        val publisher = sources.publications(copy.meetingId).maxByOrNull { it.key }?.value
        return copy.userId != publisher && copy.userId in sources.readers(copy.meetingId)
    }

    private fun notify(
        recipient: Recipient,
        copy: CopyViewRow,
    ) {
        val cover = reads.plan(copy.bookId).cover
        val tenant = registry.current()
        val link = "/meetings/${copy.meetingId}?copy=mine"
        notifications.notify(
            recipient,
            NotificationKind.MEETING_BOOK_READY,
            mapOf(
                "committee" to cover.committee,
                "date" to
                    cover.startsAt
                        .atZone(ZoneId.of(cover.zone))
                        .toLocalDate()
                        .toString(),
                "organisation" to tenant?.name.orEmpty(),
                "revision" to copy.builtForRevision.toString(),
                "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + link),
            ),
            link,
        )
    }
}
