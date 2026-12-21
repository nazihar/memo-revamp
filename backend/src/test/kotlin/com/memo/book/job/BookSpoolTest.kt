package com.memo.book.job

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.FileSystems
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions

/**
 * The compile runs' spool (design E01 §3.2 and §3.3, threat model I5 and D1): a run over its byte limit is refused with
 * [SpoolFull], a run's directory goes with everything in it, and what a crashed run left is deleted when the spool is
 * made again at start-up, before any run. Owner-only where the file system has POSIX permissions.
 */
class BookSpoolTest {
    @TempDir lateinit var dir: Path

    private fun spool() = BookSpool(dir.resolve("memo-book").toString())

    private fun write(
        file: Path,
        bytes: Int,
    ): Path {
        Files.createDirectories(file.parent)
        return Files.write(file, ByteArray(bytes))
    }

    @Test
    fun `a run's files count to its limit, nested ones too, and one byte over it is SpoolFull`() {
        val spool = spool()
        val run = spool.open()
        write(run.resolve("paper-1.pdf"), 600)
        write(run.resolve("papers/paper-2.pdf"), 400)

        assertThat(spool.used(run)).isEqualTo(1_000)
        spool.check(run, 1_000)
        assertThatThrownBy { spool.check(run, 999) }.isInstanceOf(SpoolFull::class.java)
        // Another run's files are not this run's.
        val other = spool.open()
        write(other.resolve("book.pdf"), 5_000)
        spool.check(run, 1_000)
    }

    @Test
    fun `closing a run deletes its directory and everything in it, and leaves the other runs`() {
        val spool = spool()
        val run = spool.open()
        val other = spool.open()
        write(run.resolve("papers/paper.pdf"), 10)
        write(other.resolve("book.pdf"), 10)

        spool.close(run)

        assertThat(run).doesNotExist()
        assertThat(other.resolve("book.pdf")).exists()
    }

    @Test
    fun `a spool made at start-up deletes whatever a crashed run left behind`() {
        val crashed = spool().open()
        write(crashed.resolve("papers/plaintext.pdf"), 10)
        val stray = write(dir.resolve("memo-book/book.pdf"), 10)

        val restarted = spool()

        assertThat(crashed).doesNotExist()
        assertThat(stray).doesNotExist()
        assertThat(Files.list(restarted.directory).use { it.count() }).isZero()
    }

    @Test
    fun `the spool and each run are readable by their owner only`() {
        assumeTrue("posix" in FileSystems.getDefault().supportedFileAttributeViews(), "POSIX permissions")
        val spool = spool()
        val run = spool.open()

        assertThat(PosixFilePermissions.toString(Files.getPosixFilePermissions(spool.directory))).isEqualTo("rwx------")
        assertThat(PosixFilePermissions.toString(Files.getPosixFilePermissions(run))).isEqualTo("rwx------")
    }
}
