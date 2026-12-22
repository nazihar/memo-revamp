package com.memo.testsupport

import java.nio.file.Files
import java.nio.file.Path

/**
 * The test JVM's spool directories (files' uploads, board books' runs): under the build directory that Gradle names
 * (`memo.test.spool-root`), on the repository's disk, not the system temp. A temp cleaner on the system disk removed a
 * book spool mid-run (AnnotationExportIT, PR #409 review). The system temp when run outside Gradle.
 */
object TestSpools {
    fun create(prefix: String): Path {
        val root = System.getProperty("memo.test.spool-root")?.takeIf { it.isNotBlank() } ?: return Files.createTempDirectory(prefix)
        return Files.createTempDirectory(Files.createDirectories(Path.of(root)), prefix)
    }
}
