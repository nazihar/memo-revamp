package com.memo.book.job

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Component
import java.io.IOException
import java.nio.file.FileSystems
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes
import java.nio.file.attribute.PosixFilePermissions

/** The run's spool is over its limit (design E01 §3.3): the book is FAILED with `SPOOL_FULL`. */
class SpoolFull : RuntimeException("book spool full")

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

    /** A new run's directory, owner-only. */
    fun open(): Path =
        if (posix) {
            Files.createTempDirectory(directory, "run-", PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")))
        } else {
            Files.createTempDirectory(directory, "run-")
        }

    /** Deletes a run's directory and everything in it. */
    fun close(run: Path) {
        if (!run.toFile().deleteRecursively()) log.warn("A board book spool could not be deleted completely: {}", run.fileName)
    }

    /** Throws [SpoolFull] when [run] holds more than [limit] bytes. */
    fun check(
        run: Path,
        limit: Long,
    ) {
        if (used(run) > limit) throw SpoolFull()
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

    /** Deletes what earlier runs on this node left (a crash). */
    private fun sweep() {
        Files.list(directory).use { entries ->
            entries.forEach { entry ->
                if (!entry.toFile().deleteRecursively()) log.warn("A stale board book spool could not be deleted: {}", entry.fileName)
            }
        }
    }
}
