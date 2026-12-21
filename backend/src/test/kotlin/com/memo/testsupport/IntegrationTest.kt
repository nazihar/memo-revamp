package com.memo.testsupport

import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource

/**
 * Full application against a real PostgreSQL (Testcontainers), connected as the non-owner application role.
 * Optional integrations (storage, ONLYOFFICE, ClamAV, SMTP) are not configured, so they report DISABLED unless a test
 * registers them.
 *
 * (Suppression: an abstract base with only a companion is not a utility class.)
 */
@Suppress("UtilityClassWithPublicConstructor")
@SpringBootTest
@AutoConfigureMockMvc
@ExtendWith(TestActorExtension::class)
abstract class IntegrationTest {
    companion object {
        private val bookSpool: java.nio.file.Path =
            java.nio.file.Files
                .createTempDirectory("memo-book-test-")

        @JvmStatic
        @DynamicPropertySource
        fun databaseProperties(registry: DynamicPropertyRegistry) {
            TestDatabase.properties().forEach { (key, value) -> registry.add(key) { value } }
            // Jobs scheduled "now" run within a poll; keep that short so job tests wait on conditions, not intervals.
            registry.add("db-scheduler.polling-interval") { "500ms" }
            // Tests create memos by SQL without search rows: the search backfill sweep would index them all in the background.
            registry.add("memo.search.backfill-sweep") { "false" }
            // Tests run the dated holder day themselves on a moved clock; the sweep would move their tasks in the background.
            registry.add("memo.workflow.holder-sweep") { "false" }
            // Every published agenda would plan board books in the background (E01); the book tests plan by hand.
            registry.add("memo.book.planning") { "false" }
            // ... and compile them in the background; the compile tests run them by hand or turn the job on themselves.
            registry.add("memo.book.compiling") { "false" }
            // ... and make their readers' copies (E02); the copy tests issue and run them by hand.
            registry.add("memo.book.copying") { "false" }
            // ... and prepare copies with notes (E04 T4); the export tests run the job by hand or turn it on themselves.
            registry.add("memo.book.exporting") { "false" }
            // Test JVMs share java.io.tmpdir: each gets its own book spool, so one start-up sweep never removes another's run.
            registry.add("memo.book.spool-dir") { bookSpool.toString() }
        }
    }
}
