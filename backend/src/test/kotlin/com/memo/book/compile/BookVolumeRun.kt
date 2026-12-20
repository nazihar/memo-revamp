package com.memo.book.compile

import com.sun.management.GarbageCollectionNotificationInfo
import java.lang.management.ManagementFactory
import java.lang.management.MemoryType
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import javax.management.NotificationEmitter
import javax.management.openmbean.CompositeData

/**
 * One volume compile in a JVM of its own (`BookVolumeTest` starts it with `-Xmx384m`): the generated papers in a
 * directory become a plan (five items to a section, every seventh line a placeholder), are sanitised, assembled and their
 * text extracted, as a compile does after fetching. Prints one `RESULT {json}` line: pages, the milliseconds of each step,
 * the size, and the heap: the most still in use after any collection (the live set), and the pools' peak.
 */
object BookVolumeRun {
    private val liveAfterGc = AtomicLong()
    private val collections = AtomicInteger()

    @JvmStatic
    fun main(args: Array<String>) {
        val (papersDir, out, text) = args.map { Path.of(it) }
        watchHeap()
        val papers = Files.list(papersDir).use { files -> files.filter { it.toString().endsWith(".pdf") }.sorted().toList() }
        val spool = Files.createTempDirectory("book-volume-")
        val started = System.nanoTime()
        val plan = plan(papers.size)
        val prepared =
            plan.papers.zip(papers).associate { (paper, file) ->
                paper.fileVersionId to PaperSanitiser().prepare(file, spool.resolve(file.fileName), 0)
            }
        val sanitised = System.nanoTime()
        val book = BookFixtures.assembler.assemble(BookInput(plan, 1, prepared), out)
        val assembled = System.nanoTime()
        Files.newOutputStream(text).use { BookText.write(out, it, Deadline(Duration.ofMinutes(BOOK_MINUTES))) }
        val extracted = System.nanoTime()
        spool.toFile().deleteRecursively()
        val peakPools =
            ManagementFactory.getMemoryPoolMXBeans().filter { it.type == MemoryType.HEAP }.sumOf { it.peakUsage.used }
        val live = if (collections.get() > 0) liveAfterGc.get() else peakPools
        println(
            "RESULT {\"pages\":${book.pages},\"papers\":${papers.size},\"sanitiseMs\":${ms(started, sanitised)}," +
                "\"assembleMs\":${ms(sanitised, assembled)},\"textMs\":${ms(assembled, extracted)}," +
                "\"bytes\":${Files.size(out)},\"liveHeapMiB\":${live shr MIB},\"peakPoolsMiB\":${peakPools shr MIB}," +
                "\"collections\":${collections.get()}}",
        )
    }

    /** Five items to a section, one paper each, and every seventh line a placeholder (as the research spike). */
    private fun plan(papers: Int): BookPlan {
        var next = 0
        val lines =
            (0 until papers).flatMap { n ->
                val item = PlanItem(BookFixtures.id(++next), "${n + 1}", "Item ${n + 1}", listOf(paper(n, ++next)))
                val placeholder = PlanPlaceholder(BookFixtures.id(++next), "${n + 1}a", null)
                if (n % PLACEHOLDER_EVERY == PLACEHOLDER_EVERY - 1) listOf(placeholder, item) else listOf(item)
            }
        val sections =
            lines.chunked(SECTION_LINES).mapIndexed { index, chunk ->
                PlanSection(BookFixtures.id(++next), "Section ${index + 1}", false, chunk)
            }
        return BookPlan(BookFixtures.cover, sections)
    }

    private fun paper(
        n: Int,
        id: Int,
    ) = PlanPaper(BookFixtures.id(id), BookFixtures.id(VERSION_IDS + id), "Paper ${n + 1}", 0)

    private fun watchHeap() {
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

    private fun ms(
        from: Long,
        to: Long,
    ) = (to - from) / NANOS_PER_MS

    private const val BOOK_MINUTES = 15L
    private const val PLACEHOLDER_EVERY = 7
    private const val SECTION_LINES = 5
    private const val VERSION_IDS = 500_000
    private const val MIB = 20
    private const val NANOS_PER_MS = 1_000_000L
}
