package com.memo.notification

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.identity.recipient
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.json.JsonMapper

/**
 * The notification list's filters (E06-a, design E06 §5): unread only and categories, each kept by the cursor, an unknown
 * category a 400, and nothing of another person's notices.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class NotificationFiltersIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var notifications: Notifications

    @Autowired lateinit var json: JsonMapper

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "notify-filters", mfaRequired = false) }

    private fun notify(
        user: UserAccount,
        kind: NotificationKind,
    ) = transactions.inTenant(tenant.id) {
        ActorContext.asSystem("test") { notifications.notify(user.recipient(), kind, mapOf("organisation" to "Bank")) }
    }

    private fun get(
        uri: String,
        cookie: Cookie,
    ): MvcTestResult =
        mvc
            .get()
            .uri(uri)
            .with(onHost(tenant.slug))
            .cookie(cookie)
            .exchange()

    @Suppress("UNCHECKED_CAST")
    private fun MvcTestResult.page(): Map<String, Any?> = json.readValue(response.contentAsString, Map::class.java) as Map<String, Any?>

    @Suppress("UNCHECKED_CAST")
    private fun Map<String, Any?>.items() = this["items"] as List<Map<String, Any?>>

    /** Every item of the list at [query], following the cursor [size] at a time. */
    private fun all(
        query: String,
        cookie: Cookie,
        size: Int,
    ): List<Map<String, Any?>> {
        val found = mutableListOf<Map<String, Any?>>()
        var cursor: String? = null
        do {
            val page = get("/api/v1/me/notifications?limit=$size$query" + (cursor?.let { "&cursor=$it" } ?: ""), cookie).page()
            found += page.items()
            cursor = page["nextCursor"] as String?
        } while (cursor != null)
        return found
    }

    @Test
    fun `unread only, then a category, both kept by the cursor and newest first`() {
        val password = aPassword()
        val reader = accounts.anActiveUser(transactions, tenant, password)
        val other = accounts.anActiveUser(transactions, tenant, aPassword())
        // 30 notices: 26 read, 4 unread; 6 of them meeting invitations, 2 of those unread.
        val kinds =
            List(24) { if (it % 2 == 0) NotificationKind.TASK_ASSIGNED else NotificationKind.ROLE_GRANTED } +
                List(6) { NotificationKind.MEETING_INVITATION }
        kinds.forEach { notify(reader, it) }
        repeat(5) { notify(other, NotificationKind.MEETING_INVITATION) }
        AppRoleJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.toString())
                it.execute()
            }
            c.createStatement().use {
                it.executeUpdate("update notification_item set read_at = now() where user_id = '${reader.id.value}'")
                it.executeUpdate(
                    """
                    update notification_item set read_at = null where id in (
                      (select id from notification_item where user_id = '${reader.id.value}' and kind = 'TASK_ASSIGNED' limit 2)
                      union (select id from notification_item where user_id = '${reader.id.value}' and kind = 'MEETING_INVITATION' limit 2))
                    """.trimIndent(),
                )
            }
            c.commit()
        }
        val cookie = mvc.signIn(tenant, reader.email, password)

        val unread = all("&unread=true", cookie, size = 3)
        assertThat(unread).hasSize(4)
        assertThat(unread.map { it["read"] }).containsOnly(false)
        assertThat(unread.map { it["createdAt"] as String }).isSortedAccordingTo(Comparator.reverseOrder())

        val invitations = all("&category=CALENDAR", cookie, size = 4)
        assertThat(invitations).hasSize(6)
        assertThat(invitations.map { it["kind"] }).containsOnly("MEETING_INVITATION")

        assertThat(all("&unread=true&category=CALENDAR", cookie, size = 1)).hasSize(2)
        assertThat(all("&category=CALENDAR&category=ADMINISTRATION", cookie, size = 50)).hasSize(18)
        assertThat(all("&category=CALENDAR,ADMINISTRATION", cookie, size = 50)).hasSize(18)
        assertThat(all("", cookie, size = 50)).hasSize(30)
    }

    @Test
    fun `an unknown category is a 400, and an empty list is still a list`() {
        val password = aPassword()
        val reader = accounts.anActiveUser(transactions, tenant, password)
        val cookie = mvc.signIn(tenant, reader.email, password)

        assertThat(get("/api/v1/me/notifications?category=NOPE", cookie)).hasStatus(400)
        assertThat(get("/api/v1/me/notifications?category=calendar", cookie)).hasStatus(400)
        val empty = get("/api/v1/me/notifications?unread=true&category=SECURITY", cookie)
        assertThat(empty).hasStatusOk()
        assertThat(empty.page().items()).isEmpty()
    }

    @Test
    fun `another tenant's session never reads this tenant's notices through the filters`() {
        val password = aPassword()
        val reader = accounts.anActiveUser(transactions, tenant, password)
        notify(reader, NotificationKind.MEETING_INVITATION)
        val elsewhere = registry.aTestTenant(transactions, settings, "notify-filters-b", mfaRequired = false)
        val stranger = accounts.anActiveUser(transactions, elsewhere, password)
        val cookie = mvc.signIn(elsewhere, stranger.email, password)

        val page =
            mvc
                .get()
                .uri("/api/v1/me/notifications?category=CALENDAR&unread=true")
                .with(onHost(elsewhere.slug))
                .cookie(cookie)
                .exchange()
        assertThat(page).hasStatusOk()
        assertThat(page.page().items().map { it["id"] }).doesNotContainAnyElementsOf(listOf(reader.id.value.toString()))
        assertThat(page.page().items()).isEmpty()
    }
}
