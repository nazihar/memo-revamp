package com.memo.book.notice

import com.memo.book.AnnotationShared
import com.memo.book.store.BookReads
import com.memo.common.context.ActorNames
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRequest
import com.memo.notification.Notifications
import com.memo.notification.RecipientLookup
import com.memo.tenancy.TenancyProperties
import com.memo.tenancy.TenantRegistry
import org.springframework.context.event.EventListener
import org.springframework.stereotype.Component
import java.time.ZoneId

/**
 * "{author} shared notes with you" (E04 design §2, §6 A6): on [AnnotationShared], in the transaction of the batch that
 * shared them, each recipient is told once (in the app and by email, `MEETING_BOOK_NOTES_SHARED`), however many notes the
 * batch shared with them. The notice names the author, the committee, the meeting's date and the organisation, and links to
 * the meeting page with the book open at its Notes panel; never the notes' words, a page, an item or a title (invariant 6,
 * threat model I4).
 */
@Component
class AnnotationNotices(
    private val reads: BookReads,
    private val names: ActorNames,
    private val recipients: RecipientLookup,
    private val notifications: Notifications,
    private val registry: TenantRegistry,
    private val tenancy: TenancyProperties,
) {
    @EventListener
    fun onShared(event: AnnotationShared) {
        val people = recipients.recipients(setOf(event.recipientId))
        if (people.isEmpty()) return
        val book = reads.of(event.meetingId).maxByOrNull { it.builtForRevision } ?: return
        val cover = reads.plan(book.id).cover
        val tenant = registry.current()
        val link = "/meetings/${event.meetingId}?copy=mine&panel=notes"
        val params =
            mapOf(
                "author" to names.names(listOf(event.authorId))[event.authorId].orEmpty(),
                "committee" to cover.committee,
                "date" to
                    cover.startsAt
                        .atZone(ZoneId.of(cover.zone))
                        .toLocalDate()
                        .toString(),
                "organisation" to tenant?.name.orEmpty(),
                "link" to (tenant?.let { tenancy.publicUrl(it.slug) }.orEmpty() + link),
            )
        notifications.notifyAll(
            people.values.map { NotificationRequest(it, NotificationKind.MEETING_BOOK_NOTES_SHARED, params, link) },
        )
    }
}
