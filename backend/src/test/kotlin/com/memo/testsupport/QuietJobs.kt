package com.memo.testsupport

import org.springframework.test.context.DynamicPropertyRegistry

/**
 * Turns off the background work that tests run by hand, in every test context: contexts in one JVM share the scheduler
 * table, so a context that left a job on would run another test's work with its own setup. A context with no object
 * storage took `AnnotationExportIT`'s job that way and failed it (nightly, 2026-12-24). Every `@SpringBootTest` calls it.
 */
object QuietJobs {
    fun register(registry: DynamicPropertyRegistry) {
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
        // Messages to phones: the push test asks for them and sends them by hand.
        registry.add("memo.push.sending") { "false" }
    }
}
