package com.memo.live

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.identity.recipient
import com.memo.live.internal.ByeReason
import com.memo.live.internal.LiveHub
import com.memo.notification.NotificationKind
import com.memo.notification.NotificationRequest
import com.memo.notification.Notifications
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.LiveCapture
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.postJson
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import java.time.Duration
import java.util.UUID

/**
 * The user topic (E07 T3, ADR-0079): the bell, the Inbox summary and "votes waiting" are told at once. A notification
 * committed for a user, or read by them in another tab, reaches their own streams as one `user.notifications` with an
 * empty body (never the notification's text, its kind or a count); a rolled-back one, an email alone, or another user's
 * never does.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class LiveNotificationsIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var notifications: Notifications

    @Autowired internal lateinit var hub: LiveHub

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "live-bell", mfaRequired = false) }

    @AfterEach
    fun closeStreams() {
        hub.streams.filter { it.owner.tenant == tenant.id }.forEach { it.close(ByeReason.SHUTDOWN, 1_000) }
        await().atMost(Duration.ofSeconds(10)).until { hub.streams.none { it.owner.tenant == tenant.id } }
    }

    private fun aUser(password: String = aPassword()): UserAccount = accounts.anActiveUser(transactions, tenant, password)

    /** A tab of [user]'s: their own topic only, as every signed-in tab has. */
    private fun tab(user: UserAccount) = LiveCapture(hub, tenant.id, user.id.value, listOf(LiveTopic.user(user.id.value))).settle()

    private fun granted(role: String = "Auditor") = mapOf("organisation" to "Bank", "role" to role)

    private fun bell(capture: LiveCapture) = capture.hints().filter { it.name == "user.notifications" }

    @Test
    fun `a committed notification tells its recipient's tabs once, with no text, and nobody else`() {
        val user = aUser()
        val other = aUser()
        tab(user).use { mine ->
            tab(other).use { theirs ->
                transactions.inTenant(tenant.id) {
                    ActorContext.asSystem("test") {
                        notifications.notify(user.recipient(), NotificationKind.ROLE_GRANTED, granted(CANARY))
                        notifications.notify(user.recipient(), NotificationKind.ROLE_GRANTED, granted("Auditor"))
                    }
                }

                mine.await("user.notifications")
                assertThat(mine.settle().let(::bell)).describedAs("two items in one transaction, one hint").hasSize(1)
                assertThat(bell(mine).single().data).isEqualTo("{}")
                assertThat(mine.text).doesNotContain(CANARY, "ROLE_GRANTED", user.id.value.toString())
                assertThat(bell(theirs)).describedAs("another user's tab").isEmpty()
            }
        }
    }

    @Test
    fun `notifying many at once tells each recipient once, even with several items each`() {
        val user = aUser()
        val other = aUser()
        tab(user).use { mine ->
            tab(other).use { theirs ->
                transactions.inTenant(tenant.id) {
                    ActorContext.asSystem("test") {
                        notifications.notifyAll(
                            listOf(
                                NotificationRequest(user.recipient(), NotificationKind.ROLE_GRANTED, granted("Auditor")),
                                NotificationRequest(user.recipient(), NotificationKind.ROLE_GRANTED, granted("Reviewer")),
                                NotificationRequest(user.recipient(), NotificationKind.ROLE_GRANTED, granted("Approver")),
                                NotificationRequest(other.recipient(), NotificationKind.ROLE_GRANTED, granted("Auditor")),
                            ),
                        )
                    }
                }

                mine.await("user.notifications")
                theirs.await("user.notifications")
                assertThat(bell(mine.settle())).hasSize(1)
                assertThat(bell(theirs.settle())).hasSize(1)
            }
        }
    }

    @Test
    fun `a rolled-back notification, or an email without an in-app item, tells nobody`() {
        val password = aPassword()
        val user = aUser(password)
        mvc.sendJson(
            HttpMethod.PUT,
            tenant,
            "/api/v1/me/notification-preferences",
            mvc.signIn(tenant, user.email, password),
            """[{"category":"ADMINISTRATION","channel":"IN_APP","enabled":false}]""",
        )
        tab(user).use { mine ->
            assertThatThrownBy {
                transactions.inTenant(tenant.id) {
                    ActorContext.asSystem("test") {
                        notifications.notify(user.recipient(), NotificationKind.PASSWORD_CHANGED, mapOf("organisation" to "Bank"))
                    }
                    error("business change failed")
                }
            }.hasMessage("business change failed")
            transactions.inTenant(tenant.id) {
                ActorContext.asSystem("test") { notifications.notify(user.recipient(), NotificationKind.ROLE_GRANTED, granted()) }
            }
            assertThat(unread(user)).describedAs("the email only").isZero()

            assertThat(bell(mine.settle(Duration.ofMillis(600)))).isEmpty()
        }
    }

    @Test
    fun `reading in one tab tells the user's other tabs, and reading nothing new tells nobody`() {
        val password = aPassword()
        val user = aUser(password)
        val other = aUser()
        transactions.inTenant(tenant.id) {
            ActorContext.asSystem("test") {
                notifications.notify(user.recipient(), NotificationKind.ROLE_GRANTED, granted("Auditor"))
                notifications.notify(user.recipient(), NotificationKind.ROLE_GRANTED, granted("Reviewer"))
                notifications.notify(other.recipient(), NotificationKind.ROLE_GRANTED, granted("Auditor"))
            }
        }
        val session = mvc.signIn(tenant, user.email, password)
        val first = itemOf(user)
        val theirs = itemOf(other)
        tab(user).use { tab2 ->
            // The notifications' own hint may still have been on its way when the tab opened.
            val before = bell(tab2.settle(Duration.ofMillis(600))).size
            assertThat(mvc.postJson(tenant, "/api/v1/me/notifications/$first/read", session)).hasStatus(HttpStatus.NO_CONTENT)
            tab2.await("user.notifications", count = before + 1)

            assertThat(mvc.postJson(tenant, "/api/v1/me/notifications/read-all", session)).hasStatus(HttpStatus.NO_CONTENT)
            tab2.await("user.notifications", count = before + 2)

            assertThat(mvc.postJson(tenant, "/api/v1/me/notifications/read-all", session)).hasStatus(HttpStatus.NO_CONTENT)
            assertThat(mvc.postJson(tenant, "/api/v1/me/notifications/$first/read", session)).hasStatus(HttpStatus.NO_CONTENT)
            assertThat(mvc.postJson(tenant, "/api/v1/me/notifications/$theirs/read", session)).hasStatus(HttpStatus.NOT_FOUND)
            assertThat(bell(tab2.settle(Duration.ofMillis(600)))).describedAs("nothing was unread any more").hasSize(before + 2)
        }
    }

    private fun unread(user: UserAccount): Long =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select count(*) from notification_item where user_id = ? and read_at is null").use {
                it.setObject(1, user.id.value)
                it.executeQuery().use { rs -> if (rs.next()) rs.getLong(1) else 0 }
            }
        }

    private fun itemOf(user: UserAccount): UUID =
        AppRoleJdbc.inTransaction(tenant.id) { c ->
            c.prepareStatement("select id from notification_item where user_id = ? order by created_at limit 1").use {
                it.setObject(1, user.id.value)
                it.executeQuery().use { rs ->
                    check(rs.next()) { "no notification" }
                    rs.getObject(1, UUID::class.java)
                }
            }
        }

    private companion object {
        const val CANARY = "CANARY-bell-7f3a"
    }
}
