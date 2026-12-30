package com.memo.testsupport

import com.github.kagkarlsson.scheduler.Scheduler
import jakarta.annotation.PreDestroy
import org.springframework.beans.factory.ObjectProvider
import org.springframework.stereotype.Component
import java.util.concurrent.CopyOnWriteArrayList

/**
 * For a test whose job must run in its own context. Test contexts in one JVM share the scheduler table, and every one of
 * them polls it. A context with that job switched off puts the run back, but when it polls a few milliseconds before the
 * test's own it takes the run again nearly every time (15 and 23 turns in a row, measured 2026-12-30), and the test waits
 * in vain. So the other contexts' schedulers pause meanwhile.
 */
@Component
class OwnScheduler(
    private val scheduler: ObjectProvider<Scheduler>,
) {
    init {
        ALL += this
    }

    @PreDestroy
    fun leave() {
        ALL -= this
    }

    /** Runs [block] while no other context's scheduler takes a job. */
    fun <T> alone(block: () -> T): T {
        val others = ALL.filter { it !== this }.mapNotNull { it.scheduler.ifAvailable }
        others.forEach { it.pause() }
        return try {
            block()
        } finally {
            others.forEach { it.resume() }
        }
    }

    private companion object {
        val ALL = CopyOnWriteArrayList<OwnScheduler>()
    }
}
