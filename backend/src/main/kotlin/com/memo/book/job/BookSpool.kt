package com.memo.book.job

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import java.io.IOException
import java.nio.file.FileSystems
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes
import java.nio.file.attribute.PosixFilePermissions

/**
 * The run's spool is over its limit (design E01 §3.3). [alone] when the item's own files are over its share of the limit
 * (the limit over the run's workers): it would not fit even alone, and is FAILED with `SPOOL_FULL`. Otherwise the run's
 * other worker filled the spool, and the item is tried again later (PR #409 review B-S3).
 */
class SpoolFull(
    val alone: Boolean,
) : RuntimeException("book spool full")

/**
 * The private directory of the compile runs' spools (design E01 §3.2, threat model I5): the papers fetched and sanitised,
 * the book and its text, in plaintext for the length of a run. Each run gets a directory of its own, deleted when it ends;
 * whatever a crash left behind is deleted when this bean is made, before any run starts. `memo.book.spool-dir` names the
 * directory (empty: `<java.io.tmpdir>/memo-book`); the runbook puts it on an encrypted volume. Owner-only where the file
 * system has POSIX permissions.
 */
@Component
class BookSpool(
    @Value("\${memo.book.spool-dir:}") dir: String,
    /** The most the whole spool directory may hold on this node, every run and its PDFBox scratch together (review M5). */
    @Value("\${memo.book.spool-max-bytes:4294967296}") private val maxBytes: Long = DEFAULT_MAX_BYTES,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val posix = "posix" in FileSystems.getDefault().supportedFileAttributeViews()

    val directory: Path =
        (if (dir.isBlank()) Path.of(System.getProperty("java.io.tmpdir"), "memo-book") else Path.of(dir)).toAbsolutePath()

    init {
        Files.createDirectories(directory)
        if (posix) Files.setPosixFilePermissions(directory, PosixFilePermissions.fromString("rwx------"))
        sweep()
    }

    /**
     * A new run's directory, owner-only. The spool directory is made again first when something outside removed it (a
     * temp cleaner, an operator), so a run never fails for a directory that is gone.
     */
    fun open(): Path {
        ensure()
        return if (posix) {
            Files.createTempDirectory(
                directory,
                RUN_PREFIX,
                PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")),
            )
        } else {
            Files.createTempDirectory(directory, RUN_PREFIX)
        }
    }

    /** The spool directory, owner-only, made when it is missing. */
    private fun ensure() {
        if (Files.isDirectory(directory)) return
        Files.createDirectories(directory)
        if (posix) Files.setPosixFilePermissions(directory, PosixFilePermissions.fromString("rwx------"))
    }

    /** Deletes a run's directory and everything in it. */
    fun close(run: Path) {
        if (!run.toFile().deleteRecursively()) log.warn("A board book spool could not be deleted completely: {}", run.fileName)
    }

    /**
     * Throws [SpoolFull] when [run] holds more than [limit] bytes; [SpoolFull.alone] when the item's [own] files alone are
     * over its share of the limit, [limit] over [workers] (the run's two workers share the spool, PR #409 review B-S3).
     */
    fun check(
        run: Path,
        limit: Long,
        own: List<Path> = emptyList(),
        workers: Int = WORKERS,
    ) {
        if (used(run) > limit) throw SpoolFull(alone = own.sumOf(::size) > limit / workers)
        // The node's whole spool, so runs side by side (and their PDFBox scratch) never fill the disk: later (review M5).
        if (used(directory) > maxBytes) throw SpoolFull(alone = false)
    }

    private fun size(file: Path): Long =
        try {
            Files.size(file)
        } catch (_: IOException) {
            0L
        }

    /**
     * The bytes in [run]'s files. The run's two workers add and delete files while this walks, so a file or directory
     * that is gone by the time it is visited counts as nothing.
     */
    fun used(run: Path): Long {
        var bytes = 0L
        Files.walkFileTree(
            run,
            object : SimpleFileVisitor<Path>() {
                override fun visitFile(
                    file: Path,
                    attrs: BasicFileAttributes,
                ): FileVisitResult {
                    if (attrs.isRegularFile) bytes += attrs.size()
                    return FileVisitResult.CONTINUE
                }

                override fun visitFileFailed(
                    file: Path,
                    exc: IOException,
                ): FileVisitResult = FileVisitResult.CONTINUE

                override fun postVisitDirectory(
                    dir: Path,
                    exc: IOException?,
                ): FileVisitResult = FileVisitResult.CONTINUE
            },
        )
        return bytes
    }

    /**
     * Deletes what earlier runs on this node left (a crash): only the run directories the spool made ([RUN_PREFIX]), so a
     * spool directory set to a shared place deletes nothing else (PR #409 security review L6).
     */
    private fun sweep() {
        Files.list(directory).use { entries ->
            entries
                .filter { Files.isDirectory(it, LinkOption.NOFOLLOW_LINKS) && it.fileName?.toString()?.startsWith(RUN_PREFIX) == true }
                .forEach { entry ->
                    if (!entry.toFile().deleteRecursively()) log.warn("A stale board book spool could not be deleted: {}", entry.fileName)
                }
        }
    }

    companion object {
        /** The name every run directory starts with. */
        const val RUN_PREFIX = "run-"

        /** The workers of a run that share its spool (compile and copy runs alike). */
        const val WORKERS = 2

        /** The node's spool cap by default: 4 GiB, the `/tmp` the runbook asks for. */
        const val DEFAULT_MAX_BYTES: Long = 4L shl 30
    }
}
