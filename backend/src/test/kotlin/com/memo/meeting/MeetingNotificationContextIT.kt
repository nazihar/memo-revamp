package com.memo.meeting

import com.memo.common.context.ActorContext
import com.memo.identity.UserAccount
import com.memo.identity.recipient
import com.memo.notification.NotificationKind
import com.memo.notification.Notifications
import com.memo.notification.internal.Inbox
import com.memo.notification.internal.NotificationView
import com.memo.testsupport.aPassword
import com.memo.testsupport.anActiveUser
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/**
 * The second line of meeting and minutes notices (E06-a, ADR-0074): the meeting's name, when it starts and in which
 * zone, and whether the reader is a guest, for whoever sees the meeting now; nothing for whoever does not. The minutes'
 * notices name the meeting only.
 */
class MeetingNotificationContextIT : InvitationTestSupport() {
    @Autowired lateinit var notifications: Notifications

    @Autowired internal lateinit var inbox: Inbox

    override fun label() = "notice-context"

    private fun tell(
        account: UserAccount,
        kind: NotificationKind,
        link: String,
    ) = transactions.inTenant(tenant.id) {
        ActorContext.asSystem("test") { notifications.notify(account.recipient(), kind, emptyMap(), link) }
    }

    private fun inboxOf(account: UserAccount): List<NotificationView> = asUser(account) { inbox.page(account.id.value, null, 50).items }

    @Test
    fun `a guest's invitation names the meeting, its start and zone, and says guest, a member's does not say guest`() {
        val meeting = scheduled()
        asUser(secretary) { guests.add(meeting.id, user.id.value, "Adviser") }
        tell(user, NotificationKind.MEETING_INVITATION, "/meetings/${meeting.id}")
        tell(director, NotificationKind.MEETING_INVITATION, "/meetings/${meeting.id}")
        tell(director, NotificationKind.MINUTES_CIRCULATED, "/meetings/${meeting.id}/minutes")

        val guest = inboxOf(user).first { it.kind == "MEETING_INVITATION" }.context
        assertThat(guest).isNotNull
        assertThat(guest!!.meeting).isNotBlank()
        assertThat(guest.startsAt).isEqualTo(meeting.startsAt)
        assertThat(guest.timeZone).isEqualTo("Asia/Dhaka")
        assertThat(guest.guest).isTrue()

        val member = inboxOf(director).associateBy { it.kind }
        assertThat(member.getValue("MEETING_INVITATION").context!!.guest).isNull()
        assertThat(member.getValue("MEETING_INVITATION").context!!.meeting).isEqualTo(guest.meeting)
        val minutes = member.getValue("MINUTES_CIRCULATED").context!!
        assertThat(minutes.meeting).isEqualTo(guest.meeting)
        assertThat(minutes.startsAt).isNull()
    }

    @Test
    fun `whoever does not see the meeting now gets the notice without a second line`() {
        val meeting = scheduled()
        val stranger = accounts.anActiveUser(transactions, tenant, aPassword())
        tell(stranger, NotificationKind.MEETING_INVITATION, "/meetings/${meeting.id}")
        tell(user, NotificationKind.MEETING_INVITATION, "/meetings/${UUID.randomUUID()}")

        assertThat(inboxOf(stranger).map { it.context }).containsOnlyNulls()
        assertThat(inboxOf(user).map { it.context }).containsOnlyNulls()
    }
}
