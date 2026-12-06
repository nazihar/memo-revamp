package com.memo.testsupport

import org.junit.jupiter.api.extension.ExtensionContext
import org.junit.jupiter.api.extension.PreInterruptCallback
import org.junit.jupiter.api.extension.PreInterruptContext

/**
 * When a test or lifecycle method reaches its timeout (junit-platform.properties), before JUnit interrupts its thread:
 * writes a [StallDump] naming the method, then cancels the database statements that have run for over a minute
 * ([TestDatabase.cancelLongStatements]). A thread waiting on PostgreSQL's socket ignores the interrupt, so without the
 * cancel a runaway statement would still hold the suite; with it the method returns with the statement's error, JUnit
 * fails it as timed out, and the suite goes on. Registered through Jupiter's extension service file (autodetection is
 * limited to this class).
 */
class TimeoutDump : PreInterruptCallback {
    override fun beforeThreadInterrupt(
        preInterruptContext: PreInterruptContext,
        extensionContext: ExtensionContext,
    ) {
        val thread = preInterruptContext.threadToInterrupt
        val file = StallDump.write("timeout", "Timed out: ${extensionContext.uniqueId}, thread \"${thread.name}\"")
        val cancelled = runCatching { TestDatabase.cancelLongStatements() }.getOrElse { emptyList() }
        System.err.println(
            "TimeoutDump: ${extensionContext.displayName} timed out; thread dump in ${file?.toAbsolutePath()}; " +
                "statements cancelled (pids): $cancelled",
        )
    }
}
