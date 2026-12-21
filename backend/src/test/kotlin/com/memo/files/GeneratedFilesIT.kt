package com.memo.files

import com.memo.book.annotate.AnnotatedCopyPurpose
import com.memo.book.copy.CopyFilePurpose
import com.memo.book.job.BookFilePurpose
import com.memo.book.job.BookTextPurpose
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.files.internal.Uploads
import com.memo.meeting.internal.MeetingPaperPurpose
import com.memo.testsupport.AppRoleJdbc
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Samples
import com.memo.testsupport.TestMalwareScanner
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.io.ByteArrayOutputStream
import java.nio.file.Path
import java.security.MessageDigest
import java.util.HexFormat
import java.util.UUID
import java.nio.file.Files as NioFiles

/**
 * Generated files (E01 T3, ADR-0029 amendment of ADR-0075): a board book and its text are stored without the malware
 * scan, typed by content and held to their purpose's limits, by the system only and for generated purposes only; the
 * generic files endpoints treat them as absent.
 */
class GeneratedFilesIT : MemoIntegrationTest() {
    @Autowired lateinit var generated: GeneratedFiles

    @Autowired lateinit var files: Files

    @Autowired lateinit var contents: FileContents

    private fun file(bytes: ByteArray): Path = NioFiles.createTempFile("generated-", ".bin").also { NioFiles.write(it, bytes) }

    private fun <T> asSystem(block: () -> T): T = TenantContext.call(tenant.id) { ActorContext.asSystem("book-compile") { block() } }

    private fun store(
        purpose: String,
        bytes: ByteArray,
        pages: Int? = null,
        key: String = "book:${UUID.randomUUID()}:a0",
        name: String = "board-book.pdf",
        owner: String = UUID.randomUUID().toString(),
    ): UUID {
        val path = file(bytes)
        try {
            return asSystem { generated.store(purpose, owner, name, path, pages, key) }
        } finally {
            NioFiles.deleteIfExists(path)
        }
    }

    private fun version(id: UUID): FileVersionInfo = checkNotNull(transactions.inTenant(tenant.id) { files.version(id) })

    @Test
    fun `a book is stored without the scan, with its pages from the caller, audited as generated, and reads back whole`() {
        val bytes = Samples.pdf(3)
        val key = "book:${UUID.randomUUID()}:a0"
        val owner = UUID.randomUUID().toString()
        val id = store(BookFilePurpose.KEY, bytes, pages = 3, key = key, owner = owner)

        val version = version(id)
        assertThat(version.mediaType).isEqualTo("application/pdf")
        assertThat(version.pdfPages).isEqualTo(3)
        assertThat(version.sizeBytes).isEqualTo(bytes.size.toLong())
        assertThat(version.sha256).isEqualTo(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)))
        assertThat(version.uploadedBy).isNull()
        val engine =
            AppRoleJdbc.inTransaction(tenant.id) { c ->
                c.prepareStatement("select scan_engine from files_version where id = ?").use { st ->
                    st.setObject(1, id)
                    st.executeQuery().use { rs -> rs.next().also { check(it) }.let { rs.getString(1) } }
                }
            }
        assertThat(engine).isEqualTo(Uploads.GENERATED_ENGINE)
        val audited = Audit.assertAudited(tenant.id, "file.version.created", version.fileId.toString(), actorId = "book-compile")
        assertThat(audited.canonical).contains("\"generated\":true", BookFilePurpose.KEY)

        val read = ByteArrayOutputStream()
        TenantContext.call(tenant.id) { contents.write(version, read) }
        assertThat(read.toByteArray()).isEqualTo(bytes)
        // The same key and content again: the first version.
        assertThat(store(BookFilePurpose.KEY, bytes, pages = 3, key = key, owner = owner)).isEqualTo(id)
    }

    @Test
    fun `the scanner is not asked, but the type and the page limit still hold`() {
        // The test scanner refuses its marker in any upload; a generated text with it is stored, as it is not scanned.
        val text = "{\"page\":1,\"text\":\"${TestMalwareScanner.MARKER}\"}\n".toByteArray()
        val textId = store(BookTextPurpose.KEY, text, name = "board-book-text.txt")
        assertThat(version(textId).mediaType).isEqualTo(FileType.TEXT.mediaType)

        assertThatThrownBy { store(BookFilePurpose.KEY, text, name = "board-book.pdf") }
            .isInstanceOfSatisfying(UploadRefusedException::class.java) { assertThat(it.reason).isEqualTo("TYPE_NOT_ALLOWED") }
        assertThatThrownBy { store(BookFilePurpose.KEY, Samples.pdf(1), pages = BookFilePurpose.MAX_PAGES + 1) }
            .isInstanceOfSatisfying(UploadRefusedException::class.java) { assertThat(it.reason).isEqualTo("LIMIT_EXCEEDED") }
        assertThat(Audit.entries(tenant.id).count { it.action == "file.upload.rejected" }).isEqualTo(2)
    }

    @Test
    fun `only the system stores generated files, and only for generated purposes`() {
        val path = file(Samples.pdf(1))
        try {
            assertThatThrownBy {
                TenantContext.call(tenant.id) {
                    asUser(admin) { generated.store(BookFilePurpose.KEY, null, "board-book.pdf", path, 1, "book:user:a0") }
                }
            }.isInstanceOf(IllegalStateException::class.java)
            assertThatThrownBy { asSystem { generated.store(MeetingPaperPurpose.KEY, null, "paper.pdf", path, 1, "book:paper:a0") } }
                .isInstanceOf(IllegalArgumentException::class.java)
            assertThatThrownBy { asSystem { generated.store("nothing.here", null, "paper.pdf", path, 1, "book:none:a0") } }
                .isInstanceOf(IllegalArgumentException::class.java)
        } finally {
            NioFiles.deleteIfExists(path)
        }
    }

    @Test
    fun `the generic files endpoints answer 404 for a book, a reader's copy and their copy with notes, and refuse their purposes`() {
        // E02 threat model I4: a watermarked copy (`book.copy`) is as absent from the generic endpoints as its book.
        val session = person().session
        // E04 T4: a copy with notes (`book.annotated`) too, while it waits an hour at most for its owner.
        listOf(BookFilePurpose.KEY, CopyFilePurpose.KEY, AnnotatedCopyPurpose.KEY).forEach { purpose -> absentFromFiles(purpose, session) }
    }

    private fun absentFromFiles(
        purpose: String,
        session: Cookie,
    ) {
        val version = version(store(purpose, Samples.pdf(2), pages = 2, key = "$purpose:${UUID.randomUUID()}:a0"))
        val file = "/api/v1/files/${version.fileId}"
        listOf(
            file,
            "$file/content",
            "$file/versions/${version.id}/content",
            "$file/versions/${version.id}/renditions",
            "$file/versions/${version.id}/renditions/pdf",
        ).forEach { uri ->
            assertThat(read(uri, session)).describedAs("%s %s", purpose, uri).hasStatus(HttpStatus.NOT_FOUND)
        }
        assertThat(upload(session, Samples.pdf(1), "/api/v1/files?purpose=$purpose", "board-book.pdf"))
            .describedAs("an upload to %s", purpose)
            .hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(upload(session, Samples.pdf(1), "$file/versions", "board-book.pdf", mapOf("If-Match" to "\"0\"")))
            .hasStatus(HttpStatus.NOT_FOUND)
    }
}
