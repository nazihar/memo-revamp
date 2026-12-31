package com.memo.signature

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.files.GeneratedFiles
import com.memo.memo.internal.rendition.Block
import com.memo.memo.internal.rendition.PageDocument
import com.memo.memo.internal.rendition.PdfBoxPageRenderer
import com.memo.memo.internal.rendition.RecordAssembler
import com.memo.memo.internal.rendition.RecordMetadata
import com.memo.memo.internal.rendition.RecordPart
import com.memo.memo.internal.rendition.VeraPdfValidator
import com.memo.signature.internal.SignedPdfPurpose
import com.memo.testsupport.Latency
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.TestDatabase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.junit.jupiter.api.io.TempDir
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Duration
import java.util.HexFormat
import java.util.UUID

/**
 * The signing budgets (design E06 §5; test plan T4 `SigningTimingIT`): the `signature-apply` job over a 40-page record within
 * 5 s, and (in the weekly `load` workflow, `SIGNING_TIMING`) over a 500-page record within 30 s, each end to end (download,
 * sign, prefix check, veraPDF, DSS's check, storage, the transaction); the request view and "my signatures" with 10,000
 * slots in the tenant within 150 ms (the [Latency] p95; 2x headroom for shared runners), the waiting slots read through
 * their partial index. The values and the plan are printed for the epic log.
 */
class SigningTimingIT : SigningFlowFixture() {
    @TempDir lateinit var dir: Path

    @Autowired lateinit var generated: GeneratedFiles

    @Test
    fun `the job signs a 40-page record within 5 s`() {
        // The budget is a running server's: the first signature also loads the signing and PDF libraries.
        timedApply(1)
        assertThat(timedApply(PAGES, images = IMAGES)).isLessThanOrEqualTo(Duration.ofSeconds(5))
    }

    @Test
    @EnabledIfEnvironmentVariable(named = "SIGNING_TIMING", matches = "true")
    fun `the job signs a 500-page record within 30 s`() {
        assertThat(timedApply(LONG_PAGES)).isLessThanOrEqualTo(Duration.ofSeconds(30))
    }

    @Test
    fun `the request view and my signatures answer within 150 ms with 10,000 slots`() {
        val (_, _, id) = signableRecord()
        many(id, REQUESTS)
        TestDatabase.settle("signature_request", "signature")

        val view = Latency.p95(warmUp = 5, runs = 20) { assertThat(read("/api/v1/signatures/requests/$id", chair.session)).hasStatusOk() }
        val mine = Latency.p95(warmUp = 5, runs = 20) { assertThat(read("/api/v1/me/signatures", chair.session)).hasStatusOk() }
        val plan = explain(chair.id)
        println("SigningTimingIT request view p95 $view ms, my signatures p95 $mine ms\nplan:\n$plan")
        assertThat(view).isLessThanOrEqualTo(BUDGET_MS * 2)
        assertThat(mine).isLessThanOrEqualTo(BUDGET_MS * 2)
        assertThat(plan).contains("signature_waiting_idx").doesNotContain("Seq Scan on signature ")
    }

    /**
     * A record request whose source is a PDF/A-2u record of about [pages] pages (with [images] scanned pages of noise, which
     * does not compress, to bring a 40-page record to the design's ~2 MB); the chair signs and the job is timed.
     */
    private fun timedApply(
        pages: Int,
        images: Int = 0,
    ): Duration {
        val (_, _, id) = signableRecord()
        val source = dir.resolve("source-$pages.pdf")
        val made = assemble(source, pages - images, images)
        replaceSource(id, source, made)
        val slot = slotOf(view(id, chair), "CHAIR")
        steppedUp(chair)
        assertThat(sign(id, slot, chair)).hasStatus(HttpStatus.ACCEPTED)

        val started = System.nanoTime()
        apply(id, slot)
        val took = Duration.ofNanos(System.nanoTime() - started)
        println("SigningTimingIT signature-apply, $made pages (${Files.size(source)} bytes): ${took.toMillis()} ms")
        assertThat(slotNode(view(id, chair), "CHAIR")["status"].asString()).isEqualTo("VALID_TEST")
        return took
    }

    /** [text] pages of generated text and [images] pages of 300 x 300 noise as a PDF/A-2u record at [out]; its pages. */
    private fun assemble(
        out: Path,
        text: Int,
        images: Int,
    ): Int {
        val random = java.util.Random(SEED)
        val scans =
            (1..images).map { n ->
                val image = java.awt.image.BufferedImage(SCAN, SCAN, java.awt.image.BufferedImage.TYPE_INT_RGB)
                for (x in 0 until SCAN) for (y in 0 until SCAN) image.setRGB(x, y, random.nextInt(1 shl 24))
                val file = dir.resolve("scan-$n.png")
                javax.imageio.ImageIO.write(image, "png", file.toFile())
                RecordPart.Image("Scan $n", "", file, PageDocument("Scan", "", emptyList()))
            }
        val blocks =
            (1..text).flatMap { page ->
                listOfNotNull(
                    Block.Heading("Item $page"),
                    Block.Paragraph("The committee noted the paper for item $page and resolved as recorded in the register."),
                    Block.PageBreak.takeIf { page < text },
                )
            }
        val metadata = RecordMetadata("Minutes record v1", "MCC/2026/12", "Source", "memo", "memo test", java.time.Instant.now())
        val parts = listOf(RecordPart.Generated("Minutes", "", PageDocument("MCC meeting 12", "Minutes record v1", blocks))) + scans
        return RecordAssembler(PdfBoxPageRenderer(), VeraPdfValidator(Duration.ofSeconds(120))).assemble(parts, metadata, out).pages
    }

    /** Stores [pdf] for request [id] and makes it the request's source and head, as if the record had been that file. */
    private fun replaceSource(
        id: String,
        pdf: Path,
        pages: Int,
    ) {
        val version =
            TenantContext.call(tenant.id) {
                ActorContext.asSystem(SignedPdfPurpose.JOB) {
                    generated.store(SignedPdfPurpose.KEY, id, "source.pdf", pdf, null, UUID.randomUUID().toString())
                }
            }
        val fileId = checkNotNull(transactions.readInTenant(tenant.id) { files.version(version) }).fileId
        val sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(pdf)))
        asOwner(
            "signature_request",
            "signature_request_guard",
            """
            update signature_request set source_file_id = ?, source_version_id = ?, source_sha256 = ?, pages = ?,
                head_file_id = ?, head_version_id = ?, head_sha256 = ?, head_size_bytes = ?
            where id = ?
            """,
            fileId,
            version,
            sha,
            pages,
            fileId,
            version,
            sha,
            Files.size(pdf),
            UUID.fromString(id),
        )
    }

    /** [count] more open requests like [id], each with the chair's waiting slot and an open secretary's slot. */
    private fun many(
        id: String,
        count: Int,
    ) = OwnerJdbc.connect { c ->
        c.autoCommit = false
        c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
            it.setString(1, tenant.id.value.toString())
            it.execute()
        }
        c
            .prepareStatement(
                """
            insert into signature_request (id, tenant_id, subject_kind, subject_id, forum_id, source_file_id, source_version_id,
                source_sha256, pages, lock_until, head_file_id, head_version_id, head_sha256, head_size_bytes, opened_at)
            select gen_random_uuid(), tenant_id, subject_kind, gen_random_uuid(), forum_id, source_file_id, source_version_id,
                source_sha256, pages, lock_until, head_file_id, head_version_id, head_sha256, head_size_bytes,
                now() - make_interval(secs => n)
            from signature_request, generate_series(1, ?) n where id = ?
            """,
            ).use {
                it.setInt(1, count)
                it.setObject(2, UUID.fromString(id))
                it.executeUpdate()
            }
        c
            .prepareStatement(
                """
            insert into signature (id, tenant_id, request_id, ordinal, role, signer_id, created_at)
            select gen_random_uuid(), r.tenant_id, r.id, o.ordinal, o.role, case when o.ordinal = 1 then ? end, r.opened_at
            from signature_request r, (values (1, 'CHAIR'), (2, 'SECRETARY')) o(ordinal, role)
            where r.id <> ?
            """,
            ).use {
                it.setObject(1, chair.id)
                it.setObject(2, UUID.fromString(id))
                it.executeUpdate()
            }
        c.commit()
    }

    /** The plan of "my signatures"' statement for [signer]. */
    private fun explain(signer: UUID): String =
        OwnerJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            c
                .prepareStatement(
                    """
                    explain (analyze, buffers) select s.*, r.* from signature s
                    join signature_request r on r.tenant_id = s.tenant_id and r.id = s.request_id
                    where s.signer_id = ? and s.state = 'WAITING' and r.state = 'OPEN'
                    order by s.created_at, s.id limit 51
                    """,
                ).use { s ->
                    s.setObject(1, signer)
                    s.executeQuery().use { rows -> buildList { while (rows.next()) add(rows.getString(1)) }.joinToString("\n") }
                }.also { c.rollback() }
        }

    companion object {
        const val PAGES = 40
        const val LONG_PAGES = 500
        const val REQUESTS = 5_000
        const val BUDGET_MS = 150L
        const val IMAGES = 8
        const val SCAN = 300
        const val SEED = 20261220L
    }
}
