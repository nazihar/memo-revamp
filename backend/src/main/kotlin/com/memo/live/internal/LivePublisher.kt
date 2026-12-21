package com.memo.live.internal

import com.memo.live.Live
import com.memo.live.LiveMessage
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Timer
import org.jooq.DSLContext
import org.slf4j.LoggerFactory
import org.springframework.context.SmartLifecycle
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Duration
import java.util.concurrent.atomic.AtomicReference
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/** Sends payloads on the live channel; the database in the app, a list in tests. */
internal interface LiveNotifier {
    /** `pg_notify('memo_live', p)` for each of [payloads], in one short transaction of its own. */
    fun send(payloads: List<String>)

    /** `pg_notification_queue_usage()`: how full the server's notification queue is, 0 to 1 (threat model D4). */
    fun queueUsage(): Double
}

/**
 * The database side of [LiveNotifier]. It runs outside any transaction and tenant: `pg_notify` touches no table, as
 * `CacheInvalidation` does without a transaction (design E07 §6). Each call is one statement, so one short transaction.
 */
@Component
internal class PgLiveNotifier(
    private val dsl: DSLContext,
) : LiveNotifier {
    override fun send(payloads: List<String>) {
        dsl.connection { c ->
            c.prepareStatement("select pg_notify(?, p) from unnest(?) as p").use { statement ->
                statement.setString(1, LiveChannel.CHANNEL)
                statement.setArray(2, c.createArrayOf("text", payloads.toTypedArray()))
                statement.executeQuery().close()
            }
        }
    }

    override fun queueUsage(): Double = (dsl.fetchValue("select pg_notification_queue_usage()") as Number).toDouble()
}

/**
 * [Live] on this node (ADR-0079, design E07 §8): hints are queued after commit and sent every [LiveProperties.flushInterval]
 * by one thread, identical ones folded, at most [BATCH] to a statement. A failed send is logged and counted, then dropped,
 * never retried: hints are idempotent and the clients' safety refetch covers a lost one. Above [CAPACITY] waiting hints the
 * oldest are dropped and counted.
 */
@Component
internal class LivePublisher(
    private val notifier: LiveNotifier,
    private val properties: LiveProperties,
    meters: MeterRegistry,
) : Live,
    SmartLifecycle {
    private val log = LoggerFactory.getLogger(javaClass)
    private val lock = ReentrantLock()
    private val waiting = ArrayDeque<String>()
    private val usage = AtomicReference(0.0)
    private val sent = meters.counter("memo.live.published", "outcome", "sent")
    private val folded = meters.counter("memo.live.published", "outcome", "folded")
    private val dropped = meters.counter("memo.live.published", "outcome", "dropped")
    private val failed = meters.counter("memo.live.published", "outcome", "failed")
    private val flushTime = Timer.builder("memo.live.flush").register(meters)

    @Volatile private var running = false

    @Volatile private var thread: Thread? = null

    init {
        meters.gauge("memo.live.notify.queue.usage", usage) { it.get() }
    }

    override fun publish(message: LiveMessage) {
        if (!properties.enabled) return
        val payload = message.encode()
        if (!TransactionSynchronizationManager.isSynchronizationActive()) return enqueue(listOf(payload))
        // A transaction's hints are queued together when it commits, so one flush sends them all and folds the repeats
        // (a register of arrivals is one `meeting.attendance`, E07 T2).
        val batch =
            TransactionSynchronizationManager.getSynchronizations().firstNotNullOfOrNull { (it as? Batch)?.takeIf { b -> b.of === this } }
                ?: Batch().also(TransactionSynchronizationManager::registerSynchronization)
        batch.payloads += payload
    }

    /** The hints of one transaction, queued when it commits and never when it rolls back. */
    private inner class Batch : TransactionSynchronization {
        val of: LivePublisher get() = this@LivePublisher
        val payloads = mutableListOf<String>()

        override fun afterCommit() = enqueue(payloads)
    }

    /** Sends everything waiting now; returns how many notifications went out. */
    fun flush(): Int {
        val batch = lock.withLock { waiting.toList().also { waiting.clear() } }
        if (batch.isEmpty()) return 0
        val distinct = LinkedHashSet(batch)
        folded.increment((batch.size - distinct.size).toDouble())
        var count = 0
        distinct.chunked(BATCH).forEach { chunk ->
            runCatching { flushTime.record<Unit> { notifier.send(chunk) } }
                .onSuccess { count += chunk.size }
                .onFailure {
                    failed.increment(chunk.size.toDouble())
                    log.warn("Live hints not sent ({} dropped): {}", chunk.size, it.javaClass.simpleName)
                }
        }
        sent.increment(count.toDouble())
        return count
    }

    override fun start() {
        if (running) return
        running = true
        thread = Thread.ofVirtual().name("live-publisher").start { loop() }
    }

    /** After the hub has said `bye`: the last hints still go out, then the thread ends. */
    override fun stop() {
        running = false
        thread?.interrupt()
        thread?.join(STOP_WAIT.toMillis())
        flush()
    }

    override fun isRunning(): Boolean = running

    override fun getPhase(): Int = PHASE

    private fun enqueue(payloads: List<String>) =
        lock.withLock {
            payloads.forEach { payload ->
                if (waiting.size >= CAPACITY) {
                    waiting.removeFirst()
                    dropped.increment()
                }
                waiting.addLast(payload)
            }
        }

    private fun loop() {
        var sampled = 0L
        while (running) {
            try {
                Thread.sleep(properties.flushInterval.toMillis())
            } catch (_: InterruptedException) {
                break
            }
            flush()
            if (System.nanoTime() - sampled > USAGE_EVERY.toNanos()) {
                sampled = System.nanoTime()
                runCatching { usage.set(notifier.queueUsage()) }
            }
        }
    }

    companion object {
        const val CAPACITY = 10_000
        const val BATCH = 500

        /** After the hub ([LiveHub] stops at the default phase), before the listener. */
        const val PHASE = SmartLifecycle.DEFAULT_PHASE - 256
        private val STOP_WAIT: Duration = Duration.ofSeconds(2)
        private val USAGE_EVERY: Duration = Duration.ofSeconds(10)
    }
}
