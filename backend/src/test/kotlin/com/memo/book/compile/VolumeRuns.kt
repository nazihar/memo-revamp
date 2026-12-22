package com.memo.book.compile

import com.sun.management.GarbageCollectionNotificationInfo
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.lang.management.ManagementFactory
import java.lang.management.MemoryType
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import javax.management.NotificationEmitter
import javax.management.openmbean.CompositeData

/**
 * The volume runs' plumbing (E01 T1, E02 T1): [fork] starts a run's `main` in a JVM of its own with `-Xmx384m` and reads
 * its `RESULT {json}` line; [HeapWatch] measures the heap inside the run.
 */
object VolumeRuns {
    private const val TIMEOUT_MINUTES = 10L
    private const val LOG_LINES = 40

    /**
     * Runs [main] with [args] in a JVM of its own, output to [log]; the classpath goes in an argument file (Windows limits
     * command lines).
     */
    fun fork(
        main: Class<*>,
        log: Path,
        vararg args: String,
    ): JsonNode {
        val argFile = Files.createTempFile("book-volume-", ".args")
        try {
            Files.writeString(argFile, "-cp \"${System.getProperty("java.class.path").replace("\\", "/")}\"")
            val java = Path.of(System.getProperty("java.home"), "bin", "java").toString()
            val process =
                ProcessBuilder(listOf(java, "-Xmx384m", "@$argFile", main.name) + args)
                    .redirectErrorStream(true)
                    .redirectOutput(log.toFile())
                    .start()
            check(process.waitFor(TIMEOUT_MINUTES, TimeUnit.MINUTES)) { "the volume run did not finish" }
            val output = Files.readAllLines(log)
            check(process.exitValue() == 0) { output.takeLast(LOG_LINES).joinToString("\n") }
            return JsonMapper.builder().build().readTree(output.last { it.startsWith("RESULT ") }.removePrefix("RESULT "))
        } finally {
            Files.deleteIfExists(argFile)
        }
    }
}

/**
 * The heap of a volume run: [live] is the most still in use after any collection (the live set), or the pools' peak when
 * nothing was collected; [peakPools] is the heap pools' peak. Start it first.
 */
object HeapWatch {
    private const val MIB = 20
    private val liveAfterGc = AtomicLong()
    private val collections = AtomicInteger()

    fun start() {
        val heapPools =
            ManagementFactory
                .getMemoryPoolMXBeans()
                .filter { it.type == MemoryType.HEAP }
                .map { it.name }
                .toSet()
        ManagementFactory.getGarbageCollectorMXBeans().filterIsInstance<NotificationEmitter>().forEach { bean ->
            bean.addNotificationListener(
                { notification, _ ->
                    if (notification.type == GarbageCollectionNotificationInfo.GARBAGE_COLLECTION_NOTIFICATION) {
                        val info = GarbageCollectionNotificationInfo.from(notification.userData as CompositeData)
                        val used =
                            info.gcInfo.memoryUsageAfterGc
                                .filterKeys { it in heapPools }
                                .values
                                .sumOf { it.used }
                        collections.incrementAndGet()
                        liveAfterGc.accumulateAndGet(used, ::maxOf)
                    }
                },
                null,
                null,
            )
        }
    }

    val collected: Int get() = collections.get()

    fun peakPoolsMiB(): Long =
        ManagementFactory.getMemoryPoolMXBeans().filter { it.type == MemoryType.HEAP }.sumOf { it.peakUsage.used } shr MIB

    fun liveMiB(): Long = if (collections.get() > 0) liveAfterGc.get() shr MIB else peakPoolsMiB()
}
