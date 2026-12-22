package com.memo.book.copy

import com.memo.book.compile.HeapWatch
import java.nio.file.Files
import java.nio.file.Path
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Copies of a volume book in a JVM of its own (`CopyVolumeTest` starts it with `-Xmx384m`), as the copy job stamps them
 * from the spool: `one` stamps one copy (with change tags on 20 pages and the cover line); `fifteen` stamps 15 members'
 * copies two at a time (a node's copy gate) and deletes them. Prints one `RESULT {json}` line: the pages, the
 * milliseconds (in all, and the slowest copy), the sizes and the heap ([HeapWatch]).
 */
object CopyVolumeRun {
    private const val MEMBERS = 15
    private const val WORKERS = 2
    private const val TAGS = 20
    private const val TAG_EVERY = 70
    private const val NANOS_PER_MS = 1_000_000L
    private const val WAIT_MINUTES = 10L
    private const val MIB = 20

    @JvmStatic
    @Suppress("ExplicitGarbageCollectionCall") // the held heap is measured after a full collection, once the run is timed
    fun main(args: Array<String>) {
        val (book, out) = args.take(2).map { Path.of(it) }
        HeapWatch.start()
        Files.createDirectories(out)
        val started = System.nanoTime()
        val copies =
            when (args[2]) {
                "one" -> listOf(stamp(book, out.resolve("copy.pdf"), "Farida Rahman", changes()))
                "fifteen" -> fifteen(book, out)
                else -> error("mode one or fifteen")
            }
        val ms = (System.nanoTime() - started) / NANOS_PER_MS
        // What is still held once every copy is closed (a leak would show here), after a full collection.
        System.gc()
        val heldMiB = (Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) shr MIB
        val result =
            mapOf(
                "copies" to copies.size,
                "pages" to copies.first().copy.pages,
                "ms" to ms,
                "slowestMs" to copies.maxOf { it.ms },
                "bookBytes" to Files.size(book),
                "copyBytes" to copies.maxOf { it.copy.bytes },
                "liveHeapMiB" to HeapWatch.liveMiB(),
                "peakPoolsMiB" to HeapWatch.peakPoolsMiB(),
                "collections" to HeapWatch.collected,
                "heldAfterMiB" to heldMiB,
            )
        println("RESULT " + result.entries.joinToString(",", "{", "}") { (key, value) -> "\"$key\":$value" })
    }

    private fun fifteen(
        book: Path,
        out: Path,
    ): List<Timed> {
        val pool = Executors.newFixedThreadPool(WORKERS)
        try {
            val futures =
                (1..MEMBERS).map { n ->
                    pool.submit<Timed> {
                        val file = out.resolve("copy-$n.pdf")
                        stamp(book, file, "Member Number $n", CopyChanges.NONE).also { Files.delete(file) }
                    }
                }
            return futures.map { it.get(WAIT_MINUTES, TimeUnit.MINUTES) }
        } finally {
            pool.shutdown()
        }
    }

    private fun stamp(
        book: Path,
        out: Path,
        name: String,
        changes: CopyChanges,
    ): Timed {
        val started = System.nanoTime()
        val marks = CopyMarks(name, "BRC 3/2026", 2, LocalDate.of(2026, 12, 20), CopyCode.random())
        val copy = CopyStamper().stamp(book, out, UUID.randomUUID(), marks, changes)
        return Timed(copy, (System.nanoTime() - started) / NANOS_PER_MS)
    }

    private fun changes() =
        CopyChanges(
            (1..TAGS).associate { it * TAG_EVERY to if (it % 2 == 0) ChangeTag.NEW else ChangeTag.CHANGED },
            "Changed since your previous version: items 3, 5 and 9",
        )

    private class Timed(
        val copy: StampedCopy,
        val ms: Long,
    )
}
