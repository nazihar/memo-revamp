package com.memo.live

import com.memo.common.cache.PgNotificationListener
import com.memo.common.cache.TenantCaches
import com.memo.common.tenant.TenantId
import com.memo.common.tenant.TenantTransactions
import com.memo.live.internal.LiveChannel
import com.memo.live.internal.LiveHub
import com.memo.live.internal.LiveOwner
import com.memo.live.internal.LiveProperties
import com.memo.live.internal.LiveSink
import com.memo.tenancy.TenantRegistry
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.TestDatabase
import com.memo.testsupport.aTenant
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.assertj.core.api.Assertions.assertThat
import org.awaitility.Awaitility.await
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Duration
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/**
 * Real-time updates across nodes (the Phase 5 special test, E07 T1): node A is the application, node B a second hub with
 * its own listener connection on the same database, as CacheInvalidationIT does for the caches. A hint committed on A
 * reaches B's stream; B's lost listener resyncs B's streams; B's shutdown says `bye`; a forged payload reaches nobody.
 */
class LiveTwoNodesIT : IntegrationTest() {
    @Autowired lateinit var registry: TenantRegistry

    @Autowired lateinit var transactions: TenantTransactions

    @Autowired lateinit var live: Live

    /** A stream's frames as written, the opening included. */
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
        fun next(timeout: Duration = Duration.ofSeconds(5)): String? {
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
                applicationName = "live-node-b",
                handlers = listOf(LiveChannel(hubB, meters)),
            )
        listenerB.start()
        await().atMost(Duration.ofSeconds(10)).until { listenerB.isConnected }
    }

    @AfterEach
    fun stopNodeB() {
        listenerB.stop()
        if (hubB.isRunning) hubB.stop()
    }

    private fun streamOnB(
        tenant: TenantId,
        user: UUID,
    ): Frames {
        val frames = Frames()
        hubB.open(LiveOwner(tenant, user), listOf(LiveTopic.user(user))) { frames }
        assertThat(frames.next()).contains("event: hello")
        return frames
    }

    @Test
    fun `a hint committed on node A reaches node B's stream within a second`() {
        val tenant = registry.aTenant("live-2n")
        val user = UUID.randomUUID()
        val frames = streamOnB(tenant, user)
        val committed = System.nanoTime()
        transactions.inTenant(tenant) { live.publish(LiveMessage(tenant, LiveTopic.user(user), LiveKind.USER_NOTIFICATIONS)) }
        assertThat(frames.next(Duration.ofSeconds(1))).isEqualTo("event: user.notifications\ndata: {}\n\n")
        assertThat(Duration.ofNanos(System.nanoTime() - committed)).isLessThan(Duration.ofSeconds(1))
    }

    @Test
    fun `killing node B's listener resyncs node B's streams`() {
        val frames = streamOnB(registry.aTenant("live-2n-kill"), UUID.randomUUID())
        val connects = listenerB.connects
        AppRoleJdbc.connect { c ->
            c.createStatement().use {
                it.execute("select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'live-node-b'")
            }
        }
        await().atMost(Duration.ofSeconds(15)).until { listenerB.connects > connects }
        assertThat(frames.next(Duration.ofSeconds(5))).isEqualTo("event: resync\ndata: {}\n\n")
    }

    @Test
    fun `stopping node B says bye with a spread retry, and refuses new streams`() {
        val frames = streamOnB(registry.aTenant("live-2n-stop"), UUID.randomUUID())
        hubB.stop()
        val bye = checkNotNull(frames.next())
        assertThat(bye).startsWith("event: bye\n").contains("\"reason\":\"SHUTDOWN\"")
        assertThat(
            Regex("\"retryMs\":(\\d+)")
                .find(bye)
                ?.groupValues
                ?.get(1)
                ?.toLong(),
        ).isBetween(1_000, 20_000)
        assertThat(frames.completed).isTrue()
        assertThat(hubB.size).isZero()
        assertThat(runCatching { streamOnB(TenantId(UUID.randomUUID()), UUID.randomUUID()) }.exceptionOrNull())
            .hasMessage("live streams full")
    }

    @Test
    fun `a forged or malformed payload reaches no stream and is counted`() {
        val tenant = registry.aTenant("live-2n-forged")
        val user = UUID.randomUUID()
        val frames = streamOnB(tenant, user)
        AppRoleJdbc.connect { c ->
            c.prepareStatement("select pg_notify('memo_live', p) from unnest(?) as p").use {
                it.setArray(
                    1,
                    c.createArrayOf(
                        "text",
                        arrayOf(
                            "v1|$tenant|user:$user|user.notifications|Board pack for item 5|",
                            "v1|$tenant|user:$user|meeting.votes||",
                            "{\"tenant\":\"$tenant\"}",
                        ),
                    ),
                )
                it.executeQuery().close()
            }
        }
        await().atMost(Duration.ofSeconds(5)).until { meters.find("memo.live.rejected").counters().sumOf { it.count() } >= 3.0 }
        assertThat(frames.next(Duration.ofMillis(300))).isNull()
    }
}
