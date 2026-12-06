package com.memo.testsupport

import java.lang.management.ManagementFactory
import java.nio.file.Files
import java.nio.file.Path
import java.time.Instant

/**
 * The evidence of a stalled or timed-out test (StallWatchdog, TimeoutDump): a header naming it, what the shared database
 * is doing, and every thread's full stack, written to `build/test-stalls/`. CI uploads that folder when the backend job
 * fails or reaches its time limit.
 */
object StallDump {
    /** Writes [header] and the dump to `build/test-stalls/<prefix>-<epoch ms>.txt`; null when it could not be written. */
    fun write(
        prefix: String,
        header: String,
    ): Path? {
        val text =
            buildString {
                appendLine(header)
                appendLine()
                appendLine("Database activity:")
                append(runCatching { TestDatabase.activity() }.getOrElse { "  (not read: ${it.javaClass.simpleName}: ${it.message})\n" })
                appendLine()
                // Every frame: ThreadInfo.toString() stops at eight, above the call that is waiting.
                ManagementFactory.getThreadMXBean().dumpAllThreads(true, true).forEach { thread ->
                    appendLine("\"${thread.threadName}\" ${thread.threadState}${thread.lockName?.let { " on $it" }.orEmpty()}")
                    thread.stackTrace.forEach { frame -> appendLine("    at $frame") }
                    appendLine()
                }
            }
        return runCatching {
            val dir = Path.of("build", "test-stalls").also(Files::createDirectories)
            dir.resolve("$prefix-${Instant.now().toEpochMilli()}.txt").also { Files.writeString(it, text) }
        }.getOrNull()
    }
}
