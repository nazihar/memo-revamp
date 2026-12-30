package com.memo.notification

import com.github.kagkarlsson.scheduler.ScheduledExecutionsFilter
import com.github.kagkarlsson.scheduler.SchedulerClient
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.UserAccount
import com.memo.identity.UserAccounts
import com.memo.identity.recipient
import com.memo.notification.internal.push.PushAnswer
import com.memo.notification.internal.push.PushClient
import com.memo.notification.internal.push.PushClients
import com.memo.notification.internal.push.PushConfig
import com.memo.notification.internal.push.PushDelivery
import com.memo.notification.internal.push.PushMessage
import com.memo.notification.internal.push.PushQueue
import com.memo.notification.internal.push.PushSend
import com.memo.notification.internal.push.TransientPushFailure
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.AppRoleJdbc.long
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestPhone
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.sendJson
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import java.time.Duration
import java.util.UUID

/**
 * Messages to connected phones (ADR-0093; design E04 §1 to §5): who is told, how often and in which words, and the one
 * message to a phone that was removed. The jobs are held an hour ahead, read from the scheduler and run by hand.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@ExtendWith(OutputCaptureExtension::class)
class PushIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var notifications: Notifications

    @Autowired lateinit var scheduler: SchedulerClient

    @Autowired private lateinit var clients: PushClients

    @Autowired private lateinit var queue: PushQueue

    @Autowired private lateinit var delivery: PushDelivery

    private val sent = mutableListOf<Pair<String, PushMessage>>()
    private var answer: PushAnswer = PushAnswer.Accepted
    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "push", mfaRequired = false) }

    private inner class Google : PushClient {
        override val platform = PushPlatform.ANDROID

        override fun send(
            address: String,
            message: PushMessage,
        ): PushAnswer = answer.also { sent += address to message }
    }

    private inner class Connected(
        val on: TestTenant = tenant,
        val account: UserAccount = accounts.anActiveUser(transactions, on, PASSWORD),
        val address: String = "fid-${UUID.randomUUID()}",
    ) {
        val session: Cookie = mvc.signIn(on, account.email, PASSWORD)
        val phone = TestPhone(mvc, on).connect(session)
        val id = phone.deviceId()

        fun register(to: String = address) = apply { assertThat(put(to)).hasStatus(HttpStatus.NO_CONTENT) }

        /** Reads what waits: connecting a phone leaves a security notice of its own. */
        fun readAll() =
            apply {
                assertThat(mvc.sendJson(HttpMethod.POST, on, "/api/v1/me/notifications/read-all", session)).hasStatus(HttpStatus.NO_CONTENT)
            }

        fun put(to: String) = phone.call(HttpMethod.PUT, PUSH, """{"address":"$to"}""")

        fun notify(kind: NotificationKind = NotificationKind.TASK_ASSIGNED) =
            transactions.inTenant(on.id) { ActorContext.asSystem("test") { notifications.notify(account.recipient(), kind, SECRETS) } }

        fun asked(): List<PushSend> =
            scheduler
                .getScheduledExecutionsForTask(PushConfig.TASK, PushSend::class.java, ScheduledExecutionsFilter.all())
                .filter { it.taskInstance.id.startsWith("$id:") }
                .map { it.data }

        fun run(
            ask: PushSend = asked().last(),
            last: Boolean = false,
        ) = TenantContext.call(on.id) { ActorContext.asSystem("test") { delivery.send(ask, last) } }

        fun addresses(): Long =
            AppRoleJdbc.inTransaction(on.id) { it.long("select count(*) from notification_push_target where device_id = '$id'") }

        fun prefer(enabled: Boolean) =
            mvc.sendJson(
                HttpMethod.PUT,
                on,
                PREFERENCES,
                session,
                """[{"category":"WORKFLOW","channel":"PUSH","enabled":$enabled}]""",
            )
    }

    @BeforeEach
    fun on() {
        sent.clear()
        answer = PushAnswer.Accepted
        clients.clients = mapOf(PushPlatform.ANDROID to Google())
        queue.jobs = true
        queue.hold = Duration.ofHours(1)
    }

    @AfterEach
    fun off() {
        clients.clients = emptyMap()
        queue.jobs = false
        queue.hold = Duration.ZERO
        transactions.inTenant(tenant.id) { ActorContext.asSystem("test") { settings.put(PushTargets.SETTING, PushTargets.ON) } }
    }

    @Test
    fun `a phone is told how many items wait, and nothing else`(output: CapturedOutput) {
        val c = Connected().register().readAll()
        c.notify()
        c.run()
        assertThat(sent).containsExactly(c.address to PushMessage.News("You have 1 new item", 1))
        c.notify()
        c.run()
        assertThat(sent.last()).isEqualTo(c.address to PushMessage.News("You have 2 new items", 2))
        assertThat(output.all).doesNotContain(c.address)
    }

    @Test
    fun `several notices of one moment are one message, unless more came since`() {
        val c = Connected().register().readAll()
        repeat(3) { c.notify() }
        val asks = c.asked()
        assertThat(asks).hasSize(3)
        asks.forEach { c.run(it) }
        assertThat(sent.map { it.second }).containsExactly(PushMessage.News("You have 3 new items", 3))
        // A longer transaction asked at the same moment, and its item shows only now.
        clients.clients = emptyMap()
        c.notify()
        clients.clients = mapOf(PushPlatform.ANDROID to Google())
        c.run(asks.first())
        assertThat(sent.last().second).isEqualTo(PushMessage.News("You have 4 new items", 4))
    }

    @Test
    fun `nothing is asked for without a phone, a key, the person's yes or the organisation's`() {
        val c = Connected()
        c.notify()
        assertThat(c.asked()).describedAs("no address").isEmpty()
        c.register()
        clients.clients = emptyMap()
        c.notify()
        assertThat(c.asked()).describedAs("no key").isEmpty()
        clients.clients = mapOf(PushPlatform.ANDROID to Google())

        assertThat(c.prefer(false)).hasStatusOk()
        c.notify()
        assertThat(c.asked()).describedAs("switched off by the person").isEmpty()
        c.notify(NotificationKind.PASSWORD_CHANGED)
        assertThat(c.asked()).describedAs("security notices cannot be switched off").hasSize(1)
        assertThat(c.prefer(true)).hasStatusOk()

        transactions.inTenant(tenant.id) { ActorContext.asSystem("test") { settings.put(PushTargets.SETTING, PushTargets.OFF) } }
        c.notify()
        assertThat(c.asked()).describedAs("switched off by the organisation").hasSize(1)
        c.run()
        assertThat(sent).describedAs("asked for before it was switched off").isEmpty()
        assertThat(c.phone.get(DEVICE)).bodyJson().extractingPath("$.pushAvailable").isEqualTo(false)
    }

    @Test
    fun `a change that is rolled back tells nobody, and what was read meanwhile is no news`() {
        val c = Connected().register()
        assertThatThrownBy {
            transactions.inTenant(tenant.id) {
                ActorContext.asSystem("test") { notifications.notify(c.account.recipient(), NotificationKind.TASK_ASSIGNED, SECRETS) }
                error("the change failed")
            }
        }.hasMessage("the change failed")
        assertThat(c.asked()).isEmpty()
        c.notify()
        c.readAll()
        c.run()
        assertThat(sent).isEmpty()
    }

    @Test
    fun `many recipients at once are each told on their own phones`() {
        val first = Connected().register()
        val second = Connected().register()
        val without = accounts.anActiveUser(transactions, tenant, PASSWORD)
        transactions.inTenant(tenant.id) {
            ActorContext.asSystem("test") {
                notifications.notifyAll(
                    listOf(first.account, second.account, without).map {
                        NotificationRequest(it.recipient(), NotificationKind.TASK_ASSIGNED, SECRETS)
                    },
                )
            }
        }
        listOf(first, second).forEach { it.run() }
        assertThat(sent.map { it.first }).containsExactly(first.address, second.address)
    }

    @Test
    fun `a message that did not go is tried again, and an address that leads nowhere is deleted`() {
        val c = Connected().register()
        c.notify()
        answer = PushAnswer.Later("UNAVAILABLE")
        assertThatThrownBy { c.run() }.isInstanceOf(TransientPushFailure::class.java)
        assertThat(sent).hasSize(1)
        answer = PushAnswer.Accepted
        c.run()
        assertThat(sent).describedAs("the retry has its turn").hasSize(2)

        c.notify()
        answer = PushAnswer.Refused("PERMISSION_DENIED")
        c.run()
        assertThat(c.addresses()).describedAs("our own mistake costs nobody their address").isEqualTo(1)
        c.notify()
        answer = PushAnswer.Gone("UNREGISTERED")
        c.run()
        assertThat(c.addresses()).isZero()
    }

    @Test
    fun `an address moves to the phone that registers it last, and belongs to one organisation`() {
        val first = Connected().register()
        val second = Connected().register(first.address)
        assertThat(first.addresses()).isZero()
        assertThat(second.addresses()).isEqualTo(1)
        val other = registry.aTestTenant(transactions, settings, "push-other", mfaRequired = false)
        val elsewhere = Connected(other).register(first.address)
        assertThat(second.addresses()).isEqualTo(1)
        assertThat(elsewhere.addresses()).isEqualTo(1)
    }

    @Test
    fun `a removed phone is told once to ask its server, and its address is then gone`() {
        val c = Connected().register()
        c.notify()
        val news = c.asked().single()
        assertThat(mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/me/app-devices/${c.id}", c.session)).hasStatus(HttpStatus.NO_CONTENT)
        val check = c.asked().single { it != news }

        answer = PushAnswer.Later("UNAVAILABLE")
        assertThatThrownBy { c.run(check) }.isInstanceOf(TransientPushFailure::class.java)
        assertThat(c.addresses()).describedAs("kept for the next attempt").isEqualTo(1)
        answer = PushAnswer.Accepted
        c.run(check)
        assertThat(c.addresses()).isZero()
        c.run(news)
        assertThat(sent.map { it.second }).containsExactly(PushMessage.Check, PushMessage.Check)
        c.notify()
        assertThat(c.asked()).describedAs("no news to a removed phone").hasSize(2)
    }

    @Test
    fun `after the last attempt a removed phone's address is deleted too`() {
        val c = Connected().register()
        assertThat(c.phone.call(HttpMethod.DELETE, DEVICE)).hasStatus(HttpStatus.NO_CONTENT)
        answer = PushAnswer.Later("UNAVAILABLE")
        c.run(last = true)
        assertThat(c.addresses()).isZero()
    }

    @Test
    fun `a removed phone's address does not outlive the key it was used with`() {
        val c = Connected().register()
        assertThat(c.phone.call(HttpMethod.DELETE, DEVICE)).hasStatus(HttpStatus.NO_CONTENT)
        clients.clients = emptyMap()
        c.run()
        assertThat(sent).isEmpty()
        assertThat(c.addresses()).isZero()
    }

    @Test
    fun `only an address is registered, only by a phone, and the person may take it back`() {
        val c = Connected()
        listOf("", "../3/device/other", "a b", "a\\nb", "x".repeat(513)).forEach { assertThat(c.put(it)).hasStatus(HttpStatus.BAD_REQUEST) }
        assertThat(mvc.sendJson(HttpMethod.PUT, tenant, PUSH, c.session, """{"address":"fid-1"}""")).hasStatus(HttpStatus.CONFLICT)
        assertThat(mvc.sendJson(HttpMethod.GET, tenant, PREFERENCES, c.session).response.contentAsString).doesNotContain("PUSH")
        c.register()
        assertThat(c.phone.get(DEVICE)).bodyJson().extractingPath("$.pushAvailable").isEqualTo(true)
        assertThat(mvc.sendJson(HttpMethod.GET, tenant, PREFERENCES, c.session).response.contentAsString).contains("PUSH")
        assertThat(c.phone.call(HttpMethod.DELETE, PUSH)).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(c.addresses()).isZero()
    }

    private companion object {
        val PASSWORD = aPassword()
        const val DEVICE = "/api/v1/app/device"
        const val PUSH = "/api/v1/app/device/push"
        const val PREFERENCES = "/api/v1/me/notification-preferences"
        val SECRETS = mapOf("reference" to "HR/2026/0001", "organisation" to "Bank")
    }
}
