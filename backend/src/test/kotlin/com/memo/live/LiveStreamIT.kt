package com.memo.live

import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.SessionKeys
import com.memo.identity.UserAccounts
import com.memo.live.internal.LiveController
import com.memo.live.internal.LiveHub
import com.memo.live.internal.LiveProblems
import com.memo.live.internal.LiveProperties
import com.memo.live.internal.LiveTopics
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Latency
import com.memo.testsupport.LiveServerTest
import com.memo.testsupport.SseClient
import com.memo.testsupport.SseEvent
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.assertj.MockMvcTester
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * The live channel end to end on a real server (E07 T1, ADR-0079): a socket client reads the stream as a browser would.
 * Short heartbeat, lifetime and caps ([LiveServerTest]) keep each case to seconds; the defaults are LiveProperties'.
 */
class LiveStreamIT : LiveServerTest() {
    @LocalServerPort var port: Int = 0

    @Autowired lateinit var sessionKeys: SessionKeys

    @Autowired lateinit var clock: Clock

    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var live: Live

    @Autowired internal lateinit var hub: LiveHub

    @Autowired lateinit var limiter: RateLimiter

    @Autowired internal lateinit var liveTopics: LiveTopics

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "live", mfaRequired = false) }

    private data class Person(
        val id: UUID,
        val session: Cookie,
    )

    private fun aPerson(t: TestTenant = tenant): Person {
        val password = aPassword()
        val user = accounts.anActiveUser(transactions, t, password)
        return Person(user.id.value, mvc.signIn(t, user.email, password))
    }

    /** Each case closes its streams; the server sees a closed socket at its next writes (a heartbeat a second here). */
    @AfterEach
    fun streamsGone() {
        await().atMost(Duration.ofSeconds(15)).until { hub.size == 0 }
    }

    private fun open(
        person: Person?,
        t: TestTenant = tenant,
    ) = SseClient(port, "${t.slug}.localhost", person?.session)

    private fun notifications(
        t: TestTenant,
        user: UUID,
    ) = LiveMessage(t.id, LiveTopic.user(user), LiveKind.USER_NOTIFICATIONS)

    @Test
    fun `a signed-in tab gets the padding, then hello, then a heartbeat each interval`() {
        open(aPerson()).use { stream ->
            assertThat(stream.status).isEqualTo(200)
            assertThat(stream.headers["content-type"]).startsWith("text/event-stream")
            assertThat(stream.headers["cache-control"]).isEqualTo("no-store")
            assertThat(stream.headers["x-accel-buffering"]).isEqualTo("no")
            assertThat(stream.headers).doesNotContainKey("access-control-allow-origin")
            val hello = stream.expect("hello")
            assertThat(stream.commentChars).describedAs("the padding came first").isGreaterThanOrEqualTo(2_048)
            assertThat(stream.retryMs).isBetween(2_000, 20_000)
            assertThat(hello.data).contains("\"topics\":[\"user\"]", "\"heartbeatMs\":1000", "\"lifetimeMs\":8000")
            stream.expect("heartbeat")
            val started = System.nanoTime()
            stream.expect("heartbeat")
            assertThat(Duration.ofNanos(System.nanoTime() - started)).isBetween(Duration.ofMillis(700), Duration.ofMillis(1_500))
        }
    }

    @Test
    fun `hello arrives within 100 ms (p95)`() {
        val person = aPerson()
        // 2 + 3 × 8 opens: under the open rate of 30 a minute.
        val p95 = Latency.p95(warmUp = 2, runs = 8) { open(person).use { it.expect("hello") } }
        assertThat(p95).isLessThanOrEqualTo(100)
    }

    @Test
    fun `a committed hint reaches the stream once, a rolled-back one never, and no payload is logged`(output: CapturedOutput) {
        val person = aPerson()
        open(person).use { stream ->
            stream.expect("hello")
            assertThatThrownBy {
                transactions.inTenant(tenant.id) {
                    live.publish(notifications(tenant, person.id))
                    error("roll back")
                }
            }.hasMessage("roll back")
            assertThat(stream.drain(Duration.ofMillis(600))).describedAs("after a rollback").isEmpty()
            val committed = System.nanoTime()
            transactions.inTenant(tenant.id) { live.publish(notifications(tenant, person.id)) }
            assertThat(stream.expect("user.notifications", Duration.ofSeconds(1)).data).isEqualTo("{}")
            assertThat(Duration.ofNanos(System.nanoTime() - committed)).isLessThan(Duration.ofSeconds(1))
            assertThat(stream.drain(Duration.ofMillis(400))).describedAs("once").isEmpty()
        }
        assertThat(output.all).describedAs("no payload in any log line").doesNotContain("v1|")
    }

    @Test
    fun `the same topic published under another tenant never arrives`() {
        val person = aPerson()
        val other = registry.aTestTenant(transactions, settings, "live-b", mfaRequired = false)
        open(person).use { stream ->
            stream.expect("hello")
            live.publish(notifications(other, person.id))
            live.publish(LiveMessage(tenant.id, LiveTopic.user(UUID.randomUUID()), LiveKind.USER_NOTIFICATIONS))
            assertThat(stream.drain(Duration.ofMillis(600))).describedAs("another tenant's, another user's").isEmpty()
            live.publish(notifications(tenant, person.id))
            stream.expect("user.notifications", Duration.ofSeconds(1))
        }
    }

    @Test
    fun `the node's cap answers 503 with Retry-After`() {
        val people = List(3) { aPerson() }
        val streams = (0 until 8).map { open(people[it % 3]).also { s -> s.expect("hello") } }
        try {
            open(aPerson()).use { refused ->
                assertThat(refused.status).isEqualTo(503)
                assertThat(refused.headers["retry-after"]?.toLong()).isBetween(1, 20)
                assertThat(refused.body).contains("\"status\":503")
            }
            // Before anything is read (E07 T5): a meeting nobody sees is not looked up, so the answer is still 503.
            SseClient(port, "${tenant.slug}.localhost", aPerson().session, "/api/v1/live?meeting=${UUID.randomUUID()}").use { refused ->
                assertThat(refused.status).isEqualTo(503)
            }
        } finally {
            streams.forEach { it.close() }
        }
    }

    @Test
    fun `the 31st open in a minute answers 429 with Retry-After`() {
        val person = aPerson()
        repeat(RateLimit.LIVE_OPEN_PER_USER.capacity.toInt()) { limiter.consume(RateLimit.LIVE_OPEN_PER_USER, "${tenant.id}:${person.id}") }
        open(person).use { refused ->
            assertThat(refused.status).isEqualTo(429)
            assertThat(refused.headers).containsKey("retry-after")
        }
    }

    @Test
    fun `a stream beyond the user's cap replaces their oldest`() {
        val person = aPerson()
        val streams = List(3) { open(person).also { it.expect("hello") } }
        try {
            open(person).use { newest ->
                newest.expect("hello")
                assertThat(streams[0].expect("bye").data).contains("\"reason\":\"REPLACED\"", "\"retryMs\":")
                assertThat(streams[0].next(Duration.ofSeconds(2))).describedAs("the response ends").isEqualTo(SseEvent.END)
                assertThat(streams[1].drain(Duration.ofMillis(300))).isEmpty()
            }
        } finally {
            streams.forEach { it.close() }
        }
    }

    @Test
    fun `a stream at its lifetime says bye and its response completes with nothing logged`(output: CapturedOutput) {
        open(aPerson()).use { stream ->
            stream.expect("hello")
            val bye = stream.expect("bye", Duration.ofSeconds(12))
            assertThat(bye.data).contains("\"reason\":\"LIFETIME\"")
            assertThat(
                Regex("\"retryMs\":(\\d+)")
                    .find(bye.data)
                    ?.groupValues
                    ?.get(1)
                    ?.toLong(),
            ).isBetween(250, 2_000)
            assertThat(stream.next(Duration.ofSeconds(2))).isEqualTo(SseEvent.END)
        }
        val problems = output.all.lines().filter { " ERROR " in it || "WARN" in it }
        // The live module's loggers (`com.memo.live.…`, `c.m.live.…` shortened), not any line with "live" in it: another
        // test's mail job warns from `MailDelivery` meanwhile.
        assertThat(problems.filter { ".live." in it || "async" in it.lowercase() }).isEmpty()
        // db-scheduler's "Unhandled exception ... during execution of task" lines are another context's tasks on the shared
        // scheduler table (search-chunks without object storage, say), not this stream's.
        assertThat(output.all.lines().filter { "Unhandled exception" in it && "during execution of task" !in it }).isEmpty()
    }

    @Test
    fun `a lost listener connection resyncs every stream`() {
        open(aPerson()).use { stream ->
            stream.expect("hello")
            AppRoleJdbc.connect { c ->
                c.createStatement().use {
                    it.execute("select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'live-it-listener'")
                }
            }
            stream.expect("resync", Duration.ofSeconds(15))
        }
    }

    @Test
    fun `no session, or a client that takes no event stream, is refused before any byte of it`() {
        open(null).use { refused ->
            assertThat(refused.status).isEqualTo(401)
            assertThat(refused.headers["content-type"]).startsWith("application/problem+json")
        }
        val json =
            mvc
                .get()
                .uri("/api/v1/live")
                .with(onHost(tenant.slug))
                .cookie(aPerson().session)
                .accept(MediaType.APPLICATION_JSON)
                .exchange()
        assertThat(json).describedAs("a JSON client gets no stream").hasStatus(406)
    }

    @Test
    fun `a wildcard Accept, or a request from another site, gets no stream`() {
        val session = aPerson().session
        val wildcard =
            mvc
                .get()
                .uri("/api/v1/live")
                .with(onHost(tenant.slug))
                .cookie(session)
                .accept(MediaType.ALL)
                .exchange()
        assertThat(wildcard).describedAs("a navigation's */* is not an event stream client").hasStatus(406)
        val crossSite =
            mvc
                .get()
                .uri("/api/v1/live")
                .with(onHost(tenant.slug))
                .cookie(session)
                .accept(MediaType.TEXT_EVENT_STREAM)
                .header("Sec-Fetch-Site", "cross-site")
                .exchange()
        assertThat(crossSite).describedAs("another site's request").hasStatus(403)
    }

    @Test
    fun `switched off, the stream answers 404`() {
        val off =
            MockMvcTester.create(
                MockMvcBuilders
                    .standaloneSetup(LiveController(hub, LiveProperties(enabled = false), limiter, liveTopics, sessionKeys, clock))
                    .setControllerAdvice(LiveProblems())
                    .build(),
            )
        assertThat(off.get().uri("/api/v1/live").exchange()).hasStatus(404)
    }
}
