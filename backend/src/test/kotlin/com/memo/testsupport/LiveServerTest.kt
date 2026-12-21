package com.memo.testsupport

import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

/**
 * The live channel on a real server (E07 T1, T3): a socket client ([SseClient]) reads streams as a browser would. Short
 * heartbeat, lifetime and caps keep each case to seconds (the defaults are `LiveProperties`'). One context for every live
 * test that needs a real server, so they share it.
 *
 * (Suppression: an abstract base with only a companion is not a utility class.)
 */
@Suppress("UtilityClassWithPublicConstructor")
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = [
        "memo.live.heartbeat=1s",
        "memo.live.lifetime=8s",
        "memo.live.lifetime-jitter=500ms",
        "memo.live.max-streams=8",
        "memo.live.max-streams-per-user=3",
        "memo.cache.listener.name=live-it-listener",
        "db-scheduler.polling-interval=500ms",
        "memo.search.backfill-sweep=false",
        "memo.workflow.holder-sweep=false",
    ],
)
@AutoConfigureMockMvc
@ExtendWith(TestActorExtension::class, OutputCaptureExtension::class)
abstract class LiveServerTest {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun databaseProperties(registry: DynamicPropertyRegistry) {
            TestDatabase.properties().forEach { (key, value) -> registry.add(key) { value } }
        }
    }
}
