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
    fun `a spool directory removed from outside is made again by the next run, which then works as before`() {
        val spool = spool()
        spool.close(spool.open())
        // A temp cleaner took the whole directory while the node ran (AnnotationExportIT failed so on a developer machine).
        assertThat(spool.directory.toFile().deleteRecursively()).isTrue()
        assertThat(spool.directory).doesNotExist()

        val run = spool.open()
        write(run.resolve("book.pdf"), 10)
        assertThat(run.parent).isEqualTo(spool.directory)
        assertThat(spool.used(run)).isEqualTo(10)
        spool.close(run)
        assertThat(run).doesNotExist()
        assertThat(spool.directory).isDirectory()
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
    fun `a spool made at start-up deletes whatever a crashed run left behind, and nothing it did not make`() {
        val crashed = spool().open()
        write(crashed.resolve("papers/plaintext.pdf"), 10)
        // A spool directory set to a shared place (review L6): files and directories that are not runs stay.
        val stray = write(dir.resolve("memo-book/book.pdf"), 10)
        val other = write(dir.resolve("memo-book/uploads/part-1"), 10)

        val restarted = spool()

        assertThat(crashed).doesNotExist()
        assertThat(stray).exists()
        assertThat(other).exists()
        assertThat(Files.list(restarted.directory).use { it.count() }).isEqualTo(2)
    }

    @Test
    fun `over the run's limit, an item whose own files fit its share is tried again later, one over its share fails`() {
        val spool = spool()
        val run = spool.open()
        // The other worker's files fill the run: this item's 300 bytes fit its half of 1,000.
        write(run.resolve("copy-other.pdf"), 800)
        val mine = write(run.resolve("copy-mine.pdf"), 300)
        assertThatThrownBy { spool.check(run, 1_000, listOf(mine)) }
            .isInstanceOfSatisfying(SpoolFull::class.java) { assertThat(it.alone).isFalse() }
        // Alone over its share (600 of 1,000 with two workers): it would not fit.
        val big = write(run.resolve("copy-big.pdf"), 600)
        assertThatThrownBy { spool.check(run, 1_000, listOf(big)) }
            .isInstanceOfSatisfying(SpoolFull::class.java) { assertThat(it.alone).isTrue() }
    }

    @Test
    fun `the node's whole spool has its own cap - runs side by side past it are turned away for later`() {
        val spool = BookSpool(dir.resolve("memo-book").toString(), maxBytes = 1_000)
        val run = spool.open()
        val other = spool.open()
        write(other.resolve("book.pdf"), 900)
        val mine = write(run.resolve("book.pdf"), 200)

        assertThatThrownBy { spool.check(run, 10_000, listOf(mine)) }
            .isInstanceOfSatisfying(SpoolFull::class.java) { assertThat(it.alone).isFalse() }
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
