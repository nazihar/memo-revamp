package com.memo.live

import com.memo.common.cache.PgNotificationListener
import com.memo.common.cache.TenantCaches
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantTransactions
import com.memo.identity.MfaSeeding
import com.memo.identity.SessionKeys
import com.memo.identity.UserAccounts
import com.memo.live.internal.LiveChannel
import com.memo.live.internal.LiveHub
import com.memo.live.internal.LiveOwner
import com.memo.live.internal.LiveProperties
import com.memo.live.internal.LiveSession
import com.memo.live.internal.LiveSink
import com.memo.tenancy.TenantLifecycle
import com.memo.tenancy.TenantRegistry
import com.memo.tenancy.TenantSettings
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.LiveServerTest
import com.memo.testsupport.SseClient
import com.memo.testsupport.SseEvent
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.TestTenant
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.adminSession
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.postJson
import com.memo.testsupport.sendJson
import com.memo.testsupport.sessionCookie
import com.memo.testsupport.sessionIdOf
import com.memo.testsupport.signIn
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.web.server.LocalServerPort
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * A stream dies with its session on every node (E07 T3, ADR-0079, threat S2): node A is the application on a real server,
 * node B a second hub with its own listener on the same database (as [LiveTwoNodesIT]). Ending a session on A, in any of
 * the ways it ends, closes its streams on A and B with `bye SESSION_ENDED` within 2 s, and the reconnect gets 401
 * `session-ended`; the user's other sessions keep theirs.
 */
class LiveSessionEndIT : LiveServerTest() {
    @LocalServerPort var port: Int = 0

    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var settings: TenantSettings

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var accounts: UserAccounts

    @Autowired lateinit var mfaSeeding: MfaSeeding

    @Autowired lateinit var lifecycle: TenantLifecycle

    @Autowired internal lateinit var hub: LiveHub

    private val tenant: TestTenant by lazy { registry.aTestTenant(transactions, settings, "live-end", mfaRequired = false) }

    /** A stream's frames on node B as written. */
    private class Frames : LiveSink {
        val written = LinkedBlockingQueue<String>()

        @Volatile var completed = false

        override fun write(text: String) {
            written += text
        }

        override fun complete() {
            completed = true
        }

        /** The next frame that is not a heartbeat, within [timeout]. */
        fun next(timeout: Duration): String? {
            val until = System.nanoTime() + timeout.toNanos()
            while (true) {
                val frame = written.poll(until - System.nanoTime(), TimeUnit.NANOSECONDS) ?: return null
                if (!frame.startsWith("event: heartbeat")) return frame
            }
        }
    }

    private val meters = SimpleMeterRegistry()
    private val hubB = LiveHub(LiveProperties(heartbeat = Duration.ofSeconds(1)), meters)
    private lateinit var listenerB: PgNotificationListener

    @BeforeEach
    fun startNodeB() {
        hubB.start()
        listenerB =
            PgNotificationListener(
                TenantCaches(),
                meters,
                TestDatabase.jdbcUrl,
                "memo_app",
                TestDatabase.appPassword,
                enabled = true,
                applicationName = "live-node-b-sessions",
                handlers = listOf(LiveChannel(hubB, meters)),
            )
        listenerB.start()
        await().atMost(Duration.ofSeconds(10)).until { listenerB.isConnected }
    }

    @AfterEach
    fun stopNodeB() {
        listenerB.stop()
        if (hubB.isRunning) hubB.stop()
        await().atMost(Duration.ofSeconds(15)).until { hub.size == 0 }
    }

    private data class Person(
        val id: UUID,
        val email: String,
        val password: String,
    )

    private fun aPerson(t: TestTenant = tenant): Person {
        val password = aPassword()
        val user = accounts.anActiveUser(transactions, t, password)
        return Person(user.id.value, user.email, password)
    }

    private fun signIn(
        person: Person,
        t: TestTenant = tenant,
    ): Cookie = mvc.signIn(t, person.email, person.password)

    /** A stream on node A, read through a real socket. Its session's internal topic is never named to the browser. */
    private fun openOnA(
        session: Cookie,
        t: TestTenant = tenant,
    ) = SseClient(port, "${t.slug}.localhost", session).also {
        assertThat(it.expect("hello").data).contains("\"topics\":[\"user\"]").doesNotContain("session")
    }

    /** The session's key as the identity module derives it: from its primary id. */
    private fun keyOf(session: Cookie): UUID =
        AppRoleJdbc.connect { c ->
            c.prepareStatement("select primary_id from identity_http_session where session_id = ?").use {
                it.setString(1, sessionIdOf(session))
                it.executeQuery().use { rs ->
                    check(rs.next()) { "no such session" }
                    SessionKeys.of(rs.getString(1))
                }
            }
        }

    /** A stream of [person]'s [session] on node B. */
    private fun openOnB(
        person: Person,
        session: Cookie,
        t: TestTenant = tenant,
    ): Frames {
        val frames = Frames()
        hubB.open(LiveOwner(t.id, person.id), listOf(LiveTopic.user(person.id)), LiveSession(keyOf(session), Duration.ofHours(1))) {
            frames
        }
        assertThat(frames.next(Duration.ofSeconds(5))).contains("event: hello")
        return frames
    }

    /** `bye SESSION_ENDED` within 2 s (after the user's own bell, if the change notified them), then the response ends. */
    private fun assertEndedOnA(stream: SseClient) {
        val until = System.nanoTime() + Duration.ofSeconds(2).toNanos()
        var event = stream.next(Duration.ofSeconds(2))
        while (event?.name == "heartbeat" || event?.name == "user.notifications") {
            event = stream.next(Duration.ofNanos((until - System.nanoTime()).coerceAtLeast(0)))
        }
        assertThat(event?.name).isEqualTo("bye")
        assertThat(event!!.data).contains("\"reason\":\"SESSION_ENDED\"")
        assertThat(stream.next(Duration.ofSeconds(2))).describedAs("the response ends").isEqualTo(SseEvent.END)
    }

    private fun assertEndedOnB(frames: Frames) {
        assertThat(frames.next(Duration.ofSeconds(2))).startsWith("event: bye\n").contains("\"reason\":\"SESSION_ENDED\"")
        await().atMost(Duration.ofSeconds(2)).until { frames.completed }
    }

    private fun assertReconnectRefused(
        session: Cookie,
        t: TestTenant = tenant,
    ) = SseClient(port, "${t.slug}.localhost", session).use { again ->
        assertThat(again.status).isEqualTo(401)
        assertThat(again.body).contains("urn:memo:problem:session-ended", "\"reason\":\"SESSION_ENDED\"")
    }

    @Test
    fun `signing out on node A ends that session's streams on both nodes within 2 s, and the reconnect gets session-ended`() {
        val person = aPerson()
        val mine = signIn(person)
        val other = signIn(person)
        openOnA(mine).use { a ->
            openOnA(other).use { otherA ->
                val b = openOnB(person, mine)
                val otherB = openOnB(person, other)

                assertThat(mvc.postJson(tenant, "/api/v1/auth/logout", mine)).hasStatus(HttpStatus.NO_CONTENT)

                assertEndedOnA(a)
                assertEndedOnB(b)
                assertThat(otherA.drain(Duration.ofMillis(300))).describedAs("the other session's stream on A").isEmpty()
                assertThat(otherB.next(Duration.ofMillis(300))).describedAs("the other session's stream on B").isNull()
                assertReconnectRefused(mine)
            }
        }
    }

    /**
     * The race T3 left (E07 T4): the stream read its session, then the session ended and its `session.ended` was routed
     * before the stream was registered. The hub asks again once registered, and the stream ends at once instead of living
     * out its lifetime; without that second look it would stay open.
     */
    @Test
    fun `a session that ends while its stream is opening ends that stream at once`() {
        val person = aPerson()
        val session = signIn(person)
        val key = keyOf(session)
        // A stream already on B under the session tells when B has heard the session end.
        val heard = openOnB(person, session)
        assertThat(mvc.postJson(tenant, "/api/v1/auth/logout", session)).hasStatus(HttpStatus.NO_CONTENT)
        assertEndedOnB(heard)

        val alive = { sessionExists(session) }
        val late = Frames()
        hubB.open(LiveOwner(tenant.id, person.id), listOf(LiveTopic.user(person.id)), LiveSession(key, Duration.ofHours(1)), alive) {
            late
        }
        assertThat(late.next(Duration.ofSeconds(2))).contains("event: hello")
        assertEndedOnB(late)

        val unchecked = Frames()
        hubB.open(LiveOwner(tenant.id, person.id), listOf(LiveTopic.user(person.id)), LiveSession(key, Duration.ofHours(1))) {
            unchecked
        }
        assertThat(unchecked.next(Duration.ofSeconds(2))).contains("event: hello")
        assertThat(unchecked.next(Duration.ofMillis(1500))).describedAs("without the second look").isNull()
        assertThat(unchecked.completed).isFalse()
    }

    private fun sessionExists(session: Cookie): Boolean =
        AppRoleJdbc.connect { c ->
            c.prepareStatement("select 1 from identity_http_session where session_id = ?").use {
                it.setString(1, sessionIdOf(session))
                it.executeQuery().use { rs -> rs.next() }
            }
        }

    @Test
    fun `a stream opened before a step-up ends with the session, whose id changed meanwhile`() {
        val person = aPerson()
        val before = signIn(person)
        openOnA(before).use { a ->
            val after =
                requireNotNull(
                    mvc.postJson(tenant, "/api/v1/auth/step-up", before, """{"password":"${person.password}"}""").sessionCookie(before),
                )
            assertThat(sessionIdOf(after)).describedAs("the step-up changed the session id").isNotEqualTo(sessionIdOf(before))

            assertThat(mvc.postJson(tenant, "/api/v1/auth/logout", after)).hasStatus(HttpStatus.NO_CONTENT)

            assertEndedOnA(a)
        }
    }

    @Test
    fun `ending another session from My security ends only that session's streams`() {
        val person = aPerson()
        val mine = signIn(person)
        val other = signIn(person)
        openOnA(mine).use { a ->
            val otherB = openOnB(person, other)
            val list =
                mvc
                    .get()
                    .uri("/api/v1/me/sessions")
                    .with(onHost(tenant.slug))
                    .cookie(mine)
                    .exchange()
            val handle = Regex("\"id\":\"([^\"]+)\",\"current\":false").find(list.response.contentAsString)!!.groupValues[1]

            assertThat(mvc.sendJson(HttpMethod.DELETE, tenant, "/api/v1/me/sessions/$handle", mine)).hasStatus(HttpStatus.NO_CONTENT)

            assertEndedOnB(otherB)
            assertThat(a.drain(Duration.ofMillis(300))).describedAs("this session's stream").isEmpty()
        }
    }

    @Test
    fun `a password change ends the other sessions' streams and keeps this one's`() {
        val person = aPerson()
        val mine = signIn(person)
        val other = signIn(person)
        openOnA(mine).use { a ->
            openOnA(other).use { otherA ->
                val changed =
                    mvc.sendJson(
                        HttpMethod.PUT,
                        tenant,
                        "/api/v1/me/password",
                        mine,
                        """{"currentPassword":"${person.password}","newPassword":"${aPassword()}"}""",
                    )
                assertThat(changed).hasStatus(HttpStatus.NO_CONTENT)

                // The "password changed" notice reaches the user's bell too, on both streams, before the other one ends.
                assertEndedOnA(otherA)
                assertThat(
                    a.drain(Duration.ofMillis(300)).map { it.name },
                ).describedAs("this session's stream").containsExactly("user.notifications")
            }
        }
    }

    @Test
    fun `an administrator signing a user out everywhere ends every stream of theirs`() {
        val admin = mvc.adminSession(tenant, accounts, transactions, mfaSeeding)
        val person = aPerson()
        val first = signIn(person)
        val second = signIn(person)
        openOnA(first).use { a ->
            val b = openOnB(person, second)

            assertThat(mvc.postJson(tenant, "/api/v1/admin/users/${person.id}/sessions/revoke", admin)).hasStatus(HttpStatus.NO_CONTENT)

            assertEndedOnA(a)
            assertEndedOnB(b)
            assertReconnectRefused(first)
        }
    }

    @Test
    fun `suspending the organisation ends every stream of its users on every node`() {
        val suspended = registry.aTestTenant(transactions, settings, "live-susp", mfaRequired = false)
        val person = aPerson(suspended)
        val session = signIn(person, suspended)
        openOnA(session, suspended).use { a ->
            val b = openOnB(person, session, suspended)

            ActorContext.asSystem("test") {
                lifecycle.suspend(suspended.id, requireNotNull(registry.summary(suspended.id)).version)
            }

            assertEndedOnA(a)
            assertEndedOnB(b)
        }
    }

    @Test
    fun `a session past its absolute limit is refused at reconnect, and one reaching it ends its stream`() {
        val person = aPerson()
        val expired = signIn(person)
        expiresAt(expired, Instant.parse("2000-01-01T00:00:00Z"))
        assertReconnectRefused(expired)

        val ending = signIn(person)
        expiresAt(ending, Instant.now().plusSeconds(2))
        openOnA(ending).use { a ->
            val bye = a.expect("bye", Duration.ofSeconds(5))
            assertThat(bye.data).contains("\"reason\":\"SESSION_ENDED\"")
            assertThat(a.next(Duration.ofSeconds(2))).isEqualTo(SseEvent.END)
        }
        assertReconnectRefused(ending)
    }

    /** The polling equivalent (design E07 §3): a tab that reconnects every ~5 minutes touches its session as often. */
    @Test
    fun `a stream held open moves the session's last access only when it opens`() {
        val session = signIn(aPerson())
        openOnA(session).use { a ->
            // The open's request has ended (and saved the session) by the first heartbeat.
            a.expect("heartbeat", Duration.ofSeconds(2))
            val opened = lastAccess(session)
            repeat(3) { a.expect("heartbeat", Duration.ofSeconds(2)) }
            assertThat(lastAccess(session)).describedAs("three heartbeats later").isEqualTo(opened)
            openOnA(session).use { again ->
                again.expect("heartbeat", Duration.ofSeconds(2))
                assertThat(lastAccess(session)).describedAs("at the next open").isGreaterThan(opened)
            }
        }
    }

    private fun lastAccess(session: Cookie): Long =
        AppRoleJdbc.connect { c ->
            c.prepareStatement("select last_access_time from identity_http_session where session_id = ?").use {
                it.setString(1, sessionIdOf(session))
                it.executeQuery().use { rs ->
                    check(rs.next()) { "no such session" }
                    rs.getLong(1)
                }
            }
        }

    /** Moves the session's absolute end (fixed at sign-in) to [at], as `SessionEndedIT` does. */
    private fun expiresAt(
        session: Cookie,
        at: Instant,
    ) = AppRoleJdbc.connect { c ->
        c
            .prepareStatement(
                """
                update identity_http_session_attributes
                set attribute_bytes = convert_to(jsonb_set(convert_from(attribute_bytes, 'UTF8')::jsonb, '{expiresAt}', to_jsonb(?::text))::text, 'UTF8')
                where attribute_name = 'memo.principal'
                  and session_primary_id = (select primary_id from identity_http_session where session_id = ?)
                """,
            ).use {
                it.setString(1, at.toString())
                it.setString(2, sessionIdOf(session))
                check(it.executeUpdate() == 1) { "no such session" }
            }
    }
}
